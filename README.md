# SITE - Inventario y trazabilidad de extintores

Aplicación web para registrar cada extintor como un activo individual, consultar su
ubicación actual y conservar el historial de movimientos, inspecciones y servicios.

## Estado del proyecto

**Fases 0 a 7C y fase 8 (bloques 8A, 8B y 8C) implementadas y verificadas:** modelo
de datos, autenticación y auditoría, ubicaciones y catálogos, alta transaccional de
extintores con QR y etiqueta, carga inicial CSV/JSON con dry-run, motor de
movimientos con baja e historial, ciclo de mantenimiento con servicios y
proyección de vencimientos, inspecciones con fecha objetivo, alertas y umbrales,
dashboard operativo y reportes con exportación CSV, PDF y Excel. El frontend incluye inicio de
sesión, renovación y cierre de sesión, cambio obligatorio de contraseña, armazón
responsive con menú por permisos, el listado de inventario con filtros y
paginación de servidor (fase 9A), la ficha del activo, el alta, la edición técnica
y el cambio de condición (fase 9B), el escaneo QR con cámara, la entrada
manual/USB y la etiqueta imprimible (fase 9C), el dashboard (fase 10A), el
historial, detalle y asistente de movimientos `SALIDA`, `TRASLADO` y
`RETORNO_ALMACEN` (fase 10B), la baja y el ajuste de colocación y el movimiento
para varios extintores seleccionados (fase 10C), el ciclo de mantenimiento
desde la interfaz: listado, detalle, envío, servicios y retorno (fase 10D), y las
inspecciones: listado, detalle y registro con checklist libre y próxima fecha
(fase 10E), y las alertas calculadas con su resumen y la configuración de
umbrales (fase 10F), los reportes de inventario, movimientos, mantenimiento,
inspecciones y bajas con exportación CSV, PDF y Excel (fases 10G, 2A y 2B) y la administración de
usuarios y roles con protección de autobloqueo (fase 10H-1), de ubicaciones
(fase 10H-2), de catálogos de tipos de extintor y contrapartes externas
(fase 10H-3) y la consulta de solo lectura de la auditoría con filtros de
servidor y detalle antes/después (fase 10H-4), con una portada de administración
que redirige según los permisos del usuario. La fase 11A incorpora el registro y
la administración de dispositivos offline, la descarga del alcance de lectura y
el estado de la ventana de sincronización de 7 días; la fase 11B agrega la
confirmación de borradores de movimiento, inspección y mantenimiento con captura
offline auditable e idempotencia por `clientUuid`; la fase 11C incorpora la PWA,
la sincronización desde la interfaz y la consulta de la copia local cifrada cuando
no hay red; la fase 11D agrega la captura explícita de borradores cifrados desde
los formularios, la cola de sincronización con conflictos y la advertencia y
limpieza de datos locales al cerrar sesión; la fase 11E agrega la guía operativa,
la evidencia y la comprobación de los artefactos PWA en CI; la fase 12B agrega
Helmet, CSP, HSTS, redirección HTTPS, validación estricta de CORS y cookies, y la
matriz de pruebas de seguridad T-SEC-01..17; la fase 12C agrega el escenario de
volumen determinista (10 000 activos y 100 000 movimientos), la medición
T-PER-01..06 y la revisión de planes `EXPLAIN`; la fase 12D agrega la
verificación reproducible de migraciones, el respaldo cifrado AES-256 con
checksum y la restauración cronometrada con guardas de base destino; la fase 12E
agrega la configuración de producción, el runbook de operación, el manual de
usuario y la preparación de la puerta H9. Incluye pruebas E2E con Playwright y
axe contra la API real. Con 12E, las subfases 12A–12E quedan implementadas y
verificadas; la aprobación formal de H9 y la capacitación corresponden al
propietario.

La evidencia completa, con los comandos y su salida real, está en
`docs/evidencias/` y en `docs/plan-implementacion.md`.

La fase 2D incorpora la corrección de inspecciones y servicios desde la
interfaz: cada corrección es un registro nuevo con `correctsId`, el original se
conserva, el motivo queda en la auditoría y las fechas objetivo se recalculan
desde el último hecho vigente.

La fase 2E incorpora la interfaz de carga inicial en
`/app/extintores/importar`: descarga de plantilla CSV, previsualización con
reporte por fila, conciliación por sede y ubicación, y confirmación con el
comprobante del dry-run. Cambiar el archivo o los datos invalida la
previsualización; la página no interpreta reglas de negocio, solo muestra el
reporte del servidor.

