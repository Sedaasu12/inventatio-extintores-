# Operación y despliegue de SITE

**Estado:** elaborado en la fase 12E (2026-12-07), hora local `America/Lima`.
**Alcance:** despliegue híbrido de D-23 (frontend y API en nube con HTTPS;
MySQL en la organización por red privada o túnel cifrado), arranque, verificación,
logs, actualizaciones, incidentes y tareas periódicas. El respaldo y la
restauración tienen su propio procedimiento en `docs/respaldo-y-restauracion.md`.

> Los nombres de dominio, proveedor de nube, proxy y sistema operativo definitivos
> los elige la organización al contratar la infraestructura (S-12E-1). Los
> ejemplos usan `site.example.com` y rutas `/opt/site`; ajústelos sin cambiar el
> comportamiento de la aplicación.

## 1. Topología

```text
Navegador / PWA
      │  HTTPS (443)
      ▼
Proxy inverso o balanceador  ──►  Frontend estático (Angular)
      │
      └── /api/v1/*  ──────────►  API NestJS (Node.js)
                                       │
                                       ▼
                              MySQL 8 (red privada o túnel cifrado)
```

- El TLS termina en el proxy. La API escucha HTTP en `127.0.0.1:3000` y confía
  en un solo proxy (`TRUST_PROXY_HOPS=1`).
- Se recomienda servir frontend y API bajo el **mismo origen** para que la cookie
  `HttpOnly` del refresh viaje sin depender de CORS. Si usa orígenes distintos,
  declare el origen exacto en `CORS_ORIGINS` (sin ruta y sin comodines).
- MySQL **no se publica a Internet**. El tráfico va por red privada, VPN o túnel
  cifrado, con un usuario propio de la aplicación.

## 2. Requisitos del servidor

| Componente | Versión / requisito |
|---|---|
| Node.js | 22.x (probado con 22.17.1) |
| npm | 10.x |
| MySQL | 8.0 o superior (probado con 8.4.13) |
| OpenSSL | Para el respaldo cifrado y la generación de secretos |
| Proxy | Con TLS válido, reenvío de `X-Forwarded-Proto` y `Host` |
| Sistema | Linux con systemd (recomendado) y usuario sin privilegios `site` |
| Disco | Espacio separado para respaldos, distinto del disco de MySQL |

## 3. Configuración y secretos

Use `.env.production.example` como plantilla. En el servidor guárdela fuera del
repositorio, por ejemplo en `/etc/site/api.env`, con propietario `site` y permisos
`0600`. Las variables se inyectan por el entorno del proceso; no se versionan.

| Variable | Producción | Nota |
|---|---|---|
| `NODE_ENV` | `production` | Activa CSP, HSTS y validaciones estrictas. |
| `PORT` | `3000` | Debe coincidir con el proxy. |
| `TZ` | `America/Lima` | Zona de presentación; las marcas de tiempo se guardan en UTC. |
| `DATABASE_URL` | Obligatoria | `mysql://usuario:clave@host:3306/site`. |
| `JWT_ACCESS_SECRET` | Obligatorio, ≥32 caracteres | Un valor distinto por entorno. |
| `ACCESS_TOKEN_TTL` | `15m` | Ajustable según la política de sesión. |
| `REFRESH_TOKEN_TTL` | `7d` | La rotación es automática. |
| `COOKIE_SECURE` | `true` | Con `false` la API no arranca en producción. |
| `CORS_ORIGINS` | Origen real | Sin ruta, separado por comas si hay más de uno. |
| `TRUST_PROXY_HOPS` | `1` | Igual al número real de proxies; un valor mayor permite falsificar IP/protocolo. |
| `HTTPS_REDIRECT` | `true` | Redirección 308 y HSTS de 180 días. |
| `PUBLIC_ORIGIN` | `https://site.example.com` | Obligatorio si la redirección está activa. |
| `RATE_LIMIT_LOGIN`, `RATE_LIMIT_QR_*` | Según operación | Límites en memoria; con varias instancias requieren un almacén compartido. |
| `UPLOADS_DIR` | `/var/lib/site/uploads` | Directorio de adjuntos (fases 3 y 4). Ruta absoluta, fuera del repositorio y respaldada junto con MySQL. |
| `MAIL_TRANSPORT` | `smtp` | En producción solo se admite `smtp`; desarrollo y pruebas usan `memory` (S-5-3). |
| `MAIL_HOST` | Servidor SMTP | Obligatorio con `smtp`; el arranque falla si falta. |
| `MAIL_PORT` | `587` | Ajuste el puerto del proveedor; con TLS implícito (465) use `MAIL_SECURE=true`. |
| `MAIL_SECURE` | `false` | `true` para TLS implícito; `false` para STARTTLS. |
| `MAIL_USER`, `MAIL_PASSWORD` | Credenciales SMTP | Se informan juntos o ninguno. |
| `MAIL_FROM` | `SITE <no-reply@dominio>` | Obligatorio en producción. |
| `MAIL_MAX_ATTEMPTS` | `3` | Reintentos por fila antes de marcarla `FAILED`. |
| `MAIL_SCHEDULER_ENABLED` | `true` | `false` en instancias que no deban ejecutar el resumen (pruebas o réplicas). |

