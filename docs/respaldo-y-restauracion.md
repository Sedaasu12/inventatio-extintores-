# Respaldo y restauración (fase 12D)

**Estado:** implementado y verificado el 2026-12-07, hora local `America/Lima`
(los logs de los scripts usan UTC).
**Alcance:** migraciones reproducibles (T-MIG-01..04, 06 y 07), respaldo cifrado
(T-MIG-08 y 10) y simulacro cronometrado de restauración (T-MIG-05 y 09) sobre la
base desechable `site_perf`. No se modifican reglas de negocio ni el esquema.

D-23 fija **RPO 24 h / RTO 4 h** para el despliegue híbrido: MySQL en la
organización, API en nube con HTTPS y conexión por red privada o túnel cifrado.
El respaldo diario cubre el RPO; el RTO solo es creíble si la restauración se
ensaya, que es el objetivo de este documento.

## 1. Componentes

| Archivo | Función |
|---|---|
| `scripts/lib/db-common.sh` | Conexión, lectura de `DATABASE_URL`/`MYSQL_*`, cifrado, checksum y log compartidos. |
| `scripts/backup.sh` | Volcado consistente, cifrado en flujo, checksum, metadatos, permisos, retención y gancho de fallo. |
| `scripts/restore.sh` | Verificación de checksum, descifrado en flujo, guardas de base destino y permisos opcionales. |
| `backend/scripts/verify-migrations.mjs` | Migración desde cero, semilla, migración incremental de prueba e idempotencia (T-MIG-01..04). |
| `backend/prisma/seed.ts` | Datos ficticios de desarrollo; no crea umbrales ni fechas reglamentarias. |

Los scripts son **bash** para producción Linux. En este equipo se validaron con
Git Bash (ver §10).

## 2. Variables

| Variable | Obligatoria | Valor por defecto | Uso |
|---|---|---|---|
| `DATABASE_URL` | Una de las dos | — | `mysql://usuario:clave@host:puerto/base`. Se usan host, puerto y usuario; en la restauración la base de la URL se ignora. |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Una de las dos | `127.0.0.1`, `3306`, `site`, —, `site` | Alternativa a `DATABASE_URL`; tienen prioridad. La contraseña nunca se pasa como `-p`. |
| `MYSQL_CONTAINER` | No | — | Ejecuta `mysql`/`mysqldump` dentro de ese contenedor Docker (desarrollo y despliegues Docker). |
| `BACKUP_DIR` | No | `<repo>/backups` | Directorio local de respaldos. Debe estar en un disco distinto del de MySQL (S-12D-2). |
| `BACKUP_PREFIX` | No | `site` | Prefijo del nombre de archivo. |
| `BACKUP_RETENTION_DAYS` | No | `0` | `0` conserva todo. Con `N > 0` elimina archivos con más de N días (S-12D-1). |
| `BACKUP_ENCRYPTION_KEY_FILE` | Una de las dos | — | Archivo `0600` con la clave. **Recomendado.** |
| `BACKUP_ENCRYPTION_KEY` | Una de las dos | — | Clave en variable de entorno; mínimo 32 caracteres. |
| `BACKUP_ENCRYPTION_ITER` | No | `200000` | Iteraciones PBKDF2-SHA256; mínimo 10 000. |
| `BACKUP_FAILURE_HOOK` | No | — | Comando que se evalúa en un subshell si el respaldo falla (S-12D-3). |
| `SITE_LOG_FILE` | No | `$BACKUP_DIR/backup.log` o `restore.log` | Log con marca de tiempo UTC. |
| `RESTORE_ALLOW_DB` | Sí | `site_restore` | Única base destino autorizada. |
| `RESTORE_ALLOW_PROTECTED` | Para bases protegidas | `0` | `1` permite restaurar sobre `site`, `site_test`, `site_e2e`, `site_perf`, `mysql`, `sys`, etc. |
| `RESTORE_DROP_EXISTING` | No | `0` | `1` elimina la base destino antes de restaurar. |
| `RESTORE_GRANT_USER`, `RESTORE_GRANT_HOST` | No | —, `%` | Otorga `ALL PRIVILEGES` sobre la base restaurada al usuario de la aplicación. |
| `RESTORE_FAILURE_HOOK` | No | — | Comando a ejecutar si la restauración falla. |