La fase 3 incorpora adjuntos opcionales para servicios de mantenimiento e
inspecciones: carga de PDF, JPG o PNG (máximo 5 MB y 5 activos por registro),
descarga autenticada y anulación con motivo auditado, sin borrado físico. El
alcance y las reglas están en D-13; el almacenamiento local se configura con
`UPLOADS_DIR` y debe respaldarse junto con la base de datos.

La fase 4 extiende esos adjuntos a todos los movimientos, incluida la baja, con
los mismos límites y permisos (`movements.create` para escribir y `movements.read`
para leer). El panel aparece en el detalle del movimiento; el adjunto sigue siendo
opcional y `documentRef` conserva su obligatoriedad.

La fase 5 añade un resumen diario de alertas por correo en
`/app/admin/notificaciones`: destinatarios activos con `alerts.read`, máximo un
envío por persona y día, cola persistente y configuración desactivada por defecto.
En desarrollo y pruebas el correo se simula en memoria; en producción se configura
SMTP con las variables `MAIL_*` (ver `.env.production.example`).

La fase 6 añade **Tomar foto** al panel de adjuntos: la cámara del navegador
captura la evidencia, la imagen se reduce a JPEG (máximo 1600 px de lado mayor) y
se sube por el mismo endpoint de adjuntos. No cambia el esquema ni los permisos;
el selector de archivos sigue disponible como alternativa y la cámara solo
funciona en contexto seguro.

| Componente | Tecnología |
|---|---|
| Frontend | Angular 21 + TypeScript |
| Backend | NestJS 11 + TypeScript |
| Base de datos | MySQL 8 |
| ORM | Prisma 6 |

## Requisitos

- Node.js 22.17 o superior dentro de la línea 22 (el CLI de Nest 12 exige 22.22.3;
  este repositorio usa Nest 11 para no bloquear el entorno actual).
- npm 10 o superior.
- Docker Desktop con Compose v2 (opcional si usas un MySQL local).

## Instalación

```bash
# Backend
cd backend
npm ci

# Frontend
cd ../frontend
npm ci
```

El frontend incluye `.npmrc` con `legacy-peer-deps=true` porque Angular 21 y
Vitest 4 declaran peers que npm 10 no resuelve sin ese ajuste.

## Base de datos

> Requisito en Windows: Docker Desktop necesita WSL2 con la «Plataforma de máquina
> virtual» habilitada. Sin eso, el motor no inicia (`HCS_E_HYPERV_NOT_INSTALLED`).

```bash
# Desde la raíz del repositorio
docker compose up -d mysql
```

El contenedor crea la base `site` con el usuario `site`. La cadena de conexión de
ejemplo está en `.env.example`.

Si el puerto 3306 ya está ocupado (por ejemplo, por un MySQL local), define
`MYSQL_PORT=3307` y usa `mysql://site:site@localhost:3307/site` en tu `.env`.
En este equipo quedó así y la conexión se verificó con MySQL 8.4.13.

Para detener y eliminar los datos:

```bash
docker compose down -v
```

### Migraciones y datos de desarrollo

```bash
cd backend
# Aplica las migraciones versionadas (no borra datos)
npm run db:migrate

# Carga datos ficticios de desarrollo; es idempotente
npm run db:seed
```

La semilla crea el usuario `admin@site.local`. Si no defines
`SEED_ADMIN_PASSWORD`, se genera una contraseña temporal y se muestra una sola vez
en la consola; el administrador debe cambiarla en el primer inicio de sesión.

Las pruebas de integración y e2e usan una base separada `site_test`, creada y
migrada automáticamente por `backend/test/integration/global-setup.ts`:

```bash
npm run test:integration
npm run test:e2e
```

La URL de pruebas se resuelve así: si defines `TEST_DATABASE_URL`, se usa tal
cual; si no, se deriva de `DATABASE_URL` cambiando el nombre de la base por
`<nombre>_test` (por ejemplo, `site` → `site_test`) y conservando servidor y
credenciales. Sin ninguna de las dos, se usa el valor local
`mysql://site:site@localhost:3307/site_test`.

El administrador para crear la base se deriva del mismo servidor con el usuario
`root` (`TEST_DATABASE_ADMIN_URL` permite cambiarlo). El setup se niega a
ejecutarse si la base de pruebas resuelta se llama `site`.

### Verificación de migraciones y respaldos