Generación de secretos:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Buenas prácticas:

- Un `JWT_ACCESS_SECRET` distinto por entorno. Rotarlo invalida todas las
  sesiones activas (los usuarios vuelven a iniciar sesión).
- La contraseña de MySQL se define una sola vez y se guarda en el gestor de
  secretos de la organización; no se reutiliza en otros servicios.
- No copie `.env` de desarrollo al servidor ni deje `.env` dentro de la carpeta
  publicada del frontend (el frontend no contiene secretos).
- La clave del respaldo se custodia aparte (ver `docs/respaldo-y-restauracion.md`);
  perderla hace irrecuperables los respaldos.

### 3.1 Usuarios de MySQL

| Uso | Privilegios | Cuándo |
|---|---|---|
| Aplicación (`site`) | `SELECT`, `INSERT`, `UPDATE`, `DELETE` sobre `site` | Arranque normal de la API |
| Migraciones (`site_migrator`) | `ALTER`, `CREATE`, `DROP`, `INDEX`, `REFERENCES`, más los anteriores | `prisma migrate deploy` |
| Respaldo (`site_backup`) | `SELECT`, `SHOW VIEW`, `TRIGGER`, `LOCK TABLES` | `scripts/backup.sh` |

La API no necesita privilegios DDL. Separe las credenciales para que una
credencial de aplicación comprometida no pueda alterar el esquema.

## 4. Construcción y publicación

### 4.1 Backend

```bash
cd backend
npm ci
npx prisma generate
npm run build
```

El artefacto queda en `dist/`. El arranque de producción usa:

```bash
npm run start:prod        # node dist/src/main
```

> `start:prod` apuntaba a `dist/main` y no coincidía con la salida real de
> `nest build`. La fase 12E lo corrigió a `dist/src/main`.

### 4.2 Frontend

```bash
cd frontend
npm ci
npm run build             # configuración production por defecto
```

El resultado estático queda en `frontend/dist/frontend/browser/`. Incluye el
service worker de la PWA (`ngsw-config.json`). Publique **el contenido de
`browser/`** como raíz del sitio.

### 4.3 Estructura de release sugerida

```text
/opt/site/
├── releases/
│   └── 2026-12-07/
│       ├── backend/          # dist, node_modules, prisma y package.json
│       └── frontend/         # contenido de dist/frontend/browser
├── current -> releases/2026-12-07
└── shared/                   # logs o archivos persistentes si se usan
```

Publicar una versión nueva consiste en crear el directorio, copiar artefactos y
cambiar el enlace `current` de forma atómica (`ln -sfn`). El proxy y systemd
apuntan a `current`.

## 5. Base de datos y migraciones

1. Haga un respaldo antes de migrar (aunque la migración sea incremental).
2. Aplique las migraciones con el usuario de migraciones:

   ```bash
   cd /opt/site/current/backend
   DATABASE_URL='mysql://site_migrator:...@10.0.0.10:3306/site' \
     npx prisma migrate deploy
   ```

3. Compruebe el estado:

   ```bash
   DATABASE_URL='mysql://site:...@10.0.0.10:3306/site' \
     npx prisma migrate status
   ```

Las migraciones son **solo hacia adelante**. Para volver a una versión anterior
del esquema hay que restaurar el respaldo previo; no edite tablas ni use
`migrate resolve` sin un procedimiento revisado.