## 3. Clave de cifrado

Se usa **AES-256-CBC con PBKDF2-SHA256** mediante OpenSSL, según la decisión
aprobada para la fase 12D.

```bash
sudo install -d -m 700 -o backup -g backup /etc/site
sudo -u backup sh -c 'openssl rand -base64 48 > /etc/site/backup.key'
sudo chmod 600 /etc/site/backup.key
```

- Guarde una copia de la clave **fuera del servidor** (gestor de contraseñas o
  sobre sellado). Sin la clave, los respaldos son irrecuperables: no existe
  escrow ni recuperación automática.
- El archivo debe pertenecer al usuario que ejecuta el respaldo y tener `0600`.
- Rotación: cree una clave nueva y conserve la anterior mientras existan
  respaldos cifrados con ella. Los scripts actuales no etiquetan la clave usada;
  anote en el registro operativo la fecha de cada rotación.
- No guarde la clave junto a los respaldos ni en el mismo disco.

## 4. Respaldo

```bash
sudo -u backup env \
  DATABASE_URL='mysql://site:clave@10.0.0.10:3306/site' \
  BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
  BACKUP_DIR=/var/backups/site \
  /opt/site/scripts/backup.sh
```

Qué hace:

1. Ejecuta `mysqldump --single-transaction --quick --triggers --no-tablespaces
   --hex-blob --default-character-set=utf8mb4 --set-gtid-purged=OFF` sobre una
   única base, sin `CREATE DATABASE`/`USE` para que la restauración pueda usar
   otro nombre.
2. Cifra la salida en la tubería con OpenSSL: **el volcado en claro nunca toca el
   disco**. El archivo se escribe como `.partial` y se renombra al terminar.
3. Comprueba la cabecera `Salted__` y que el archivo no contenga `CREATE TABLE`
   en claro.
4. Calcula SHA-256, escribe `<archivo>.sha256` y `<archivo>.meta` (base, fecha,
   bytes, cifrador, iteraciones, versiones de OpenSSL y mysqldump, duración).
5. Aplica `umask 077`, `chmod 700` al directorio y `chmod 600` a los archivos.
6. Aplica retención solo si `BACKUP_RETENTION_DAYS > 0`.
7. Si algo falla: descarta el parcial, registra `ERROR`, ejecuta
   `BACKUP_FAILURE_HOOK` y termina con código distinto de cero.

Nombre resultante: `site-<base>-<AAAAMMDDTHHMMSSZ>.sql.enc`.

> `--routines` y `--events` se omiten a propósito: el esquema Prisma no tiene
> procedimientos ni eventos. Si se añaden en el futuro, amplíe las banderas y los
> privilegios del usuario de respaldo.

### Adjuntos de las fases 3 y 4

`scripts/backup.sh` respalda la base de datos, no el directorio de archivos. Si
`UPLOADS_DIR` contiene adjuntos, el respaldo debe incluir también ese directorio
en la misma ventana de copia:

```bash
# Ejemplo: archivo comprimido y cifrado con la misma política que MySQL
sudo -u backup tar -C /var/lib/site -czf - uploads \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 \
      -pass file:/etc/site/backup.key \
  > /var/backups/site/site-uploads-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.enc
```

- Guarde junto al respaldo de MySQL la fecha y el checksum del archivo de
  adjuntos; ambos deben restaurarse como una unidad lógica.
- Si se restaura la base en otro servidor, copie también `UPLOADS_DIR` en la ruta
  configurada por el backend; de lo contrario las filas de `attachments`
  apuntarán a archivos inexistentes.
- La anulación no elimina el archivo; por eso el respaldo conserva también los
  adjuntos anulados.
- La purga física de adjuntos, si una política aprobada la exige, es una tarea
  externa que debe registrarse y coordinarse con el respaldo (no hay borrado
  desde la aplicación).