```bash
cd backend
# Base desechable site_mig_test: migra desde cero, siembra y prueba una
# migración incremental sobre datos existentes (T-MIG-01..04)
npm run db:verify-migrations
```

El respaldo cifrado y la restauración usan `scripts/backup.sh` y
`scripts/restore.sh`:

```bash
# Respaldo: cifra en flujo, calcula SHA-256 y escribe metadatos
BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
BACKUP_DIR=/var/backups/site \
DATABASE_URL='mysql://site:clave@host:3306/site' \
./scripts/backup.sh

# Restauración en una base limpia autorizada
RESTORE_ALLOW_DB=site_restore RESTORE_GRANT_USER=site \
  ./scripts/restore.sh --file <respaldo>.sql.enc --target site_restore --yes
```

El procedimiento completo (custodia de la clave, programación diaria con
cron/systemd, copia externa, recuperación de producción y RPO/RTO) está en
`docs/respaldo-y-restauracion.md`.

### Almacenamiento de adjuntos

Los adjuntos de las fases 3 y 4 se guardan en disco, no en MySQL. Define `UPLOADS_DIR`
con una ruta absoluta fuera del repositorio (por ejemplo
`/var/lib/site/uploads`); si se omite, el backend usa `uploads/` relativo a su
directorio de trabajo. El archivo se escribe primero en un temporal y se renombra
de forma atómica; la base conserva la clave opaca, el checksum SHA-256 y la
trazabilidad de carga/anulación.

- El directorio debe tener permisos de escritura para el proceso del backend y
  permisos de lectura restringidos para el resto de usuarios del sistema.
- El respaldo debe incluir `UPLOADS_DIR` además de la base de datos; un respaldo
  solo de MySQL deja los adjuntos inutilizables.
- La descarga exige sesión con `maintenance.read`, `inspections.read` o
  `movements.read`; no hay URL pública ni acceso por el QR.
- Al anular un adjunto, el archivo permanece en disco para conservar la
  evidencia. La limpieza física, si una política aprobada la exige, se hace
  fuera de la aplicación con registro de la operación.

## Ejecución en desarrollo

```bash
# Backend (http://localhost:3000/api/v1)
cd backend
npm run start:dev

# Frontend (http://localhost:4200)
cd ../frontend
npm start
```

El frontend compila `apiBaseUrl: '/api/v1'` y `proxy.conf.json` redirige `/api`
hacia `http://localhost:3000` durante `ng serve`. Así la cookie de refresh es del
mismo origen y no se depende de CORS en desarrollo. En producción, el servidor web
que publique el frontend debe aplicar la misma regla de proxy o servir API y
aplicación bajo el mismo origen.

### Pruebas E2E del frontend

La suite usa Playwright y `@axe-core/playwright` contra la API real. Cambia la
contraseña del administrador y retira temporalmente `dashboard.read` al rol
`CONSULTA`, por lo que **exige una base desechable** ya migrada y sembrada. No la
ejecutes contra una base con datos reales.

```bash
cd backend
# Prepare la base desechable de E2E (no la de desarrollo).
# PowerShell:
$env:DATABASE_URL='mysql://site:site@localhost:3307/site_e2e'
$env:SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'
# Linux/macOS/Git Bash:
# export DATABASE_URL='mysql://site:site@localhost:3307/site_e2e'
# export SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'
npm run db:migrate
npm run db:seed
npm run build

cd ../frontend
npx playwright install chromium

$env:E2E_SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'
npm run e2e
```

| Variable | Valor por defecto | Uso |
|---|---|---|
| `E2E_DATABASE_URL` | `mysql://site:site@localhost:3307/site_e2e` | Base desechable que usa el backend levantado por Playwright. |
| `E2E_API_URL` | `http://localhost:3000/api/v1` | API que consumen los ayudantes de las pruebas. |
| `E2E_BASE_URL` | `http://127.0.0.1:4200` | Dirección del frontend. |
| `E2E_BACKEND_URL` | `http://localhost:3000` | Dirección del backend. |
| `E2E_SEED_ADMIN_PASSWORD` | `E2eAdmin#2026seed` | Contraseña con la que se sembró el administrador. |
| `E2E_ADMIN_PASSWORD` | `E2eAdmin#2026final` | Contraseña definitiva que dejan las pruebas. |