La semilla (`npm run db:seed`) es de desarrollo y crea datos ficticios. **No se
ejecuta en producción.** El alta de usuarios y catálogos reales se hace desde la
aplicación o con un procedimiento aprobado por el propietario.

## 6. Servicio de la API (systemd)

```ini
# /etc/systemd/system/site-api.service
[Unit]
Description=SITE API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=site
Group=site
WorkingDirectory=/opt/site/current/backend
EnvironmentFile=/etc/site/api.env
ExecStart=/usr/bin/node dist/src/main.js
Restart=on-failure
RestartSec=5
# Endurecimiento básico; ajuste las rutas si su diseño difiere.
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=/opt/site/shared /var/lib/site/uploads
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now site-api
sudo systemctl status site-api
sudo journalctl -u site-api -f
```

La API valida la configuración al arrancar: si falta `DATABASE_URL`, el secreto
es corto, `COOKIE_SECURE` es falso o `PUBLIC_ORIGIN` no es un origen HTTPS válido,
el proceso termina con código 1 y el error queda en el journal. Corrija el
entorno antes de reintentar.

## 7. Proxy inverso (ejemplo nginx)

Ejemplo de referencia; adáptelo a su proxy. El certificado y su renovación son
responsabilidad de la infraestructura.

```nginx
server {
    listen 443 ssl http2;
    server_name site.example.com;

    ssl_certificate     /etc/letsencrypt/live/site.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/site.example.com/privkey.pem;

    # Importación CSV: 5 MB de archivo + formulario.
    client_max_body_size 6m;

    root  /opt/site/current/frontend;
    index index.html;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy no-referrer always;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    # Recomendado: no exponer Swagger en producción.
    location /api/docs { return 404; }
    location = /api/docs-json { return 404; }

    # El shell y el service worker no se cachean de forma agresiva.
    location = /index.html { add_header Cache-Control "no-cache"; }
    location = /ngsw.json  { add_header Cache-Control "no-cache"; }

    location / {
        try_files $uri $uri/ /index.html;
    }
}

server {
    listen 80;
    server_name site.example.com;
    return 301 https://$host$request_uri;
}
```

Compruebe en el despliegue:

- `https://site.example.com` carga la aplicación y el certificado es válido.
- `https://site.example.com/api/v1/health` responde JSON con `status: ok`.
- Una petición a `http://` redirige a HTTPS.
- `/api/docs` está bloqueado o requiere control de acceso.
- El tamaño de subida permite la importación de 5 MB y 10 000 filas.

## 8. Verificación tras el arranque

```bash
# 1. Proceso vivo
curl -fsS https://site.example.com/api/v1/health

# 2. Base de datos y autenticación (health no consulta MySQL)
curl -fsS -X POST https://site.example.com/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"OPERADOR","password":"CONTRASENA"}'
# Guarde el accessToken y consulte una página real:
curl -fsS 'https://site.example.com/api/v1/extinguishers?page=1&pageSize=1' \
  -H "Authorization: Bearer $TOKEN"
```

Criterios mínimos:

- `/health` responde `status: ok` y `environment: production`.
- El login de una cuenta autorizada devuelve `accessToken` y permisos.
- El listado devuelve `data` y `meta.total`; si la base está vacía, al menos
  responde 200 con `meta.total = 0`.
- La respuesta incluye `X-Request-Id`; los errores no muestran SQL ni stack.
- En el navegador, la cámara QR funciona solo sobre HTTPS (o `localhost`).

## 9. Logs y monitoreo

- **Aplicación:** stdout/stderr al journal de systemd. Consulte
  `journalctl -u site-api` y `journalctl -u site-api -p err`.
- **Acceso y errores HTTP:** en el proxy. Vigile los 5xx, los 429 de login/QR y
  los intentos repetidos desde una misma IP.
- **Respaldo:** código de salida y log del script. Un código distinto de cero es
  un fallo que debe atenderse; configure `BACKUP_FAILURE_HOOK` o `MAILTO`.
- **Base de datos:** disponibilidad y espacio. El endpoint `/health` **no**
  comprueba MySQL; use el login o una consulta real como prueba.
- **Certificado TLS:** vigile la fecha de vencimiento y automatice la renovación.
- **Disco:** espacio en la partición de MySQL, en la de respaldos y en `/var/log`.
- **Sincronización offline:** dispositivos activos, última sincronización y
  borradores en conflicto (pantalla **Sincronización**).