### Fallo y alerta (S-12D-3)

El código de salida, el log y el gancho son la señal. Ejemplos:

```bash
BACKUP_FAILURE_HOOK='curl -fsS -X POST https://monitor.example/hooks/site-backup'
BACKUP_FAILURE_HOOK='mail -s "Fallo respaldo SITE" operaciones@example.org < /var/log/site/backup.log'
```

No se introduce un canal nuevo de notificación: se reutiliza el correo o el
monitoreo que ya exista (D-20).

### Programación diaria

Cron (con correo de fallo):

```cron
# /etc/cron.d/site-backup
SHELL=/bin/bash
MAILTO=operaciones@example.org
15 2 * * * backup set -a; . /etc/site/backup.env; set +a; /opt/site/scripts/backup.sh >> /var/log/site/backup-cron.log 2>&1
```

Systemd (recomendado si el servidor lo usa):

```ini
# /etc/systemd/system/site-backup.service
[Unit]
Description=Respaldo cifrado SITE
After=network-online.target

[Service]
Type=oneshot
User=backup
EnvironmentFile=/etc/site/backup.env
ExecStart=/opt/site/scripts/backup.sh
Nice=10
IOSchedulingClass=best-effort
IOSchedulingPriority=7
```

```ini
# /etc/systemd/system/site-backup.timer
[Unit]
Description=Respaldo diario SITE

[Timer]
OnCalendar=*-*-* 02:15:00
Persistent=true
RandomizedDelaySec=10m

[Install]
WantedBy=timers.target
```

`Persistent=true` recupera la ejecución si el servidor estaba apagado. El estado
y los fallos se consultan con `systemctl status site-backup` y
`journalctl -u site-backup`.

### Copia fuera del sitio (S-12D-2)

El respaldo local debe estar en un disco/LUN distinto del de MySQL. Después de
cada ejecución correcta, copie los tres archivos (`.enc`, `.sha256`, `.meta`) a
otra ubicación:

```bash
rsync -a --ignore-existing /var/backups/site/ backup@offsite:/srv/site-backups/
```

El proveedor y el cifrado del transporte se definen al contratar la
infraestructura (D-23); el archivo ya viaja cifrado. Verifique periódicamente una
restauración desde la copia externa, no solo desde la local.

## 5. Restauración

### 5.1 Ensayo o recuperación en una base nueva

```bash
BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
DATABASE_URL='mysql://site:clave@10.0.0.10:3306/site' \
RESTORE_ALLOW_DB=site_restore \
RESTORE_GRANT_USER=site \
/opt/site/scripts/restore.sh \
  --file /var/backups/site/site-site_perf-20261208T010617Z.sql.enc \
  --target site_restore --yes
```

Pasos internos:

1. Exige `--file`, `--target` y `--yes`.
2. Valida el nombre de la base y que coincida con `RESTORE_ALLOW_DB`.
3. Rechaza bases protegidas salvo `RESTORE_ALLOW_PROTECTED=1`.
4. Verifica `sha256` contra `<archivo>.sha256` **antes** de descifrar.
5. Crea la base con `utf8mb4_0900_ai_ci` (o la elimina antes si
   `RESTORE_DROP_EXISTING=1`).
6. Descifra en flujo hacia `mysql`; no escribe texto plano en disco.
7. Informa tablas y migraciones aplicadas y, si se pidió, otorga permisos.

La restauración **no es transaccional**: si se interrumpe, la base destino queda
a medias. Corrija la causa y repita con `RESTORE_DROP_EXISTING=1`.

### 5.2 Recuperación real de producción

1. Detenga la API y cualquier proceso que escriba en la base. Evite dos
   instancias escribiendo durante la recuperación.
2. Identifique el último respaldo válido: fecha, `sha256` y `.meta`. El punto
   recuperado no puede ser posterior a ese archivo (RPO 24 h).
3. Restaure primero en una base nueva (`site_restore`) y valide:
   `npx prisma migrate status`, `/api/v1/health`, inicio de sesión y una consulta
   real. Compare conteos con el origen si está disponible.