La suite cubre protección de rutas, credenciales inválidas, cambio obligatorio de
contraseña, renovación de sesión, cierre de sesión, 403 sin permiso, menú oculto,
tablero de inicio con datos reales, listado de inventario con filtros del servidor,
navegación desde la lista a la ficha, alta desde la interfaz, edición de datos
técnicos, cambio de condición con motivo, registro de una salida con su
confirmación y consulta del historial filtrado por código, resolución de un código
escrito o leído por USB, etiqueta imprimible con el QR del activo, baja del
extintor con confirmación y estado retirado, reactivación mediante un ajuste de
colocación, movimiento de varios extintores seleccionados, importación de carga
inicial con plantilla, dry-run, invalidación de la previsualización y
confirmación, corrección de una inspección y de un servicio de mantenimiento
conservando el original y bloqueando una segunda corrección, administración de
usuarios con clave temporal y desactivación, matriz de permisos con advertencia
de autobloqueo, alta, edición y desactivación de ubicaciones, uso a 360 px y
navegación por teclado con foco visible. La fase 12A agrega tres suites de
aceptación: `acceptance.spec.ts` recorre el ciclo completo con usuarios reales de
`ALMACEN`, `SEGURIDAD`, `CONSULTA` y `ADMIN`; `resilience.spec.ts` cubre cámara
denegada, código inexistente, origen incorrecto, doble envío, pérdida de red y
refresh inválido; `permissions.spec.ts` valida la matriz de permisos y el usuario
inactivo; `imports.spec.ts` cubre la carga inicial CSV contra la API real,
comprueba que el dry-run no escribe y que un archivo inválido se rechaza;
`corrections.spec.ts` corrige una inspección y un servicio, comprueba que el
original se conserva y que una segunda corrección se bloquea; `attachments.spec.ts`
sube, descarga y anula un adjunto de inspección y otro de movimiento con motivo
auditado. Son 57 pruebas.
axe valida WCAG 2.1/2.2 AA. En CI, el trabajo `e2e` levanta MySQL 8.4, migra, siembra, compila el
backend, instala Chromium y ejecuta la suite; si falla, publica el reporte HTML
como artefacto.

Endpoints disponibles:

| Ruta | Descripción |
|---|---|
| `GET /api/v1/health` | Estado del servicio (público) |
| `POST /api/v1/auth/login` | Inicio de sesión (correo y contraseña) |
| `POST /api/v1/auth/refresh` | Rotación del refresh token |
| `POST /api/v1/auth/logout` | Cierre de sesión |
| `GET /api/v1/auth/me` | Perfil, roles y permisos efectivos |
| `POST /api/v1/auth/change-password` | Cambio de contraseña propio |
| `GET/POST /api/v1/users` | Consulta y alta de usuarios |
| `GET /api/v1/roles`, `GET /api/v1/permissions` | Catálogos de autorización |
| `PUT /api/v1/roles/:id/permissions` | Matriz de permisos del rol |
| `GET /api/v1/audit-logs` | Auditoría (requiere `audit.read`) |
| `GET/POST /api/v1/devices` | Dispositivos offline; alta y listado con `devices.manage` |
| `GET /api/v1/devices/mine` | Dispositivos asignados al usuario autenticado |
| `GET/PATCH /api/v1/devices/:id` | Detalle, etiqueta, asignación y activación/desactivación |
| `GET /api/v1/sync/scope` | Alcance de lectura offline por `deviceId` |
| `GET /api/v1/sync/status` | Estado y ventana de sincronización del dispositivo |
| `POST /api/v1/sync/drafts` | Confirma un lote de borradores offline (movimiento, inspección, mantenimiento) |
| `GET/POST /api/v1/locations` | Ubicaciones; `tree=true` devuelve la jerarquía |
| `GET/PATCH /api/v1/locations/:id` | Detalle y edición de nombre, dirección o padre |
| `POST /api/v1/locations/:id/deactivate` | Desactivación lógica con validación de dependencias |
| `GET /api/v1/locations/:id/extinguishers` | Inventario de la ubicación o sede |
| `GET/POST /api/v1/extinguisher-types` | Catálogo de tipos de extintor |
| `GET/PATCH /api/v1/extinguisher-types/:id` | Detalle, edición y desactivación; recalcula fechas `EQUIPO` |
| `GET/POST /api/v1/external-parties` | Catálogo de proveedores y talleres |
| `GET/PATCH /api/v1/external-parties/:id` | Detalle, edición y desactivación lógica |
| `GET/POST /api/v1/extinguishers` | Listado filtrado y alta transaccional con `Idempotency-Key` |
| `GET /api/v1/extinguishers/by-code/:assetCode` | Resolución de QR o código manual (con rate limit) |
| `GET/PATCH /api/v1/extinguishers/:id` | Ficha completa y edición con `rowVersion` |
| `POST /api/v1/extinguishers/:id/condition` | Cambio de condición técnica con motivo (SEGURIDAD/ADMIN) |
| `GET /api/v1/extinguishers/:id/qr` | QR PNG/SVG del código del activo |
| `GET /api/v1/extinguishers/:id/label` | Etiqueta HTML imprimible |
| `POST /api/v1/extinguishers/imports/dry-run` | Previsualiza una carga inicial CSV/JSON sin escribir datos |
| `POST /api/v1/extinguishers/imports` | Confirma la carga con el comprobante del dry-run |
| `POST /api/v1/extinguishers/:id/movements` | `SALIDA`, `TRASLADO` o `RETORNO_ALMACEN` con `Idempotency-Key` |
| `POST /api/v1/extinguishers/:id/retire` | Baja directa con evidencia obligatoria |
| `POST /api/v1/extinguishers/:id/adjustments` | Ajuste excepcional de colocación (ADMIN) |
| `GET /api/v1/extinguishers/:id/movements` | Historial paginado del activo |
| `GET /api/v1/movements`, `GET /api/v1/movements/:id` | Historial global filtrado y detalle inmutable |
| `GET /api/docs` | Swagger generado en tiempo de ejecución |