Alertas mínimas sugeridas (ajuste los umbrales a la operación real): API caída,
errores 5xx sostenidos, respaldo fallido, disco > 80 %, certificado a menos de
30 días, base inaccesible.

## 10. Tareas periódicas

| Frecuencia | Tarea |
|---|---|
| Diaria | Revisar que el respaldo terminó con código 0 y su log; revisar alertas de vencimiento, conflictos de sincronización y, si el resumen por correo está activo, la cola de salida (pendientes y fallidos). |
| Semanal | Revisar espacio en disco, errores del journal, intentos de login anómalos y dispositivos offline inactivos. |
| Mensual | Revisar usuarios y roles activos, auditoría de acciones sensibles y dependencias (`npm audit --omit=dev`). |
| Según política | Ensayo de restauración en una base limpia; rotación de secretos y de la clave de respaldo; revisión de certificados. |

No existe purga automática de historial, movimientos ni auditoría (D-21). La
retención de respaldos está desactivada por defecto (S-12D-1); cualquier borrado
debe ser una decisión documentada del responsable.

### 10.1 Resumen diario por correo (fase 5)

- **Activación:** un administrador con `alerts.settings` lo activa en
  **Administración → Notificaciones por correo**. Mientras esté desactivado no se
  genera ni envía ningún correo, aunque el programador siga activo.
- **Hora y categorías:** la hora se interpreta en `America/Lima`. Las categorías
  `VENCIDO` y `POR_VENCER` son independientes; el umbral de «por vencer» procede
  de los umbrales de alerta, no de este formulario.
- **Ejecución:** el programador revisa cada minuto y ejecuta una sola vez por día
  y destinatario. Si ya se ejecutó, solo reintenta filas pendientes hasta
  `MAIL_MAX_ATTEMPTS`.
- **Ejecución manual:** el botón **Ejecutar ahora** exige que el resumen esté
  activo; el correo de prueba se envía solo al usuario autenticado.
- **Cola:** `email_outbox` conserva cada envío, su estado y el error acotado. No se
  borra; el cuerpo del mensaje no se guarda en la auditoría.
- **Diagnóstico:** si hay fallos, revise `journalctl -u site-api` y la cola en la
  pantalla; verifique host, puerto, TLS y credenciales SMTP. Un error de
  autenticación del proveedor no se reintenta indefinidamente.

## 11. Respaldo y restauración

Procedimiento completo, variables, custodia de la clave y simulacro cronometrado:
`docs/respaldo-y-restauracion.md`.

Resumen operativo:

```bash
# Respaldo diario (cron/systemd)
DATABASE_URL='mysql://site_backup:...@10.0.0.10:3306/site' \
BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
BACKUP_DIR=/var/backups/site \
/opt/site/current/scripts/backup.sh

# Restauración de ensayo en base limpia
RESTORE_ALLOW_DB=site_restore RESTORE_GRANT_USER=site \
  /opt/site/current/scripts/restore.sh \
  --file /var/backups/site/<archivo>.sql.enc --target site_restore --yes
```

RPO 24 h y RTO 4 h (D-23). El RTO medido en el simulacro fue de segundos; el
tiempo real incluye detener la API, verificar y conmutar.

### 11.1 Adjuntos

`scripts/backup.sh` solo respalda MySQL. Si la instalación usa adjuntos (fases 3 y 4),
copie `UPLOADS_DIR` en la misma ventana y guarde el checksum junto al respaldo de
la base; el procedimiento está en `docs/respaldo-y-restauracion.md`. Al restaurar
en otro servidor, deje los archivos en la ruta configurada por el backend.

## 12. Actualización y reversión

### 12.1 Actualización

1. Anuncie la ventana si el cambio requiere detener la API.
2. Ejecute un respaldo y verifique su checksum.
3. Construya y publique la nueva release en `releases/<fecha>`.
4. Aplique migraciones con el usuario de migraciones.
5. Cambie `current` al nuevo directorio y reinicie la API
   (`systemctl restart site-api`).
6. Ejecute la verificación de la sección 8 y una prueba funcional breve.
7. Si algo falla, siga la reversión.

### 12.2 Reversión