4. Para el corte, restaure sobre `site` con las guardas explícitas:

   ```bash
   RESTORE_ALLOW_DB=site RESTORE_ALLOW_PROTECTED=1 RESTORE_DROP_EXISTING=1 \
   RESTORE_GRANT_USER=site \
   ./scripts/restore.sh --file <respaldo> --target site --yes
   ```

5. Arranque la API, compruebe `/api/v1/health`, un inicio de sesión y una consulta
   con datos restaurados.
6. Registre el incidente, la hora del respaldo, la pérdida de datos asumida
   (hasta 24 h) y la verificación posterior.

Si la base restaurada se usará con otro nombre, actualice `DATABASE_URL` y los
permisos del usuario de la aplicación antes de arrancar.

## 6. Simulacro ejecutado (2026-12-07)

Entorno: Windows 11, Node.js 22.17.1, MySQL 8.4.13 en `site-mysql`, OpenSSL
3.2.4, `mysqldump` 8.4.13, base `site_perf` con **10 003 extintores, 100 003
movimientos, 10 000 fechas `EQUIPO`, 44 ubicaciones, 1 usuario, 4 roles y 26
permisos**. Se usó una clave de prueba y un directorio temporal fuera del
repositorio.

| Caso | Resultado real |
|---|---|
| T-MIG-01 | `npm run db:verify-migrations`: base vacía migrada con `0001_init`; tablas, enums, índices y constraints presentes. |
| T-MIG-02 | Migración `20991231235959_probe` sobre una copia temporal del esquema: se aplicó sin alterar 3 extintores ni 4 ubicaciones; el redeploy no volvió a aplicar migraciones. |
| T-MIG-03 | `prisma validate` sin errores. |
| T-MIG-04 | Semilla: 3 extintores, 4 ubicaciones, roles y permisos; `days_before` nulo en todas las alertas. |
| T-MIG-05 | Restauración del respaldo en `site_restore` limpia: 21 tablas y **0 diferencias** de filas en las 21 tablas. |
| T-MIG-06 | API (`NODE_ENV=production`) contra `site_restore`: `/health` ok, login de `admin@site.local`, listado con `meta.total=10003`, primer activo `EXT-000001` en `EN_ALMACEN`. Suite de integración: 33/33. |
| T-MIG-07 | `npm run test:integration`: 33 pruebas aprobadas, incluidas unicidad, colocación y una sola orden activa. |
| T-MIG-08 | Respaldo de 51 944 176 bytes en **2 s**; cifrado, checksum y metadatos; retención desactivada. Fallo forzado con base inexistente: código 2, parcial descartado y gancho ejecutado. |
| T-MIG-09 | Descifrado e importación en **12 s** y **13 s** en total con checksum y creación de la base, muy por debajo del RTO de 4 h; conteos idénticos al origen. |
| T-MIG-10 | Cabecera `Salted__`; 0 coincidencias de `CREATE TABLE` en claro; SHA-256 verificado; clave equivocada rechazada; permisos `0600` en Linux (en Windows el ACL solo admite SYSTEM, Administradores y el usuario). |

Comandos principales del simulacro:

```bash
# 1. Respaldo
MYSQL_DATABASE=site_perf BACKUP_ENCRYPTION_KEY_FILE=... ./scripts/backup.sh

# 2. Restauración en base limpia con permisos para el usuario de la aplicación
RESTORE_ALLOW_DB=site_restore RESTORE_GRANT_USER=site \
  ./scripts/restore.sh --file <respaldo>.sql.enc --target site_restore --yes

# 3. Estado de migraciones y prueba de la API
cd backend && DATABASE_URL=mysql://site:site@localhost:3307/site_restore npx prisma migrate status
```

## 7. Migraciones reproducibles

```bash
cd backend
npm run db:verify-migrations
```

El script:

- Solo acepta `site_mig_test` (o `MIGRATION_ALLOW_DB`) y nunca `site`,
  `site_test`, `site_e2e` ni `site_perf`.