El access token se envía como `Authorization: Bearer <token>`. El refresh token
viaja en una cookie `HttpOnly` con `SameSite=Strict`; el frontend no debe
guardarlo en `localStorage`. El administrador sembrado debe cambiar su contraseña
en el primer inicio de sesión.

### Carga inicial

La importación (D-24) exige previsualizar antes de escribir. Ambos endpoints son
`multipart/form-data` y requieren el permiso `extinguishers.create`:

| Campo | Obligatorio | Descripción |
|---|---|---|
| `file` | Sí | CSV o JSON, máximo 5 MB y 10 000 filas, UTF-8. |
| `format` | Sí | `CSV` o `JSON`. |
| `receivedBy` | Sí | Receptor de la carga; se copia al `INGRESO` de cada fila. |
| `documentRef` | Sí | Referencia documental (acta, inventario, correo). |
| `reason` | Sí | Motivo común de los `INGRESO`. |
| `dryRunToken` | Solo al confirmar | Comprobante del dry-run; vence a las 24 h y está ligado al usuario y al archivo. |

Columnas: `serialNumber`, `typeCode`, `brand`, `model`, `capacityValue`,
`capacityUnit`, `manufactureDate`, `acquiredAt`, `commissionedAt`,
`manufacturerExpiryDate`, `sedeCode`, `locationCode`, `technicalCondition`,
`notes`. Son obligatorias `typeCode`, `capacityValue`, `capacityUnit`,
`sedeCode`, `locationCode` y `technicalCondition`.

Ejemplo con `curl`:

```bash
curl -X POST http://localhost:3000/api/v1/extinguishers/imports/dry-run \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@inventario.csv" \
  -F "format=CSV" \
  -F "receivedBy=Carlos Ruiz" \
  -F "documentRef=ACTA-CARGA-2026-001" \
  -F "reason=Carga inicial conciliada con verificación física"
```

La confirmación repite el mismo archivo y campos, añadiendo `dryRunToken`. Cada
fila válida se importa en su propia transacción como `CARGA_INICIAL`; las filas
inválidas se omiten y se reportan. Repetir la confirmación no duplica activos.
El detalle de columnas y reglas está en `docs/diseno-api.md` §4.3.

La misma operación está disponible en la interfaz, en **Inventario → Importar
carga inicial** (permiso `extinguishers.create`). La página permite descargar la
plantilla, previsualizar el archivo y confirmar la carga; los controles se
describen en el manual de usuario (§6.1).

### Movimientos

`POST /api/v1/extinguishers/:id/movements` acepta `SALIDA`, `TRASLADO` y
`RETORNO_ALMACEN`. Cada petición exige `Idempotency-Key` y el `rowVersion`
actual del extintor:

```json
{
  "type": "SALIDA",
  "originLocationId": "2d9a...",
  "destinationLocationId": "7e4c...",
  "movedAt": "2026-11-10T15:30:00-05:00",
  "requestedBy": "Juan Pérez",
  "deliveredBy": "Juan Pérez",
  "receivedBy": "Carlos Ruiz",
  "reason": "Instalación en sede Lima",
  "documentRef": "ACTA-2026-001",
  "rowVersion": 3
}
```