1. Vuelva `current` a la release anterior y reinicie la API.
2. Si la migración cambió el esquema de forma incompatible, restaure el respaldo
   previo y vuelva a desplegar la versión anterior. Coordine con el responsable:
   se pierde lo escrito después del respaldo.
3. Registre el incidente, la versión, la hora y los datos asumidos como perdidos.

## 13. Incidentes

| Síntoma | Primeras acciones |
|---|---|
| La API no responde | `systemctl status site-api`; revisar `journalctl -u site-api`; comprobar disco, MySQL y variables. Reiniciar una vez; si persiste, revertir. |
| Error de conexión a MySQL | Comprobar red/VPN/túnel, que MySQL escuche en la red privada y que las credenciales no hayan cambiado. No recrear ni borrar la base. |
| Disco lleno | Ampliar o liberar espacio de logs/respaldos según la política. No borrar datos de la base ni auditoría para liberar espacio. |
| Respaldo fallido | Leer el log y el código de salida; revisar clave, permisos, disco y credenciales; ejecutar un respaldo manual y no dar el día por cubierto hasta que termine bien. |
| Restauración fallida | La base destino queda a medias; corregir la causa y repetir con `RESTORE_DROP_EXISTING=1`. No restaurar sobre `site` con la API en marcha. |
| Certificado vencido | Renovar/emitir el certificado, recargar el proxy y comprobar HTTPS. La cámara QR no funciona sin contexto seguro. |
| Credencial comprometida | Desactivar al usuario, resetear su contraseña, revisar la auditoría, rotar `JWT_ACCESS_SECRET` si el alcance es mayor y rotar la contraseña de MySQL. |
| Cámara o lector QR no funciona | Verificar HTTPS, permiso de cámara y que el campo de entrada manual/USB tenga el foco. La lectura manual sigue disponible. |
| Borradores en conflicto | Abrir **Sincronización**, leer el código y el mensaje, corregir el dato y reintentar; si el hecho ya ocurrió, registrarlo como movimiento nuevo. Nunca editar la base para “cuadrar” el historial. |
| Auditoría o historial incompleto | No borrar ni sobrescribir registros; documentar el caso y corregir con un movimiento de ajuste justificado. |

## 14. Seguridad operativa

- **Altas y bajas de usuarios:** crear con rol mínimo necesario, contraseña
  temporal y cambio obligatorio. Desactivar (no borrar) al egreso. El reset de
  contraseña es administrativo y obliga cambio.
- **Roles:** la matriz `ADMIN`, `ALMACEN`, `SEGURIDAD`, `CONSULTA` es una semilla
  editable; el backend verifica permisos, no nombres. Revise los cambios de rol
  en la auditoría.
- **Swagger:** `/api/docs` está disponible por defecto; bloquéelo en el proxy si
  producción no lo necesita (ver sección 7).
- **Dependencias:** ejecute `npm audit --omit=dev` antes de cada release. La
  excepción de `@prisma/config` está documentada en `docs/seguridad.md`.
- **Secretos:** no se versionan. `.env.production.example` solo contiene
  marcadores. Rote el secreto JWT y la clave de respaldo según la política.
- **Auditoría:** revise periódicamente las acciones sensibles (baja, ajuste,
  cambio de condición, administración de usuarios y roles).
- **Datos:** el QR solo identifica el activo; escanearlo no concede acceso. No
  publique listados con datos personales fuera de la organización.

## 15. Limitaciones conocidas

- No hay *point-in-time recovery* ni binlogs: el RPO depende del respaldo diario.
- El límite de login/QR es en memoria y asume una sola instancia.
- El programador del resumen usa un bloqueo en memoria: con varias instancias,
  todas comprueban la hora, pero la clave única de la cola evita duplicados; el
  reintento de pendientes también es idempotente.
- El resumen no procesa rebotes ni quejas del proveedor SMTP; esos eventos deben
  revisarse en el proveedor o en la cola de salida.
- La copia fuera del sitio no es automática; es un paso operativo (S-12D-2).
- La restauración no es transaccional: una interrupción deja la base destino a
  medias y exige repetirla.
- La CSP permite estilos y scripts inline por Swagger y la etiqueta imprimible.
- La capacitación del personal y la aceptación formal de la puerta H9 las
  registra el propietario; este documento y el manual son el material de apoyo.