- Crea la base, aplica `migrate deploy`, valida el esquema y ejecuta la semilla.
- Comprueba que no se crearon umbrales (`days_before` nulo).
- Copia `backend/prisma` a un directorio temporal, añade una migración de prueba
  `20991231235959_probe` y la aplica con `migrate deploy` sobre los datos
  existentes (simula una versión anterior).
- Verifica que no se pierden filas, que la tabla de prueba existe y que el número
  de migraciones aumentó en una.
- Repite el deploy para comprobar idempotencia y elimina la base salvo
  `MIGRATION_KEEP_DB=1`.

En CI se ejecuta con `MIGRATION_TEST_URL=mysql://site:site@127.0.0.1:3306/site_mig_test`.
La URL de administración se deriva con usuario `root` y contraseña `root`, o se
define en `MIGRATION_ADMIN_URL`.

## 8. Operación y limitaciones

- **RPO/RTO:** el respaldo diario sostiene RPO 24 h. RTO medido: 13 s en total
  (12 s de descifrado e importación) más el tiempo de verificación y corte; el
  objetivo de 4 h queda holgado. No hay *point-in-time recovery* ni envío de
  binlogs: si se necesita un RPO menor, es una decisión de infraestructura
  posterior.
- **Una sola migración:** hoy solo existe `0001_init`; el caso incremental se
  prueba con la migración de prueba en la copia temporal. Al añadir migraciones
  reales, vuelva a ejecutar `db:verify-migrations`.
- **Clave:** la pérdida de la clave implica pérdida de los respaldos. La rotación
  es manual y debe conservar la clave anterior mientras existan archivos cifrados
  con ella.
- **Retención:** por defecto no se borra nada (S-12D-1). La política de
  conservación la define el responsable; D-21 exige conservar el historial, no
  recortarlo.
- **Copia externa:** los scripts no la ejecutan; es un paso operativo (S-12D-2).
- **Restauración:** no es transaccional y no debe ejecutarse contra `site` con la
  API en marcha.
- **Privilegios:** el usuario de respaldo necesita `SELECT`, `SHOW VIEW`,
  `TRIGGER`, `LOCK TABLES` y `EVENT` si se añaden eventos; `--no-tablespaces`
  evita exigir `PROCESS`. La restauración crea la base, por lo que el usuario de
  conexión necesita `CREATE` (o usar un usuario administrador).
- **Logs:** no se rota automáticamente; use `logrotate` o el journal de systemd.
- **Concurrencia:** dos respaldos simultáneos generan archivos distintos por marca
  de tiempo; no se bloquean entre sí.

## 9. Validación local en Windows (Git Bash)

Los scripts se probaron con `C:\Program Files\Git\bin\bash.exe` y el MySQL del
contenedor:

```bash
export MYSQL_CONTAINER=site-mysql MYSQL_USER=root MYSQL_PASSWORD=root
export BACKUP_ENCRYPTION_KEY_FILE="C:/ruta/clave.key"
export BACKUP_DIR="C:/ruta/backups"
MYSQL_DATABASE=site_perf ./scripts/backup.sh
```

Notas del entorno:

- OpenSSL y `mysqldump` de Windows/Git no entienden rutas MSYS (`/c/...`); use
  rutas `C:/...` en las variables que llegan a OpenSSL.
- Al invocar `bash -lc '...'` desde PowerShell, MSYS pierde las comillas internas
  con espacios. Para pruebas, use un archivo `.sh` en lugar de cadenas largas.
- En NTFS, `chmod 600` se emula como `644`; el ACL real restringe el acceso al
  usuario, Administradores y SYSTEM. En Linux los permisos son `0600`.

## 10. Referencias

- `docs/plan-de-pruebas.md` §9 (T-MIG-01..10).
- `docs/evidencias/fase-12.md` (evidencia de ejecución).
- `docs/decisiones-pendientes.md` (D-21, D-23 y supuestos S-12D-1..3).
- `docs/seguridad.md` (T-SEC-17 y despliegue).