Reglas aplicadas por el servidor:

- El origen debe coincidir con la colocación actual (`409 ORIGIN_MISMATCH`).
- `SALIDA` solo va de almacén a área; `TRASLADO` solo almacén↔almacén o
  área↔área; `RETORNO_ALMACEN` solo de área a almacén. `TALLER` se reserva para
  mantenimiento.
- Un extintor `NO_OPERATIVO` no puede quedar en un área
  (`422 CONDITION_NOT_ASSIGNABLE`).
- `movedAt` exige zona horaria, no puede superar 5 minutos en el futuro ni ser
  anterior al alta o al último movimiento.
- `authorizedBy` y `documentRef` son opcionales en estos tres movimientos;
  `BAJA` y `AJUSTE` los exigen, junto con el motivo.
- `BAJA` se rechaza si hay una orden de mantenimiento activa. `AJUSTE` es
  exclusivo de `ADMIN`, no cambia la condición técnica y exige
  `correctsMovementId` para reactivar una baja.

El movimiento y la actualización de estado/ubicación se confirman en una sola
transacción con bloqueo de fila y secuencia por activo. Un `rowVersion`
desactualizado responde `409 CONCURRENCY_CONFLICT`; un reintento idéntico
devuelve `200` con `Idempotent-Replay: true`.

### Mantenimiento (fase 6A)

| Endpoint | Uso |
|---|---|
| `POST /api/v1/extinguishers/:id/maintenance/send` | Crea la orden y el `ENVIO_MANTENIMIENTO`. |
| `POST /api/v1/maintenance-orders/:id/services` | Registra un servicio dentro de la orden. |
| `POST /api/v1/extinguishers/:id/services` | Servicio interno sin orden; no cambia colocación ni estado. |
| `POST /api/v1/maintenance-orders/:id/return` | `RETORNO_MANTENIMIENTO` y cierre de la orden. |
| `POST /api/v1/maintenance-services/:id/corrections` | Corrige un servicio con una fila nueva; conserva orden, proveedor y ejecutor (fase 2D). |
| `GET /api/v1/maintenance-orders` | Lista con filtros por estado, proveedor, taller, activo y retorno previsto. |
| `GET /api/v1/maintenance-orders/:id` | Orden con sus servicios. |

Reglas aplicadas por el servidor:

- La orden nace en `EN_PROVEEDOR` para proveedor externo o taller interno; solo
  puede existir una orden activa por extintor (`409 MAINTENANCE_ORDER_ACTIVE`).
- El envío externo exige `documentRef`; el taller interno debe ser una ubicación
  activa de tipo `TALLER`.
- El retorno exige al menos un servicio (`422 MAINTENANCE_SERVICE_REQUIRED`),
  que el extintor siga en el proveedor/taller de la orden y un destino activo
  `ALMACEN` o `AREA`.
- En una orden externa el `providerId` del servicio debe coincidir con el de la
  orden; en una orden interna `performedByUserId` es obligatorio.
- `performedAt` exige zona horaria, no puede superar 5 minutos en el futuro ni
  ser anterior al alta o a la apertura de la orden. `nextDueDate` debe ser
  posterior a la fecha local del hecho.
- Cada servicio actualiza solo su categoría de vencimiento y no reemplaza una
  fecha más reciente. El resultado del servicio es evidencia y no cambia la
  condición técnica ni la ubicación.
- Costo y moneda son opcionales y coherentes entre sí; no se asume moneda por
  defecto.
- La corrección crea un servicio nuevo con `correctsId`, exige `reason` (solo en
  auditoría), no corrige dos veces el mismo hecho (`409 CORRECTION_ALREADY_EXISTS`)
  y se admite aunque la orden esté cerrada si el activo no está dado de baja.

### Inspecciones (fase 6B)

| Endpoint | Uso |
|---|---|
| `POST /api/v1/extinguishers/:id/inspections` | Registra la inspección y actualiza la fecha objetivo `INSPECCION`. |
| `GET /api/v1/inspections` | Lista con filtros por extintor, código, resultado y rango de fecha. |
| `GET /api/v1/inspections/:id` | Detalle de la inspección. |
| `POST /api/v1/inspections/:id/corrections` | Corrige la inspección con un registro nuevo (fase 2D). |

Reglas aplicadas por el servidor:

- La escritura exige `Idempotency-Key`; un reintento idéntico responde `200`
  con `Idempotent-Replay: true`.
- `inspectedAt` exige zona horaria y no puede superar 5 minutos en el futuro ni
  ser anterior al alta. `inspectedOn` se deriva en `America/Lima` y no lo envía
  el cliente. `nextDueDate` debe ser posterior a `inspectedOn`.
- El `checklist` es un objeto JSON libre de hasta 20 KB; no se impone un
  catálogo reglamentario.
- El resultado es evidencia: no cambia la condición técnica (D-28), el estado
  logístico, la colocación ni `rowVersion`.
- Cada inspección reemplaza solo la categoría `INSPECCION` y no reemplaza una
  fecha más reciente.
- La corrección (fase 2D) crea una inspección nueva con `correctsId`, exige
  `reason` (5–500 caracteres, solo en auditoría) y no permite corregir dos veces
  el mismo hecho ni corregir una corrección.
- La ficha del extintor incluye `lastInspection` y `openMaintenanceOrder`.

### Alertas, dashboard y reportes (fase 7)

| Endpoint | Uso |
|---|---|
| `GET /api/v1/alerts` | Alertas calculadas por activo y categoría, con filtros y paginación. |
| `GET /api/v1/alerts/summary` | Conteos por categoría y estado. |
| `GET /api/v1/alert-settings` | Umbrales configurados (`daysBefore` puede ser nulo). |
| `PUT /api/v1/alert-settings/:eventType` | Configura `daysBefore` y `enabled`; solo `ADMIN`. |
| `GET /api/v1/dashboard/summary` | Totales operativos, ubicación, mantenimiento y alertas. |
| `GET /api/v1/reports/:type` | Inventario, movimientos, mantenimiento, inspecciones y bajas. |
| `GET /api/v1/reports/:type/export` | CSV, PDF o Excel con los mismos filtros; exige `reports.export`. |

Reglas aplicadas por el servidor:

- Estados de alerta: `VENCIDO` (fecha anterior a hoy), `POR_VENCER` (solo con
  umbral configurado), `VIGENTE` y `SIN_FECHA_CONFIGURADA`. Sin umbral no se
  inventa un periodo.
- Los días restantes se miden contra el día calendario en `America/Lima`.
- `EQUIPO` usa la proyección de vencimientos ya calculada; las categorías de
  inspección y servicio solo usan la fecha indicada.
- Las bajas se excluyen por defecto; `includeRetired=true` las incluye. Una
  categoría deshabilitada desaparece de alertas, resumen y dashboard.
- `RETORNO_MANTENIMIENTO` se calcula desde `expectedReturnDate` de las órdenes
  `ABIERTA` o `EN_PROVEEDOR`; las órdenes sin fecha prevista o cerradas no
  generan fila.
- El dashboard excluye bajas de los conteos operativos y cuenta los retornos
  previstos vencidos de órdenes abiertas.
- Se exporta CSV (UTF-8 con BOM, coma, CRLF, comillas y protección contra
  inyección de fórmulas), PDF (A4 horizontal, cabecera, filtros, fecha y
  numeración) o Excel (hoja con cabecera fija, autofiltro y fechas y números
  tipados). CSV y Excel admiten hasta 100 000 filas y el PDF hasta 5 000; no
  existen archivos persistentes.
- El reporte de mantenimiento muestra el costo por servicio, sin totales
  financieros (D-29).

### Operación sin conexión (PWA)

El frontend incluye service worker y manifiesto instalable. `ng serve` no registra
el service worker; para probar la PWA hay que compilar y servir el resultado de
producción con HTTPS o `localhost`.

```bash
cd frontend
npm run build
npx http-server dist/frontend/browser -p 8080
```

La pantalla **Sincronización** (`/app/sincronizacion`) permite elegir un
dispositivo asignado, consultar su ventana de 7 días, descargar el alcance y
consultar la copia local. El alcance se guarda cifrado con AES-GCM en IndexedDB,
con una clave no extraíble por usuario; el service worker solo cachea el shell y
los recursos estáticos, nunca respuestas de la API. Al vencer la ventana, la copia
local deja de mostrarse y se debe sincronizar de nuevo con conexión.

La captura de borradores es explícita: el asistente de movimientos, el registro de
inspecciones y las pantallas de envío y retorno de mantenimiento ofrecen
**Guardar borrador sin conexión**. Un envío en línea fallido nunca se convierte
por sí solo en borrador. El guardado exige una copia local vigente, un dispositivo
activo y el permiso correspondiente; el contenido se cifra con la misma clave y
solo la metadata operativa (tipo, estado, dispositivo y fechas) queda legible.

Los borradores pendientes se listan en **Sincronización**, donde se pueden enviar
todos o reintentar uno por uno. Un conflicto conserva el borrador con su código y
mensaje para que el operador lo revise o lo descarte; un borrador confirmado o
duplicado se elimina de la cola. Cerrar sesión advierte si hay borradores
pendientes y, al confirmar, borra el alcance, los borradores y la clave local del
usuario sin importar si falla la llamada al servidor.

## Despliegue en producción

La guía completa (topología híbrida, variables, systemd, nginx, logs, monitoreo,
actualización, reversión e incidentes) está en `docs/operacion.md`; el respaldo y
la restauración, en `docs/respaldo-y-restauracion.md`.

1. Copie `.env.production.example` fuera del repositorio (por ejemplo
   `/etc/site/api.env`, permisos `0600`) y complete los valores reales. No lo
   suba a Git.
2. Compile backend y frontend:

   ```bash
   cd backend && npm ci && npx prisma generate && npm run build
   cd ../frontend && npm ci && npm run build
   ```

3. Aplique las migraciones con un usuario con privilegios DDL y publique el
   contenido de `frontend/dist/frontend/browser` detrás de TLS.
4. Arranque la API con `npm run start:prod` (`node dist/src/main`) y verifique
   `/api/v1/health`, un inicio de sesión y una consulta real.
5. Programe el respaldo diario y bloquee `/api/docs` en el proxy si producción no
   lo necesita.

## Verificación

Desde la raíz:

```bash
# Windows (PowerShell)
./scripts/verify.ps1

# Linux/macOS/Git Bash
./scripts/verify.sh
```

Cada comando se ejecuta de verdad; no se reporta una prueba como exitosa sin su
salida. La evidencia de las fases 0, 11 y 12 está en `docs/evidencias/`.

## Rendimiento

Las pruebas de volumen (T-PER-01..06, D-22) usan una base **desechable**
`site_perf` y datos sintéticos deterministas. Nunca se ejecutan contra `site`.

```powershell
# Recrea site_perf, siembra 10 000 activos y 100 000 movimientos, mide y revisa EXPLAIN
./scripts/perf.ps1

# Repetir la medición sin recrear la base ni recompilar
./scripts/perf.ps1 -ReuseDatabase -SkipBuild
```

Resultados, entorno, planes `EXPLAIN` y limitaciones en `docs/rendimiento.md`.

## Estructura

```text
backend/          NestJS: API REST, autenticación, catálogos, extintores, importación, movimientos, mantenimiento e inspecciones
frontend/         Angular: login, shell, permisos y pruebas E2E
docs/             Visión, requerimientos, reglas, modelo, API y evidencias
scripts/          Verificación, reset de base de datos y rendimiento
.github/          CI con lint, typecheck, pruebas, build y E2E
```

## Documentación

- `docs/00-vision-y-alcance.md` — alcance y objetivos.
- `docs/decisiones-pendientes.md` — registro de decisiones aprobadas y abiertas.
- `docs/reglas-de-negocio.md` — reglas del negocio.
- `docs/modelo-entidad-relacion.md` — modelo de datos propuesto.
- `docs/diseno-api.md` — contratos de la API.
- `docs/api/openapi.yaml` — contrato OpenAPI generado (72 rutas, 88 operaciones, 29 esquemas);
  regenerar con `npm run openapi:export` en `backend/`.
- `docs/plan-implementacion.md` — fases de implementación.
- `docs/plan-de-pruebas.md` — estrategia y casos de prueba.
- `docs/offline.md` — operación sin conexión, cifrado local y borradores.
- `docs/operacion.md` — despliegue, operación, monitoreo, incidentes y
  actualización/reversión.
- `docs/manual-usuario.md` — guía de uso por roles.
- `docs/respaldo-y-restauracion.md` — respaldo cifrado, restauración, RPO/RTO y
  simulacro.
- `docs/seguridad.md` — controles, configuración de producción, matriz T-SEC y
  revisión de dependencias.
- `docs/rendimiento.md` — volumen sintético, T-PER-01..06, planes `EXPLAIN` y
  limitaciones de la medición.

## Seguridad y alcance

- El QR solo identifica el activo; escanearlo no concede acceso.
- Las acciones sensibles requieren autenticación y permisos basados en roles.
- No se almacenan secretos en el repositorio ni en el frontend.
- La aplicación ayuda a controlar registros y avisos; no sustituye inspecciones,
  certificados ni criterios del personal competente.
