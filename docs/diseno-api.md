# Diseño de API REST y estructura de módulos — SITE

> **Estado:** implementado (fases 2–12). Base: `/api/v1`. Formato: JSON UTF-8. Autenticación: Bearer JWT + refresh token rotativo en cookie `HttpOnly`.
>
> **Contrato:** este documento define la intención. La fuente ejecutable es el contrato OpenAPI 3.0 que genera `@nestjs/swagger`, versionado en `docs/api/openapi.yaml` y regenerable con `npm run openapi:export` (backend). La API publica el mismo documento en tiempo de ejecución en `/api/docs-json`.

---

## 1. Convenciones

| Tema | Decisión |
|---|---|
| Base URL | `/api/v1` |
| Fechas/hora | ISO 8601 con offset en entrada; el backend convierte a UTC. Salida en UTC con `Z` y campos auxiliares de zona si se requieren. |
| Fechas calendario | `YYYY-MM-DD`; sin conversión de zona. |
| IDs | UUID en string. |
| Nombres JSON | `camelCase`. |
| Nombres DB | `snake_case` (mapeados con Prisma). |
| Paginación | `page` (1..N), `pageSize` (1..100, default 20). |
| Orden | `sort` con whitelist por endpoint, ej. `-movedAt`, `assetCode`. |
| Filtros | Query params explícitos; no se aceptan filtros SQL libres. |
| Idempotencia | Header `Idempotency-Key` (UUID) en POST críticos. |
| Desconocidos | Rechazo de campos no declarados (`forbidNonWhitelisted`). |
| Errores | `{ "error": { "code", "message", "details?", "requestId" } }`. |
| Autorización | Permiso verificado en backend en cada endpoint. |
| CORS | Lista blanca por variable de entorno; no `*` en producción. |
| Tamaño de cuerpo | 1 MB por defecto; las subidas de adjuntos admiten hasta 5 MB (fases 3 y 4) con límites propios. |

### 1.1 Códigos HTTP

| Código | Uso |
|---:|---|
| 200 | Consulta o actualización exitosa. |
| 201 | Recurso creado. |
| 204 | Operación sin cuerpo (logout, desactivación). |
| 400 | JSON malformado o query inválida. |
| 401 | No autenticado/token inválido. |
| 403 | Autenticado sin permiso. |
| 404 | Recurso inexistente. |
| 409 | Conflicto de estado, concurrencia, idempotencia u origen. |
| 422 | Validación de negocio/DTO. |
| 429 | Rate limit. |
| 500 | Error interno no controlado. |
| 503 | Dependencia no disponible (base de datos). |

### 1.2 Formato de listas

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

### 1.3 Formato de error

```json
{
  "error": {
    "code": "ORIGIN_MISMATCH",
    "message": "El origen indicado no coincide con la ubicación actual del extintor.",
    "details": [
      { "field": "originLocationId", "expected": "loc-123", "received": "loc-456" }
    ],
    "requestId": "0f5c2c8e-6d8f-4d4e-9e6b-2a1f6f7c9a10"
  }
}
```

No se devuelven stack traces, SQL, nombres de tablas ni datos de otros activos. Los errores de validación de DTO responden `422` con `code = VALIDATION_ERROR` y `details` con la lista de campos.

---

## 2. Autenticación y sesión

### 2.1 Flujo

1. `POST /auth/login` con correo/contraseña.
2. El servidor verifica Argon2id/bcrypt, emite access token (15 min) y refresh token (7 días) en cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
3. El frontend guarda el access token **en memoria** (no en `localStorage`).
4. `POST /auth/refresh` rota el refresh token y emite un nuevo access token.
5. `POST /auth/logout` revoca el refresh actual.
6. Un refresh revocado o reutilizado invalida la familia de tokens y devuelve 401.

> **Proveedor de identidad (D-06 opción C):** el login valida la identidad a través de un `AuthProvider`. El MVP incluye solo el proveedor `LOCAL`; el contrato de sesión (tokens, permisos, auditoría) no depende de él. Si se adopta OIDC, se añaden rutas de redirección y callback, y el resto de la API no cambia.

> **Implementación (fase 2):** el refresh token es opaco y se guarda solo su hash SHA-256; el access token incluye `sub` y `sid` (familia de refresh) y los permisos se recargan de la base en cada solicitud. Así, desactivar un usuario o revocar una sesión surte efecto de inmediato, sin esperar a que expire el access token. La cookie usa `Path=/api/v1/auth` y `SameSite=Strict`; `refresh` y `logout` validan `Origin` contra `CORS_ORIGINS` cuando el navegador lo envía.

### 2.2 Endpoints de autenticación

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/auth/login` | Público (rate limit) | Inicia sesión. |
| POST | `/auth/refresh` | Refresh cookie | Renueva access token y rota refresh. |
| POST | `/auth/logout` | Autenticado | Revoca refresh y limpia cookie. |
| GET | `/auth/me` | Autenticado | Perfil, roles y permisos efectivos. |
| POST | `/auth/change-password` | Autenticado | Cambia contraseña propia. |
| POST | `/users/:id/reset-password` | `users.manage` | Reset administrativo; obliga cambio. |

> **Política de contraseñas (D-06b):** 12–128 caracteres; sin reglas de composición ni caducidad forzada; se rechazan contraseñas comunes de una lista local; el reset es solo administrativo y obliga cambio; sin autoservicio por correo ni MFA en el MVP.

### 2.3 Ejemplo de login

```json
POST /api/v1/auth/login
{
  "email": "almacen@example.test",
  "password": "una-contraseña-de-prueba"
}
```

```json
200 OK
Set-Cookie: refresh_token=...; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth
{
  "accessToken": "eyJ...",
  "expiresIn": 900,
  "user": {
    "id": "8a4b...",
    "email": "almacen@example.test",
    "fullName": "Usuario de Almacén",
    "roles": ["ALMACEN"],
    "permissions": ["extinguishers.read", "movements.create", "..."]
  }
}
```

---

## 3. Permisos

### 3.1 Códigos de permiso

| Permiso | Agrupación |
|---|---|
| `dashboard.read` | Dashboard |
| `users.read`, `users.manage` | Usuarios |
| `roles.manage` | Roles |
| `locations.read`, `locations.manage` | Ubicaciones |
| `catalogs.read`, `catalogs.manage` | Tipos, proveedores |
| `extinguishers.read`, `extinguishers.create`, `extinguishers.update` | Ficha |
| `extinguishers.condition` | Cambio de condición técnica |
| `extinguishers.retire` | Baja |
| `movements.read`, `movements.create`, `movements.adjust` | Movimientos |
| `maintenance.read`, `maintenance.manage` | Órdenes y servicios |
| `inspections.read`, `inspections.create` | Inspecciones |
| `alerts.read`, `alerts.settings` | Alertas y umbrales |
| `reports.read`, `reports.export` | Reportes |
| `audit.read` | Auditoría |
| `devices.manage` | Registro y baja de dispositivos offline (D-14) |

### 3.2 Matriz de roles propuesta

| Permiso | `ADMIN` | `ALMACEN` | `SEGURIDAD` | `CONSULTA` |
|---|:---:|:---:|:---:|:---:|
| `dashboard.read` | ✓ | ✓ | ✓ | ✓ |
| `users.read/manage`, `roles.manage` | ✓ | | | |
| `locations.read` | ✓ | ✓ | ✓ | ✓ |
| `locations.manage` | ✓ | | | |
| `catalogs.read` | ✓ | ✓ | ✓ | ✓ |
| `catalogs.manage` | ✓ | | | |
| `extinguishers.read` | ✓ | ✓ | ✓ | ✓ |
| `extinguishers.create` | ✓ | ✓ | | |
| `extinguishers.update` | ✓ | ✓ | ✓* | |
| `extinguishers.condition` | ✓ | | ✓ | |
| `extinguishers.retire` | ✓ | | ✓ | |
| `movements.read` | ✓ | ✓ | ✓ | ✓ |
| `movements.create` | ✓ | ✓ | ✓** | |
| `movements.adjust` | ✓ | | | |
| `maintenance.read` | ✓ | ✓ | ✓ | ✓ |
| `maintenance.manage` | ✓ | ✓ | ✓ | |
| `inspections.read` | ✓ | ✓ | ✓ | ✓ |
| `inspections.create` | ✓ | | ✓ | |
| `alerts.read` | ✓ | ✓ | ✓ | ✓ |
| `alerts.settings` | ✓ | | | |
| `reports.read` | ✓ | ✓ | ✓ | ✓ |
| `reports.export` | ✓ | | ✓ | |
| `audit.read` | ✓ | | | ✓ |
| `devices.manage` | ✓ | | | |

\* `SEGURIDAD` actualiza campos técnicos, no ubicación/estado.
\** `SEGURIDAD` crea movimientos vinculados a mantenimiento; la matriz definitiva debe confirmarse (D-07).

Los roles son una agrupación de permisos; el backend verifica permisos, no nombres de rol. La matriz es una semilla editable por `ADMIN`.

---

## 4. Catálogo de endpoints

### 4.1 Usuarios y roles

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/users` | `users.read` | Lista paginada; filtros por activo/rol. |
| POST | `/users` | `users.manage` | Crea usuario; contraseña temporal. |
| GET | `/users/:id` | `users.read` | Detalle. |
| PATCH | `/users/:id` | `users.manage` | Nombre, estado, roles; no borra. |
| POST | `/users/:id/deactivate` | `users.manage` | Desactiva y revoca sesiones. |
| POST | `/users/:id/reset-password` | `users.manage` | Reset temporal. |
| GET | `/roles` | `users.read` | Lista de roles. |
| GET | `/permissions` | `users.read` | Catálogo de permisos. |
| PUT | `/roles/:id/permissions` | `roles.manage` | Reemplaza permisos del rol. |

### 4.2 Ubicaciones y catálogos

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/locations` | `locations.read` | Lista o árbol; `tree=true`, `active`. |
| POST | `/locations` | `locations.manage` | Crea ubicación; `parentId` obligatorio salvo para `SEDE`; el código lo genera el servidor. |
| GET | `/locations/:id` | `locations.read` | Detalle con padre e hijos. |
| PATCH | `/locations/:id` | `locations.manage` | Nombre, dirección y, si no hay activos ni historial, el padre. Tipo y código son inmutables. |
| POST | `/locations/:id/deactivate` | `locations.manage` | Desactiva si no hay activos ni dependencias incompatibles. |
| GET | `/locations/:id/extinguishers` | `extinguishers.read` | Inventario de la ubicación; en una sede incluye sus almacenes, taller y áreas. |
| GET | `/extinguisher-types` | `catalogs.read` | Tipos activos/inactivos. |
| POST | `/extinguisher-types` | `catalogs.manage` | Crea tipo. |
| PATCH | `/extinguisher-types/:id` | `catalogs.manage` | Edita/desactiva; cambiar `usefulLifeYears` recalcula `EQUIPO` y audita (D-12). |
| GET | `/external-parties` | `catalogs.read` | Proveedores/talleres. |
| POST | `/external-parties` | `catalogs.manage` | Crea contraparte. |
| PATCH | `/external-parties/:id` | `catalogs.manage` | Edita/desactiva. |

> **Implementación (fase 3):** el listado paginado devuelve `{ data, meta }`; `GET /locations?tree=true` devuelve `{ data: SedeNode[] }` con `children` anidados y sin paginación. Los filtros (`active`, `type`, `parentId`, `search`) se aplican en el servidor. `POST /locations/:id/deactivate` responde `409 CONFLICT` si la ubicación tiene extintores actuales, hijos activos u órdenes de mantenimiento abiertas en un taller; si ya está inactiva responde `204` sin efectos. No existen endpoints `DELETE`: tipos y contrapartes se desactivan con `PATCH ... { "active": false }`. Los identificadores inexistentes responden `404`. El código de ubicación (`UBI-000001`) se genera dentro de la transacción con bloqueo del contador y no se acepta del cliente. `PATCH /locations/:id` solo cambia el padre si la ubicación no tiene activos ni historial de movimientos u órdenes. `GET /extinguisher-types/:id` no se expone en el MVP; el detalle llega en el listado filtrado. T-UBI-05, T-UBI-07 y T-UBI-13 se difieren a la fase 4 porque requieren movimientos o asignación de extintores.

### 4.3 Extintores, QR y etiquetas

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/extinguishers` | `extinguishers.read` | Lista paginada con filtros. |
| POST | `/extinguishers` | `extinguishers.create` | Alta + `INGRESO` + fechas objetivo. Requiere `Idempotency-Key`. |
| GET | `/extinguishers/:id` | `extinguishers.read` | Ficha completa con resumen de alertas y orden activa. |
| GET | `/extinguishers/by-code/:assetCode` | `extinguishers.read` | Resolución de QR/manual; rate limit. |
| PATCH | `/extinguishers/:id` | `extinguishers.update` | Campos descriptivos/técnicos; rechaza ubicación, estado y condición técnica; requiere `rowVersion`. |
| POST | `/extinguishers/:id/condition` | `extinguishers.condition` | Cambio de condición técnica con motivo; solo `SEGURIDAD` y `ADMIN` (D-27); `condition` es un enum fijo, no texto libre (D-26); si el activo está `ASIGNADO`, pasar a `NO_OPERATIVO` devuelve 422 `CONDITION_NOT_ASSIGNABLE` (D-26b). |
| GET | `/extinguishers/:id/movements` | `movements.read` | Historial paginado. |
| GET | `/extinguishers/:id/timeline` | `movements.read` | Movimientos + inspecciones + servicios (segunda fase si se complica). |
| GET | `/extinguishers/:id/qr` | `extinguishers.read` | PNG/SVG del QR; query `format`, `size`. |
| GET | `/extinguishers/:id/label` | `extinguishers.read` | HTML/PDF de etiqueta; PDF en segunda fase. |
| POST | `/extinguishers/imports/dry-run` | `extinguishers.create` | Previsualiza una carga inicial (CSV/JSON) sin escribir datos. Devuelve comprobante y reporte por fila. |
| POST | `/extinguishers/imports` | `extinguishers.create` | Confirma la carga con el comprobante del dry-run; importa cada fila válida en su propia transacción. |
| POST | `/extinguishers/:id/retire` | `extinguishers.retire` | Baja; crea movimiento `BAJA` directamente, sin segunda aprobación; exige `authorizedBy`, motivo y `documentRef` (D-08b). Requiere `Idempotency-Key`. |
| POST | `/extinguishers/:id/adjustments` | `movements.adjust` | Ajuste excepcional directo, sin segunda aprobación; exige `authorizedBy`, motivo y `documentRef` (D-08b). Requiere `Idempotency-Key`. |

#### Filtros de `GET /extinguishers`

`q` (código/serie/marca/modelo), `assetCode`, `serialNumber`, `typeId`, `locationId`, `includeDescendants=true|false`, `logisticsStatus`, `technicalCondition`, `alertEventType`, `alertStatus`, `includeRetired=false`, `page`, `pageSize`, `sort`.

#### Ejemplo de alta

```json
POST /api/v1/extinguishers
Idempotency-Key: 4e8d0c2a-9f2b-4c1a-8f3e-1b2c3d4e5f60
{
  "serialNumber": "SN-2025-001",
  "typeId": "6c1f...",
  "brand": "ACME",
  "model": "PQS-6",
  "capacityValue": 6,
  "capacityUnit": "KG",
  "manufactureDate": "2025-01-15",
  "acquiredAt": "2025-02-01",
  "commissionedAt": "2025-02-10",
  "manufacturerExpiryDate": "2035-01-15",
  "initialLocationId": "2d9a...",
  "entrySource": "COMPRA_CENTRAL",
  "initialReason": "Compra central para el almacén",
  "receivedBy": "Carlos Ruiz",
  "documentRef": "FACTURA-2025-001",
  "technicalCondition": "OPERATIVO",
  "notes": "Equipo nuevo."
}
```

```json
201 Created
{
  "id": "a1b2...",
  "assetCode": "EXT-000125",
  "qrPayload": "EXT-000125",
  "extinguisher": {
    "id": "a1b2...",
    "assetCode": "EXT-000125",
    "logisticsStatus": "EN_ALMACEN",
    "technicalCondition": "OPERATIVO",
    "placementType": "INTERNAL",
    "currentLocation": { "id": "2d9a...", "code": "UBI-000002", "name": "Almacén central" },
    "currentSince": "2026-11-10T20:30:00.000Z"
  },
  "movement": {
    "id": "m1...",
    "type": "INGRESO",
    "assetSequence": 1,
    "movedAt": "2026-11-10T20:30:00.000Z"
  }
}
```

> `assetCode` no se acepta como entrada: lo genera el servidor. Tampoco se importan códigos en el MVP (D-04 aprobada); la carga inicial de equipos existentes (D-24) genera código nuevo para cada uno.

> **Implementación (fase 4A):** están disponibles `GET /extinguishers` (paginado y filtrado), `POST /extinguishers`, `GET /extinguishers/:id`, `GET /extinguishers/by-code/:assetCode`, `PATCH /extinguishers/:id`, `POST /extinguishers/:id/condition`, `GET /extinguishers/:id/qr` y `GET /extinguishers/:id/label`. Movimientos, historial, línea de tiempo, baja y ajustes quedan para la fase 5. El alta exige `Idempotency-Key`; un reintento idéntico responde `200` con `Idempotent-Replay: true`, y una clave reutilizada con otro payload responde `409 IDEMPOTENCY_CONFLICT`. La ubicación inicial debe ser un `ALMACEN` o `AREA` activo; `SEDE`, `TALLER` o una ubicación inactiva responden `422 DESTINATION_INVALID`. La condición inicial es obligatoria y `AREA` + `NO_OPERATIVO` responde `422 CONDITION_NOT_ASSIGNABLE`. El servidor fija `movedAt` del `INGRESO` con la hora UTC de confirmación. `PATCH` rechaza con `422` cualquier intento de enviar `assetCode`, `currentLocationId`, `logisticsStatus`, `technicalCondition` o `placementType`, y exige `rowVersion`. Los filtros `alertEventType` y `alertStatus` quedan diferidos hasta la fase de alertas. El QR contiene solo el `asset_code`; la etiqueta HTML incluye el código textual y el QR, sin datos personales ni ubicación.

#### Carga inicial (D-24)

La carga inicial es una conciliación, no una importación limpia: el archivo es un punto de partida y la verificación física se hace en campo. El flujo obliga a previsualizar antes de escribir.

1. `POST /api/v1/extinguishers/imports/dry-run` valida el archivo y devuelve un comprobante (`dryRunToken`) y un reporte por fila. No crea extintores, movimientos ni consume códigos.
2. `POST /api/v1/extinguishers/imports` exige el comprobante y exactamente el mismo archivo y campos comunes. Importa solo las filas válidas.

Ambas rutas son `multipart/form-data` y requieren `extinguishers.create`:

| Campo | Obligatorio | Descripción |
|---|---|---|
| `file` | Sí | Archivo CSV o JSON, máximo 5 MB y 10 000 filas. |
| `format` | Sí | `CSV` o `JSON`. |
| `receivedBy` | Sí | Receptor de la carga; se copia al `INGRESO` de cada fila. |
| `documentRef` | Sí | Referencia documental de la carga (acta, inventario, correo). |
| `reason` | Sí | Motivo común de los `INGRESO`; mínimo 5 caracteres. |
| `dryRunToken` | Solo al confirmar | Comprobante firmado del dry-run; vence a las 24 horas y está ligado al usuario, al archivo y a los campos comunes. |

Columnas admitidas (los nombres son exactos; los códigos y enums se comparan sin distinguir mayúsculas):

| Columna | Obligatoria | Regla |
|---|---|---|
| `serialNumber` | No | Máximo 100. Si falta, la fila se marca con advertencia `SERIAL_MISSING`. |
| `typeCode` | Sí | Código de un tipo de extintor activo. |
| `brand`, `model` | No | Máximo 100 cada uno. |
| `capacityValue` | Sí | Número positivo con hasta dos decimales. |
| `capacityUnit` | Sí | `KG`, `L` o `LB`. |
| `manufactureDate`, `acquiredAt`, `commissionedAt`, `manufacturerExpiryDate` | No | `YYYY-MM-DD`; se aplican las mismas reglas del alta (fabricación no futura y orden cronológico). |
| `sedeCode` | Sí | Código de una `SEDE` activa. |
| `locationCode` | Sí | `ALMACEN` o `AREA` activo, hijo de `sedeCode`. `SEDE` y `TALLER` no son destinos de carga inicial. |
| `technicalCondition` | Sí | Enum fijo (D-26). `AREA` + `NO_OPERATIVO` se rechaza con `CONDITION_NOT_ASSIGNABLE` (D-26b). |
| `notes` | No | Máximo 2000. |

CSV acepta delimitador `,` o `;`, comillas dobles, comillas escapadas (`""`) y saltos de línea entre comillas. Debe ser UTF-8. JSON acepta un arreglo de objetos o `{ "rows": [...] }`. Una cabecera o una propiedad desconocida se reporta como error; una cabecera CSV desconocida rechaza el archivo completo con `422 IMPORT_FILE_INVALID`.

Ejemplo CSV:

```csv
serialNumber,typeCode,brand,model,capacityValue,capacityUnit,manufactureDate,acquiredAt,commissionedAt,manufacturerExpiryDate,sedeCode,locationCode,technicalCondition,notes
SN-2020-001,PQS-6KG,ACME,PQS-6,6,KG,2020-01-01,2020-02-01,2020-02-10,2035-01-01,UBI-000001,UBI-000002,OPERATIVO,Carga inicial
```

El reporte del dry-run incluye `summary` (totales, válidos, inválidos, filas con advertencias, conteos por sede y ubicación) y `rows` con `status`, `errors`, `warnings`, datos normalizados y las entidades resueltas. La confirmación devuelve el mismo desglose con estados `IMPORTED`, `REPLAYED`, `SKIPPED` o `FAILED`.

Reglas de la confirmación:

- Cada fila válida usa la misma transacción del alta: extintor + `INGRESO` secuencia 1 + fecha `EQUIPO` + auditoría + registro de idempotencia.
- `entrySource` siempre es `CARGA_INICIAL`; `receivedBy`, `documentRef` y `reason` provienen de los campos comunes.
- El código se genera en el servidor (D-04); nunca se importa.
- Una fila inválida se omite sin efectos parciales. Un fallo de escritura revierte solo esa fila y se reporta como `FAILED`.
- La clave de idempotencia de cada fila es `imp:<dryRunId>:<fila>`. Repetir la confirmación con el mismo comprobante devuelve `REPLAYED` y no duplica activos.
- El número de serie no es único (D-16). Los duplicados dentro del archivo y los seriales ya registrados generan advertencias, no bloqueos.
- La operación completa se audita como `EXTINGUISHERS_IMPORTED` con el `dryRunId` y los conteos.

Un comprobante ausente, vencido, alterado, de otro usuario o asociado a otro archivo responde `409 IMPORT_DRY_RUN_INVALID`. La carga es síncrona; para volúmenes grandes conviene dividir el archivo en lotes operativos.

### 4.4 Movimientos

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/movements` | `movements.read` | Lista global con filtros. |
| GET | `/movements/:id` | `movements.read` | Detalle inmutable. |
| POST | `/movement-batches` | `movements.create` | Crea un lote documental de 1–100 activos (`SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`). Requiere `Idempotency-Key`. |
| GET | `/movement-batches` | `movements.read` | Lista de lotes con filtros y paginación del servidor. |
| GET | `/movement-batches/:id` | `movements.read` | Cabecera y movimientos enlazados. |
| POST | `/extinguishers/:id/movements` | `movements.create` | `SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`. Requiere `Idempotency-Key`. |
| POST | `/extinguishers/:id/maintenance/send` | `maintenance.manage` | Crea orden + `ENVIO_MANTENIMIENTO`. Requiere `Idempotency-Key`. |
| POST | `/maintenance-orders/:id/services` | `maintenance.manage` | Registra servicio dentro de una orden. Requiere `Idempotency-Key`. |
| POST | `/extinguishers/:id/services` | `maintenance.manage` | Servicio interno sin orden (no cambia colocación ni estado). Requiere `Idempotency-Key`. |
| POST | `/maintenance-orders/:id/return` | `maintenance.manage` | `RETORNO_MANTENIMIENTO` + cierre de orden. Requiere `Idempotency-Key`. |
| POST | `/maintenance-services/:id/corrections` | `maintenance.manage` | Corrige un servicio con una fila nueva (`corrects_id`); conserva orden, proveedor y ejecutor. Requiere `Idempotency-Key`. |
| GET | `/maintenance-orders` | `maintenance.read` | Órdenes; filtros por estado/proveedor/retorno previsto. |
| GET | `/maintenance-orders/:id` | `maintenance.read` | Orden, servicios y movimientos. |

`POST /extinguishers/:id/movements` **no acepta** `INGRESO` (solo alta), `ENVIO_MANTENIMIENTO`, `RETORNO_MANTENIMIENTO`, `BAJA` ni `AJUSTE`; cada uno tiene su flujo dedicado para validar reglas específicas.

> **Lote documental (fase 7, D-34):** `POST /movement-batches` recibe tipo, fecha, destino, motivo, `documentRef` obligatorio y los ítems con `extinguisherId`, `originLocationId` y `rowVersion`. Genera una cabecera `LOTE-000001` inmutable y enlaza los movimientos confirmados con `batchId`. El origen y la versión se validan activo por activo; un rechazo de negocio no revierte los confirmados. Si ningún activo se confirma, responde `422` con los errores por ítem y no crea cabecera. La cabecera y los movimientos válidos se confirman en una transacción `Serializable`; un error técnico revierte el lote completo. Un reintento idéntico devuelve la misma cabecera y los movimientos enlazados. El alcance se limita a `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`.

> **Implementación (fase 5):** están disponibles `POST /extinguishers/:id/movements` (`SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`), `POST /extinguishers/:id/retire`, `POST /extinguishers/:id/adjustments`, `GET /extinguishers/:id/movements`, `GET /movements` y `GET /movements/:id`. Los tres POST exigen `Idempotency-Key`; un reintento idéntico responde `200` con `Idempotent-Replay: true` y una clave reutilizada con otro payload responde `409 IDEMPOTENCY_CONFLICT`. El movimiento y la proyección del extintor se confirman en una transacción `Serializable` con bloqueo `SELECT ... FOR UPDATE` y secuencia `asset_sequence` calculada bajo el bloqueo; un `rowVersion` desactualizado responde `409 CONCURRENCY_CONFLICT`. El origen debe coincidir exactamente con la colocación actual (`409 ORIGIN_MISMATCH`); las combinaciones no permitidas responden `409 INVALID_TRANSITION` y los destinos inválidos o iguales al origen `422 DESTINATION_INVALID`. `movedAt` exige zona horaria, se guarda en UTC y no puede superar los 5 minutos de tolerancia ni ser anterior al alta o al último movimiento (`422 DATE_IN_FUTURE` / `422 DATE_BEFORE_EVENT`). `authorizedBy` y `documentRef` son opcionales en `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`; `BAJA` y `AJUSTE` los exigen junto con el motivo. `BAJA` bloquea con `409 MAINTENANCE_ORDER_ACTIVE` si existe una orden `ABIERTA` o `EN_PROVEEDOR`. `AJUSTE` es exclusivo de `ADMIN`, exige `correctsMovementId` cuando reactiva una baja y deriva el estado de la colocación destino; no modifica la condición técnica. `TALLER` queda reservado para el flujo de mantenimiento de la fase 6.

#### Ejemplo de salida

```json
POST /api/v1/extinguishers/a1b2.../movements
Idempotency-Key: 0b0d... 
{
  "type": "SALIDA",
  "originLocationId": "2d9a...",
  "destinationLocationId": "7e4c...",
  "movedAt": "2026-11-10T15:30:00-05:00",
  "requestedBy": "Juan Pérez",
  "authorizedBy": "María López",
  "deliveredBy": "Juan Pérez",
  "receivedBy": "Carlos Ruiz",
  "reason": "Instalación en sede Lima",
  "documentRef": "ACTA-2026-001",
  "notes": "Entrega en recepción.",
  "rowVersion": 3
}
```

```json
201 Created
{
  "movement": {
    "id": "mv...",
    "type": "SALIDA",
    "assetSequence": 4,
    "origin": { "kind": "LOCATION", "id": "2d9a...", "label": "Almacén central" },
    "destination": { "kind": "LOCATION", "id": "7e4c...", "label": "Sede Lima - Área de producción" },
    "movedAt": "2026-11-10T20:30:00.000Z",
    "createdAt": "2026-11-10T20:31:02.000Z"
  },
  "extinguisher": {
    "id": "a1b2...",
    "logisticsStatus": "ASIGNADO",
    "currentLocationId": "7e4c...",
    "currentSince": "2026-11-10T20:30:00.000Z",
    "rowVersion": 4
  }
}
```

#### Ejemplo de baja

```json
POST /api/v1/extinguishers/a1b2.../retire
Idempotency-Key: 5c2f...
{
  "movedAt": "2026-11-12T09:00:00-05:00",
  "authorizedBy": "María López",
  "reason": "Equipo fuera de servicio definitivo",
  "documentRef": "ACTA-BAJA-2026-001",
  "rowVersion": 5
}
```

Respuesta `201` con el movimiento `BAJA` (destino `NONE`) y el extintor en `DADO_DE_BAJA`, colocación `NONE` y `retiredAt` fijado. No se borra la ficha ni el historial.

#### Ejemplo de ajuste

```json
POST /api/v1/extinguishers/a1b2.../adjustments
Idempotency-Key: 9d1e...
{
  "placementType": "INTERNAL",
  "locationId": "2d9a...",
  "movedAt": "2026-11-12T09:30:00-05:00",
  "authorizedBy": "María López",
  "reason": "Corrección de ubicación registrada por error",
  "documentRef": "ACTA-AJUSTE-2026-001",
  "correctsMovementId": "mv-baja...",
  "rowVersion": 6
}
```

Para una colocación externa se envía `placementType: "EXTERNAL"` y `externalPartyId` en lugar de `locationId`. La reactivación de una baja exige `correctsMovementId` apuntando a su movimiento `BAJA`.

#### Ejemplo de envío a mantenimiento

```json
POST /api/v1/extinguishers/a1b2.../maintenance/send
Idempotency-Key: 6a7b...
{
  "providerId": "9f1c...",
  "expectedReturnDate": "2026-12-01",
  "movedAt": "2026-11-12T09:00:00-05:00",
  "authorizedBy": "María López",
  "deliveredBy": "Juan Pérez",
  "reason": "Mantenimiento anual y recarga",
  "documentRef": "GUIA-2026-0042",
  "notes": "Se entrega en taller.",
  "rowVersion": 4
}
```

Respuesta: `201` con `maintenanceOrder`, `movement` y `extinguisher` actualizado (`EN_MANTENIMIENTO`, colocación externa o interna en taller).

> Si el servicio es interno, el cuerpo usa `workshopLocationId` en lugar de `providerId`; el movimiento tiene origen y destino `LOCATION` y no exige `documentRef` (D-31, D-18).

#### Ejemplo de servicio y retorno

```json
POST /api/v1/maintenance-orders/mo1.../services
{
  "serviceType": "RECARGA",
  "performedAt": "2026-11-20T11:00:00-05:00",
  "providerId": "9f1c...",
  "result": "APROBADO",
  "certificateNo": "CERT-2026-778",
  "certificateDate": "2026-11-20",
  "nextDueDate": "2027-11-20",
  "notes": "Recarga según certificado.",
  "documentRef": "CERT-2026-778"
}
```

```json
POST /api/v1/maintenance-orders/mo1.../return
Idempotency-Key: 7b8c...
{
  "destinationLocationId": "2d9a...",
  "movedAt": "2026-11-21T10:00:00-05:00",
  "receivedBy": "Juan Pérez",
  "reason": "Retorno de mantenimiento",
  "documentRef": "ACTA-RET-2026-011",
  "notes": "Equipo recibido conforme.",
  "rowVersion": 5
}
```

> **Implementación (fase 6A):** están disponibles `POST /extinguishers/:id/maintenance/send`, `POST /maintenance-orders/:id/services`, `POST /extinguishers/:id/services` (servicio interno sin orden, añadido para cubrir T-MAN-13), `POST /maintenance-orders/:id/return`, `GET /maintenance-orders` y `GET /maintenance-orders/:id`. Todas las escrituras exigen `Idempotency-Key` y comparten el contrato de idempotencia de §6.1.
>
> - **Apertura:** la orden se crea directamente en `EN_PROVEEDOR` tanto para proveedor externo como para taller interno; `ABIERTA` queda reservada para un flujo posterior (supuesto de fase 6A). Se exige exactamente uno de `providerId` o `workshopLocationId`. El proveedor externo debe estar activo y ser `PROVEEDOR_MANTENIMIENTO` o `TALLER`; el taller interno debe ser una ubicación activa de tipo `TALLER`. El envío externo exige `documentRef`. Solo puede existir una orden activa por extintor (`409 MAINTENANCE_ORDER_ACTIVE`).
> - **Retorno:** exige al menos un servicio en la orden (`422 MAINTENANCE_SERVICE_REQUIRED`), que el extintor siga en el proveedor/taller de la orden (`409 ORIGIN_MISMATCH`) y un destino activo `ALMACEN` o `AREA` (`422 DESTINATION_INVALID`). El retorno desde proveedor externo exige `documentRef`. Cierra la orden en `CERRADA` con `closedAt` igual al `movedAt` del `RETORNO_MANTENIMIENTO`.
> - **Servicios:** en una orden externa `providerId` es obligatorio y debe coincidir con el de la orden; en una orden interna `performedByUserId` es obligatorio y `providerId` está prohibido. El servicio sin orden solo se admite si el extintor no tiene orden activa, exige `performedByUserId` y prohíbe `providerId`.
> - **Fechas:** `performedAt` es un instante ISO 8601 con zona horaria, se guarda en UTC y no puede superar los 5 minutos de tolerancia ni ser anterior al alta del extintor; dentro de una orden tampoco puede ser anterior a `openedAt`. `performedOn` se deriva en `America/Lima`. `nextDueDate` debe ser posterior a `performedOn` (`422 PRESCRIPTION_INVALID`).
> - **Proyección de vencimientos:** cada servicio reemplaza únicamente su categoría (`MANTENIMIENTO`, `RECARGA` o `PRUEBA_HIDROSTATICA`) y solo si su `performedAt` es posterior al evento que originó la fecha vigente; un servicio retroactivo no pisa una fecha más reciente. Sin `nextDueDate`, la categoría queda sin fecha. `REPARACION` actualiza la categoría `MANTENIMIENTO` (supuesto de fase 6A). El resultado del servicio (`APROBADO`/`RECHAZADO`/`CON_OBSERVACIONES`) es evidencia y no cambia la condición técnica ni la colocación (D-10, D-28).
> - **Costo y moneda:** ambos nulos o ambos informados; `cost ≥ 0` y `currency` ISO 4217 de tres letras. No se asume moneda por defecto. Los servicios y las inspecciones no incrementan `rowVersion`.
> - **Correcciones (fase 2D):** `POST /maintenance-services/:id/corrections` crea una fila nueva con `correctsId`; el original no se modifica ni se elimina. El DTO solo admite los campos de evidencia y `serviceType`; la orden, el proveedor y el ejecutor se copian del original, y `forbidNonWhitelisted` rechaza cualquier intento de enviarlos. Exige `reason` (5–500 caracteres) que se guarda solo en la auditoría (`MAINTENANCE_SERVICE_CORRECTED`). Un original ya corregido, o una corrección, responde `409 CORRECTION_ALREADY_EXISTS`; un servicio inexistente responde `404 MAINTENANCE_SERVICE_NOT_FOUND`. Tras corregir se recalcula la proyección desde el último hecho no corregido de las categorías afectadas (tipo anterior y nuevo), y se permite aunque la orden esté cerrada, siempre que el activo no esté dado de baja.
> - **Diferido:** cancelación de órdenes y `checklist` de servicios quedan para una fase posterior.

### 4.5 Inspecciones

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/inspections` | `inspections.read` | Lista global; filtros. |
| POST | `/extinguishers/:id/inspections` | `inspections.create` | Registra inspección y actualiza fecha objetivo; no cambia la condición técnica (D-28). Requiere `Idempotency-Key`. |
| GET | `/inspections/:id` | `inspections.read` | Detalle. |
| POST | `/inspections/:id/corrections` | `inspections.create` | Corrección como nuevo registro (fase 2). |

#### Ejemplo

```json
POST /api/v1/extinguishers/a1b2.../inspections
{
  "inspectedAt": "2026-11-10T10:00:00-05:00",
  "inspectorName": "Ana Torres",
  "inspectorUserId": null,
  "result": "APROBADO_CON_OBSERVACIONES",
  "checklist": {
    "presion": "OK",
    "precinto": "OK",
    "senalizacion": "OBSERVADA",
    "acceso": "OK"
  },
  "nextDueDate": "2027-05-10",
  "notes": "Se solicita reponer señalización.",
  "documentRef": "INS-2026-0456"
}
```

Respuesta `201` con inspección y fecha objetivo actualizada; no cambia la condición técnica.

> **Implementación (fase 6B):** están disponibles `POST /extinguishers/:id/inspections`, `GET /inspections` (filtros por extintor, código, resultado y rango de `inspectedOn`) y `GET /inspections/:id`. La escritura exige `Idempotency-Key` y comparte el contrato de §6.1; un reintento idéntico responde `200` con `Idempotent-Replay: true`.
>
> - **Fechas:** `inspectedAt` es un instante ISO 8601 con zona, se guarda en UTC y no puede superar los 5 minutos de tolerancia ni ser anterior al alta. `inspectedOn` se deriva en `America/Lima` y no lo envía el cliente. `nextDueDate` debe ser posterior a `inspectedOn` (`422 PRESCRIPTION_INVALID`).
> - **Proyección:** cada inspección reemplaza únicamente la categoría `INSPECCION` y solo si su `inspectedAt` es posterior al evento vigente; sin `nextDueDate`, la categoría queda sin fecha. La proyección y la auditoría (`INSPECTION_CREATED`) se confirman en la misma transacción `Serializable` que bloquea el extintor.
> - **Checklist:** objeto JSON libre de hasta 20 KB; no se impone un catálogo reglamentario. El resultado (`APROBADO`, `APROBADO_CON_OBSERVACIONES`, `RECHAZADO`) es evidencia y **no** cambia la condición técnica (D-28). La inspección no incrementa `rowVersion` ni modifica la colocación.
> - **Ficha:** `GET /extinguishers/:id` incluye `lastInspection` (última inspección) y `openMaintenanceOrder` (orden activa, si existe).
> - **Correcciones (fase 2D):** `POST /inspections/:id/corrections` crea una inspección nueva con `correctsId`; el original se conserva intacto. Reutiliza las validaciones de alta (`inspectedAt`, `inspectedOn`, `nextDueDate`, checklist e inspector) y exige `reason` (5–500 caracteres), que solo se guarda en la auditoría (`INSPECTION_CORRECTED`). El original debe existir, no estar ya corregido y el activo no debe estar dado de baja; una segunda corrección responde `409 CORRECTION_ALREADY_EXISTS` y una corrección de otra corrección también. Tras corregir se recalcula la categoría `INSPECCION` desde el último hecho no corregido, de modo que una corrección retroactiva no pisa una fecha más reciente. Las vistas `GET /inspections/:id` y `GET /inspections` exponen `correctsId` y `correctionId`.

### 4.5.1 Adjuntos (fases 3 y 4)

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/maintenance-services/:id/attachments` | `maintenance.read` | Lista los adjuntos del servicio, incluidos los anulados. |
| POST | `/maintenance-services/:id/attachments` | `maintenance.manage` | Sube un PDF/JPG/PNG (multipart, campo `file`). |
| POST | `/maintenance-services/:id/attachments/:attachmentId/void` | `maintenance.manage` | Anula con `reason` (5–500); conserva el archivo. |
| GET | `/maintenance-services/:id/attachments/:attachmentId/download` | `maintenance.read` | Descarga autenticada por streaming. |
| GET | `/inspections/:id/attachments` | `inspections.read` | Lista los adjuntos de la inspección. |
| POST | `/inspections/:id/attachments` | `inspections.create` | Sube un PDF/JPG/PNG. |
| POST | `/inspections/:id/attachments/:attachmentId/void` | `inspections.create` | Anula con motivo. |
| GET | `/inspections/:id/attachments/:attachmentId/download` | `inspections.read` | Descarga autenticada por streaming. |
| GET | `/movements/:id/attachments` | `movements.read` | Lista los adjuntos del movimiento, incluida la baja. |
| POST | `/movements/:id/attachments` | `movements.create` | Sube un PDF/JPG/PNG a cualquier movimiento. |
| POST | `/movements/:id/attachments/:attachmentId/void` | `movements.create` | Anula con motivo; conserva el archivo. |
| GET | `/movements/:id/attachments/:attachmentId/download` | `movements.read` | Descarga autenticada por streaming. |

- **Validación:** el tipo se decide por firma binaria, no por el nombre ni por el
  `Content-Type` declarado. Se admiten PDF, JPEG y PNG; máximo 5 MB por archivo y
  5 adjuntos activos por registro. Los errores usan códigos estables:
  `ATTACHMENT_TYPE_INVALID`, `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_FILE_INVALID`,
  `ATTACHMENT_LIMIT_REACHED`, `ATTACHMENT_DUPLICATE`, `ATTACHMENT_ALREADY_VOIDED`
  y `ATTACHMENT_NOT_FOUND`.
- **Duplicados:** el mismo checksum SHA-256 en un adjunto activo del mismo
  registro responde `409 ATTACHMENT_DUPLICATE`; tras anular el original se puede
  volver a subir.
- **Almacenamiento:** el archivo se guarda en `UPLOADS_DIR` con una clave opaca
  generada por el servidor (`<entity_type>/AAAA/MM/...`). La base conserva nombre
  saneado, MIME, tamaño, checksum, autor, fecha y datos de anulación. La respuesta
  nunca expone la ruta física.
- **Sin borrado físico:** anular cambia `status` a `VOIDED`, exige motivo y
  registra auditoría `ATTACHMENT_VOIDED`; la carga registra `ATTACHMENT_ADDED`.
- **Descarga:** exige sesión y permiso del módulo, responde con
  `Content-Disposition: attachment`, `Cache-Control: no-store` y el nombre
  original saneado. Un adjunto de inspección no se alcanza por la ruta de
  movimiento (`404`) y viceversa.
- **Entidad inexistente:** subir o listar contra un registro que no existe responde
  `404` con el código del módulo (`MAINTENANCE_SERVICE_NOT_FOUND`,
  `INSPECTION_NOT_FOUND` o `MOVEMENT_NOT_FOUND`).
- **Independencia:** cada registro (original, corrección o movimiento) tiene sus
  propios adjuntos; una corrección o un ajuste no copia archivos. El QR no
  contiene datos de archivos ni ubicación y no concede acceso (D-13).

### 4.6 Alertas y configuración

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/alerts` | `alerts.read` | Alertas calculadas; filtros por categoría/estado/ubicación. |
| GET | `/alerts/summary` | `alerts.read` | Conteos por categoría/estado. |
| GET | `/alert-settings` | `alerts.read` | Umbrales configurados; `daysBefore` puede ser `null` (sin umbral). |
| PUT | `/alert-settings/:eventType` | `alerts.settings` | Configura `daysBefore` y `enabled`; no se siembran valores por defecto (D-11). |
| GET | `/dashboard/summary` | `dashboard.read` | Totales, estados, condiciones, mantenimiento y alertas. |

> **Canal externo acotado (D-20 / D-33):** las alertas de la aplicación siguen siendo el canal principal. Desde la fase 5 se expone el resumen diario por correo, con un máximo de un envío por destinatario y día; no hay suscripciones, correo inmediato, WhatsApp ni SMS. El autoservicio de recuperación de contraseña por correo tampoco existe (D-06b).

#### Resumen diario por correo (fase 5)

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/notifications/email/settings` | `alerts.settings` | Configuración singleton; desactivada por defecto a las 07:00. |
| PUT | `/notifications/email/settings` | `alerts.settings` | Actualiza activación, hora, minutos y categorías; deja auditoría. |
| GET | `/notifications/email/outbox` | `alerts.settings` | Cola paginada; filtros por estado y día del resumen. |
| POST | `/notifications/email/test` | `alerts.settings` | Envía una prueba solo al usuario autenticado. |
| POST | `/notifications/email/run` | `alerts.settings` | Ejecuta el resumen si está activo; idempotente por día. |

La cola `email_outbox` conserva destinatario, día, número de alertas, estado,
intentos y error acotado; nunca el cuerpo del mensaje en la auditoría.

#### Ejemplo de alertas

```json
GET /api/v1/alerts?eventType=INSPECCION&status=POR_VENCER&page=1&pageSize=20
```

```json
200 OK
{
  "data": [
    {
      "extinguisherId": "a1b2...",
      "assetCode": "EXT-000125",
      "location": { "id": "7e4c...", "name": "Sede Lima - Área de producción" },
      "eventType": "INSPECCION",
      "dueDate": "2026-11-25",
      "status": "POR_VENCER",
      "daysRemaining": 15,
      "sourceType": "INSPECTION",
      "sourceId": "i1...",
      "thresholdDays": 30,
      "thresholdConfigured": true
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 }
}
```

`status` admitido: `VENCIDO`, `POR_VENCER`, `VIGENTE`, `SIN_FECHA_CONFIGURADA`. `eventType`: `EQUIPO`, `INSPECCION`, `MANTENIMIENTO`, `RECARGA`, `PRUEBA_HIDROSTATICA`, `RETORNO_MANTENIMIENTO`.

> Para `EQUIPO`, la fecha objetivo es la más temprana entre la documentada (`manufacturerExpiryDate`) y la calculada (`manufactureDate + usefulLifeYears`) cuando ambas existen (D-12). Si no hay ninguna, la categoría queda `SIN_FECHA_CONFIGURADA`.

> **Sin cálculo de intervalos (D-11):** las categorías `INSPECCION`, `MANTENIMIENTO`, `RECARGA` y `PRUEBA_HIDROSTATICA` usan solo el `nextDueDate` indicado; el servidor no calcula la próxima fecha sumando periodos. Si no se indica, la categoría queda sin fecha.

> **Retornos pendientes (fase 2C):** `RETORNO_MANTENIMIENTO` se calcula desde la fecha prevista de una orden de mantenimiento `ABIERTA` o `EN_PROVEEDOR` con `expectedReturnDate`. No vive en `due_dates`: `sourceType` es `MAINTENANCE_ORDER` y `sourceId` es el identificador de la orden. Una orden sin fecha prevista no genera fila y las órdenes cerradas o canceladas nunca aparecen. El estado y el umbral siguen las mismas reglas que las demás categorías.

> **Implementación (fase 7A):** están disponibles `GET /alerts`, `GET /alerts/summary`, `GET /alert-settings` y `PUT /alert-settings/:eventType`.
>
> - **Filtros y paginación:** `eventType`, `status`, `locationId`, `assetCode`, `includeRetired`, `sort` (`dueDate`, `daysRemaining`, `assetCode`, `status`, con prefijo `-` para descendente), `page` y `pageSize` (máximo 100). Las bajas se excluyen por defecto; `includeRetired=true` las incluye.
> - **Cálculo:** `daysRemaining` se mide contra el día calendario en `America/Lima`. Sin umbral configurado no se genera `POR_VENCER`; una fecha de ayer es `VENCIDO` y la de hoy sin umbral es `VIGENTE`.
> - **Configuración:** una categoría sin fila en `alert_settings` se presenta habilitada y con `daysBefore = null`; `daysBefore` admite entero ≥ 0 o `null`, y `enabled` booleano. Cada cambio se audita como `ALERT_SETTING_UPDATED` dentro de la misma transacción que el upsert.
> - **Categorías deshabilitadas:** se excluyen de `/alerts`, de `/alerts/summary` y del dashboard, incluida su variante `SIN_FECHA_CONFIGURADA`.
> - **Retorno de mantenimiento (fase 2C):** la categoría reutiliza `expectedReturnDate` de la orden abierta y admite `enabled` y `daysBefore` como las demás. No se crean filas para órdenes sin fecha prevista ni para órdenes cerradas o canceladas.
> - **Sin persistencia:** las alertas se calculan en cada consulta; no se guardan filas ni se duplican al repetir la petición.

#### Dashboard

`GET /dashboard/summary` (`dashboard.read`) devuelve un único objeto con los agregados del inicio:

```json
{
  "generatedAt": "2026-11-20T02:40:00.000Z",
  "assets": {
    "operationalTotal": 3,
    "retiredTotal": 1,
    "byLogisticsStatus": {
      "EN_ALMACEN": 1,
      "ASIGNADO": 1,
      "EN_MANTENIMIENTO": 1,
      "DADO_DE_BAJA": 1
    },
    "byTechnicalCondition": { "OPERATIVO": 1, "OBSERVADO": 1, "NO_OPERATIVO": 1, "PENDIENTE_INSPECCION": 0 },
    "byPlacement": { "INTERNAL": 2, "EXTERNAL": 1, "NONE": 0 },
    "byLocation": [
      { "id": "7e4c...", "code": "UBI-000101", "name": "Almacén Central", "type": "ALMACEN", "count": 1 }
    ],
    "withoutLocation": 1
  },
  "maintenance": {
    "openOrders": 1,
    "byStatus": { "ABIERTA": 0, "EN_PROVEEDOR": 1, "CERRADA": 0, "CANCELADA": 0 },
    "overdueReturns": 1
  },
  "alerts": {
    "totals": { "VENCIDO": 1, "POR_VENCER": 0, "VIGENTE": 3, "SIN_FECHA_CONFIGURADA": 11 },
    "byEventType": []
  }
}
```

> **Implementación (fase 7B):** los conteos operativos excluyen `DADO_DE_BAJA`; las bajas se informan aparte en `retiredTotal` y en `byLogisticsStatus.DADO_DE_BAJA`. `byLocation` agrupa solo activos operativos con ubicación interna y `withoutLocation` cuenta los que no tienen ubicación. `maintenance.openOrders` suma `ABIERTA` y `EN_PROVEEDOR`, y `overdueReturns` cuenta las órdenes abiertas con `expectedReturnDate` anterior al día calendario en `America/Lima`. El bloque `alerts` reutiliza el resumen de `/alerts/summary`, por lo que respeta umbrales, categorías deshabilitadas y la exclusión de bajas.

### 4.7 Reportes

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/reports/inventory` | `reports.read` | Inventario por ubicación/estado/condición. |
| GET | `/reports/movements` | `reports.read` | Movimientos por periodo/tipo/usuario. |
| GET | `/reports/maintenance` | `reports.read` | Órdenes, servicios y retornos pendientes. |
| GET | `/reports/inspections` | `reports.read` | Inspecciones y próximas fechas. |
| GET | `/reports/retired` | `reports.read` | Bajas y ajustes con motivo. |
| GET | `/reports/:type/export` | `reports.export` | CSV, PDF o Excel con los mismos filtros (D-19). |

Todos los reportes usan filtros de servidor y paginación; los totales se calculan en SQL, no en el cliente. La consulta devuelve JSON y la exportación (CSV, PDF o Excel) usa los mismos filtros; no se generan ni almacenan archivos persistentes (D-19).

> **Sin reporte financiero (D-29):** `/reports/maintenance` puede mostrar el costo de cada servicio, pero el MVP no expone totales de gasto, comparativas por proveedor ni exportación financiera. El costo es un dato opcional de consulta.

> **Implementación (fase 7C):** están disponibles `GET /reports/inventory`, `/reports/movements`, `/reports/maintenance`, `/reports/inspections`, `/reports/retired` y `GET /reports/:type/export`.
>
> - **JSON:** los reportes de inventario, movimientos e inspecciones reutilizan los filtros y la paginación de sus listados operativos (`reports.read`). El de mantenimiento devuelve cada orden con su arreglo `services` (incluido el costo por servicio, sin totales) y el de bajas devuelve movimientos `BAJA` y `AJUSTE` con motivo, autorización y movimiento corregido.
> - **CSV:** `reports.export` con los mismos filtros; UTF-8 con BOM, separador coma, fin de línea CRLF, comillas cuando corresponde y prefijo `'` en valores que empiezan con `=`, `+`, `-`, `@`, tabulador o retorno de carro para evitar inyección de fórmulas. No se generan archivos persistentes.
> - **PDF (fase 2A):** `format=pdf`; A4 horizontal con título, filtros aplicados, fecha de generación, cabecera de tabla repetida y numeración de páginas. Columna por reporte con las columnas operativas clave; se genera en memoria con `pdfkit` y no se persiste. Las fechas calendario no se desplazan y los instantes se muestran en la zona configurada.
> - **Excel (fase 2B):** `format=xlsx`; hoja «Reporte» con título, filtros, fecha de generación, cabecera fija, autofiltro, panel inmovilizado y ancho de columna ajustado. Las fechas calendario y los instantes se escriben como fechas (`yyyy-mm-dd` y `yyyy-mm-dd hh:mm` en la zona configurada) y la capacidad, la secuencia y el costo como números. Se genera en memoria con `exceljs` y no se persiste.
> - **Límites:** CSV y Excel hasta 100 000 filas (límite de la consulta de exportación); PDF hasta 5 000. Ninguno pagina. Un PDF que supera el límite responde `422 VALIDATION_ERROR` con `{ rows, limit }` y sugiere CSV o Excel. Excel aplica la misma comprobación defensiva antes de generar el libro.
> - **Formatos:** `csv` (por defecto), `pdf` y `xlsx`. Un `format` distinto responde `422 VALIDATION_ERROR`; un tipo de reporte desconocido responde `404`.

### 4.8 Auditoría y salud

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/audit-logs` | `audit.read` | Filtros por entidad, acción, usuario, fecha. |
| GET | `/health` | Público | Liveness; sin datos sensibles. |
| GET | `/health/ready` | Público interno | DB y dependencias. |
| GET | `/api/docs` | Restringido en producción | Swagger/OpenAPI. |

> **Sin purga ni archivo (D-21):** la API no expone endpoints para borrar, anonimizar o archivar historial y auditoría. La retención es indefinida en el MVP; los respaldos conservan todo el historial.

### 4.9 Sincronización offline (D-14)

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/devices` | `devices.manage` | Registra un dispositivo y lo asocia a un usuario; devuelve `deviceId`. |
| GET | `/sync/scope` | Autenticado | Descarga el alcance: sedes/áreas asignadas, fichas resumidas, catálogos, permisos y hora del servidor. |
| POST | `/sync/drafts` | Autenticado | Envía un lote de borradores; devuelve el resultado por ítem (`CONFIRMED`, `REJECTED`, `DUPLICATE`). |
| GET | `/sync/status` | Autenticado | Última sincronización, ventana restante y estado del dispositivo. |

Reglas del contrato:

- Cada borrador incluye `clientUuid` (UUID v4 generado en el dispositivo), `deviceId`, `kind` (`MOVEMENT`, `INSPECTION`, `MAINTENANCE_SEND` o `MAINTENANCE_RETURN`) y el payload equivalente al endpoint en línea. El retorno incluye además `orderId`; movimiento, inspección y envío incluyen `extinguisherId`.
- El servidor procesa cada ítem en su propia transacción; un ítem rechazado no revierte los demás.
- `REJECTED` devuelve `code` y `message` sin datos internos: `ORIGIN_MISMATCH`, `PERMISSION_REVOKED`, `RULE_VIOLATION`, `DEVICE_INACTIVE`, `SYNC_WINDOW_EXPIRED`, `DUPLICATE`.
- `BAJA`, `AJUSTE`, cambio de condición, usuarios, catálogos y umbrales no aceptan borradores: `422 OFFLINE_NOT_ALLOWED`.
- La confirmación actualiza proyección, fechas objetivo y auditoría igual que una operación en línea; `captureMode = OFFLINE`, `deviceId` y `syncedAt` quedan registrados.

> **Implementación (fase 11A):** `POST /devices` recibe `label` y
> `assignedUserId`; el código `DIS-000001` lo genera el servidor y no se acepta
> desde el cliente. `GET /devices/mine` devuelve solo los dispositivos del
> usuario autenticado; `GET /devices` y `PATCH /devices/:id` exigen
> `devices.manage`. `GET /sync/scope` exige `extinguishers.read` y
> `locations.read`, valida dispositivo activo y ventana de 7 días, y actualiza
> `lastSyncAt`; incluye `serverTime`, usuario, permisos, dispositivo, ventana,
> ubicaciones, tipos, contrapartes activas y fichas resumidas (los catálogos solo
> con `catalogs.read`). `GET /sync/status` no renueva la ventana y devuelve
> `canSync`. Los errores `DEVICE_INACTIVE` y `SYNC_WINDOW_EXPIRED` responden 409
> en `scope`; `status` responde 200 con `canSync = false`.
>
> **Implementación (fase 11B):** `POST /sync/drafts` recibe `deviceId` y hasta 50
> borradores. Cada ítem usa la clave idempotente `sync:<clientUuid>` y guarda
> `captureMode = OFFLINE`, `deviceId`, `syncedAt` y `clientUuid`; la auditoría
> agrega `clientClockAt`, `clockSkewSeconds` y `clockSkewWarning`. Los kinds
> `MAINTENANCE_SEND` y `MAINTENANCE_RETURN` reutilizan los endpoints de
> mantenimiento (el retorno recibe `orderId`). Un `clientUuid` repetido devuelve
> `DUPLICATE`; si el payload cambió, `RULE_VIOLATION`. Sin `maintenance.manage`,
> movimiento o inspección con su permiso revocado, el ítem responde
> `PERMISSION_REVOKED`. Un dispositivo inactivo o una ventana vencida rechazan
> todos los ítems (`DEVICE_INACTIVE` / `SYNC_WINDOW_EXPIRED`, HTTP 200).

---

## 5. DTOs y validaciones

### 5.1 Reglas generales

- `class-validator` + `class-transformer`; `whitelist: true`, `forbidNonWhitelisted: true`.
- Strings recortados; longitudes máximas; no HTML sin sanitizar en campos mostrados.
- UUID válidos; fechas ISO 8601; enums estrictos.
- `reason` mínimo 5, máximo 500.
- Nombres de responsables mínimo 2, máximo 150.
- `documentRef` máximo 100.
- `notes` máximo 2000.
- `rowVersion` entero ≥ 1 en actualizaciones/movimientos cuando se envía.
- `Idempotency-Key` UUID; máximo 64 caracteres; se rechaza si falta en POST críticos.
- No se aceptan `createdBy`, `createdAt`, `currentLocationId`, `currentExternalPartyId`, `logisticsStatus`, `placementType`, `technicalCondition` (salvo el endpoint dedicado) ni `rowVersion` manipulable fuera de los DTOs previstos.

### 5.1a DTO de ubicación

| Campo | Tipo | Obligatorio | Regla |
|---|---|:---:|---|
| `name` | string | Sí | 2–150; recortado; único dentro de la sede, sin distinguir mayúsculas (D-02). |
| `type` | enum | Sí | `SEDE`, `ALMACEN`, `AREA` o `TALLER`. Inmutable después de crear. |
| `parentId` | UUID | Según tipo | Nulo/prohibido para `SEDE`; obligatorio y de tipo `SEDE` para los demás. |
| `address` | string | No | Máximo 255. |
| `code` | — | No | Lo genera el servidor (`UBI-000001`); no se acepta del cliente. |
| `active` | — | No | Se cambia solo por `/locations/:id/deactivate`; no se borra. |

Reglas de actualización: `PATCH` acepta `name`, `address` y, solo si la ubicación no tiene activos ni historial, `parentId`. Cambiar `type` exige crear otra ubicación; no se permite reinterpretar un área como almacén.

### 5.1b DTO de tipo de extintor

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|:---:|---|
| `code` | string | Sí | Único; 2–20; no se reutiliza. |
| `name` | string | Sí | 2–100. |
| `agent` | string | Sí | Texto configurable (PQS, CO2, agua, espuma, etc.). |
| `nominalCapacity` | decimal | Sí | > 0. |
| `capacityUnit` | enum | Sí | `KG`, `L`, `LB`. |
| `usefulLifeYears` | int/null | No | Entero positivo, sin valor por defecto (D-12). Si es nulo, el tipo no genera fecha calculada. |
| `description` | string | No | Máx. 500. |
| `active` | boolean | No | Desactivación lógica; no se borra un tipo con equipos. |

Al cambiar `usefulLifeYears`, el servidor recalcula la fecha objetivo `EQUIPO` de los equipos del tipo dentro de la misma transacción y registra auditoría (D-12 / BR-107E). El valor debe ser un entero; el rango 1–65535 se valida en el servicio y responde `USEFUL_LIFE_INVALID`. `null` borra la vida útil y elimina las fechas `EQUIPO` calculadas, pero conserva la fecha documentada por el fabricante.

### 5.2 DTO de alta

| Campo | Tipo | Obligatorio | Regla |
|---|---|:---:|---|
| `assetCode` | — | No | **No se acepta en el alta**: el servidor lo genera (D-04). |
| `serialNumber` | string/null | No | Máx. 100; no único; se advierte duplicado (D-16). |
| `typeId` | UUID | Sí | Tipo activo. |
| `brand`, `model` | string/null | No | Máx. 100. |
| `capacityValue` | decimal | Sí | > 0. |
| `capacityUnit` | enum | Sí | `KG`, `L`, `LB`. |
| `manufactureDate` | date | No | No futura. |
| `acquiredAt` | date | No | ≥ fabricación. |
| `commissionedAt` | date | No | ≥ adquisición. |
| `manufacturerExpiryDate` | date | No | ≥ fabricación; documentada por el fabricante. La categoría `EQUIPO` usa la más temprana entre esta y la calculada con `usefulLifeYears` (D-12). |
| `initialLocationId` | UUID | Sí | Activa y de tipo `ALMACEN` o `AREA`. `SEDE`, `TALLER` o una ubicación inactiva responden `422 DESTINATION_INVALID`. |
| `entrySource` | enum | Sí | `COMPRA_CENTRAL`, `COMPRA_LOCAL`, `CARGA_INICIAL`, `RETORNO_MANTENIMIENTO` o `TRASLADO` (D-03 / BR-037A). Todo `INGRESO` lo registra, incluso el alta en almacén. |
| `initialReason` | string | Sí | 5..500; motivo del ingreso y de la ubicación inicial. |
| `receivedBy` | string | Sí | 2..150; persona que recibe el activo (BR-051A). Es un snapshot de nombre, no un usuario. |
| `documentRef` | string | Sí | 1..100; referencia textual a guía, factura u orden (BR-051A / BR-051B). |
| `technicalCondition` | enum | Sí | `OPERATIVO`, `OBSERVADO`, `NO_OPERATIVO` o `PENDIENTE_INSPECCION`; sin valor por defecto (D-26). Si la ubicación inicial es un `AREA`, no puede ser `NO_OPERATIVO` (D-26b). |
| `notes` | string | No | Máx. 2000. |

> El alta no acepta `movedAt`: el servidor registra la hora UTC de confirmación en el `INGRESO` inicial. Tampoco acepta `assetCode`, `logisticsStatus`, `placementType`, `currentLocationId` ni `technicalCondition` fuera del enum.

### 5.3 DTO de movimiento

| Campo | Tipo | Obligatorio | Regla |
|---|---|:---:|---|
| `type` | enum | Sí | Solo tipos permitidos por el endpoint. |
| `entrySource` | enum | Solo `INGRESO` | Obligatorio al registrar un ingreso; prohibido en otros tipos. |
| `originLocationId` / `originExternalPartyId` | UUID | Según tipo | Debe coincidir con la colocación actual. |
| `destinationLocationId` / `destinationExternalPartyId` | UUID | Según tipo | Activo, distinto del origen, tipo correcto. |
| `movedAt` | datetime | Sí | Con offset; ≤ ahora + 5 min; ≥ alta; ≥ último movimiento normal. |
| `requestedBy`, `authorizedBy`, `deliveredBy`, `receivedBy` | string | Según matriz | Longitud 2..150; son **snapshots de nombre**, no usuarios (D-08b). |
| `reason` | string | Sí | 5..500. |
| `documentRef` | string | Según tipo | Obligatorio en `INGRESO`, mantenimiento externo, `BAJA` y `AJUSTE` (D-18, D-08b); máx. 100. |
| `notes` | string | No | Máx. 2000. |
| `rowVersion` | int | Recomendado | Si se envía y no coincide, 409. |

> **Sin flujo de aprobación (D-08b):** no existe endpoint de aprobación, estado `PENDIENTE` ni tabla de solicitudes. Quien tiene el permiso ejecuta el movimiento; `authorizedBy` registra el nombre de quien autoriza fuera del sistema. `BAJA` y `AJUSTE` siguen exigiendo permiso específico, motivo y `documentRef`; sin ellos la API responde 403 o 422.

> **Adjuntos en movimientos (D-13, fase 4):** las rutas de movimientos exponen subida, descarga y anulación de adjuntos PDF/JPG/PNG (§4.5.1). Aplican a todos los tipos, incluida la baja; el adjunto es opcional y `documentRef` (máx. 100) sigue siendo la referencia textual obligatoria donde ya lo es.

### 5.4 DTO de inspección/servicio

- `nextDueDate` debe ser posterior a la fecha local de `inspectedAt`/`performedAt`; el servidor deriva `inspectedOn`/`performedOn` en la zona configurada y no acepta esas fechas del cliente.
- `checklist` JSON con tamaño máximo (ej. 20 KB) y estructura validada por esquema.
- `result` enum estricto.
- `providerId` obligatorio si el servicio es externo; `workshopLocationId` y `performedByUserId` si es interno (D-31).
- `cost` opcional y ≥ 0; `currency` ISO 4217 de 3 letras, obligatoria si hay costo y nula si no lo hay (D-29).

> **Servicio de mantenimiento implementado (fase 6A):** `serviceType` (`MANTENIMIENTO`, `RECARGA`, `REPARACION`, `PRUEBA_HIDROSTATICA`), `performedAt` (instante con zona), `result` (`APROBADO`, `RECHAZADO`, `CON_OBSERVACIONES`), `certificateNo` (≤ 100), `certificateDate` (`AAAA-MM-DD`), `nextDueDate` (`AAAA-MM-DD`, posterior a `performedOn`), `cost`/`currency`, `notes` (≤ 2000) y `documentRef` (≤ 100) son opcionales salvo las reglas de actor indicadas en §4.4. No se acepta `checklist` en esta fase.

> **Inspección implementada (fase 6B):** `inspectedAt` (instante con zona), `inspectorName` (2..150), `inspectorUserId` opcional (usuario activo), `result` (`APROBADO`, `APROBADO_CON_OBSERVACIONES`, `RECHAZADO`), `checklist` opcional (objeto JSON de hasta 20 KB), `nextDueDate` (`AAAA-MM-DD`, posterior a `inspectedOn`), `notes` (≤ 2000) y `documentRef` (≤ 100). `inspectedOn` lo deriva el servidor y la inspección no admite `cost`/`currency`.

### 5.4a DTO de envío y retorno de mantenimiento

- `SendToMaintenanceDto`: exactamente uno de `providerId` o `workshopLocationId`; `movedAt` obligatorio con zona; `deliveredBy` y `reason` obligatorios; `expectedReturnDate` opcional (`AAAA-MM-DD`); `authorizedBy`, `documentRef` y `notes` opcionales; `rowVersion` obligatorio.
- `ReturnFromMaintenanceDto`: `destinationLocationId`, `movedAt`, `receivedBy`, `reason` y `rowVersion` obligatorios; `deliveredBy`, `authorizedBy`, `documentRef` y `notes` opcionales (`documentRef` obligatorio si la orden es externa).
- `ListMaintenanceOrdersQueryDto`: paginación (`page`, `pageSize` ≤ 100), `status`, `providerId`, `workshopLocationId`, `extinguisherId`, `assetCode`, rango `expectedReturnFrom`/`expectedReturnTo` y orden por `openedAt`, `expectedReturnDate` o `createdAt`.

---

## 6. Idempotencia y concurrencia

### 6.1 Idempotencia

- Header `Idempotency-Key` obligatorio en:
  - `POST /extinguishers`
  - `POST /extinguishers/:id/movements`
  - `POST /extinguishers/:id/maintenance/send`
  - `POST /maintenance-orders/:id/services`
  - `POST /extinguishers/:id/services`
  - `POST /maintenance-orders/:id/return`
  - `POST /extinguishers/:id/inspections`
  - `POST /extinguishers/:id/retire`
  - `POST /extinguishers/:id/adjustments`
- La clave se registra en `idempotency_records` con `UNIQUE(user_id, idempotency_key)` y `request_hash`.
- Si la clave existe con el mismo payload: devolver el recurso original con `200`/`201` y cabecera `Idempotent-Replay: true`.
- Si la clave existe con payload distinto: `409 IDEMPOTENCY_CONFLICT`.
- Si la operación falla antes de confirmar, la transacción revierte el registro y la clave puede reutilizarse.
- La limpieza de registros se ejecuta después de 24 h; no se reutilizan claves de operaciones completadas dentro de esa ventana.

> **Implementación (fase 4A):** el alta usa `request_hash` SHA-256 de un payload canónico. Si la clave existe dentro de la ventana de 24 h con el mismo hash, se devuelve el recurso original con `200` y `Idempotent-Replay: true`; si el hash difiere, `409 IDEMPOTENCY_CONFLICT`; si el registro está en `PROCESSING`, `409 CONCURRENCY_CONFLICT`. El registro de idempotencia, la ficha, el `INGRESO`, la fecha `EQUIPO` y la auditoría se confirman en una única transacción `Serializable`; si cualquier paso falla, no queda ninguno de ellos y la clave puede reutilizarse.

> **Implementación (fase 6A):** el módulo `common/idempotency` reutiliza el mismo contrato para el envío, el retorno y los servicios de mantenimiento. La clave es única por usuario y operación; el `request_hash` incluye el ámbito (`orderId` o `extinguisherId`) y el payload canónico. El recurso, la proyección de vencimientos y la auditoría se confirman en la misma transacción `Serializable` que el bloqueo del extintor y de la orden.
>
> **Implementación (fase 2D):** las correcciones de inspección y de servicio usan el mismo contrato; el `request_hash` incluye el identificador del registro original y el motivo, de modo que un reintento idéntico devuelve la corrección ya creada y un payload distinto responde `409 IDEMPOTENCY_CONFLICT`.

### 6.1A Idempotencia de borradores offline

- Cada borrador usa `clientUuid` como clave idempotente, independiente del header `Idempotency-Key`.
- `movements.client_uuid` e `inspections.client_uuid` son únicos; reenviar el mismo borrador devuelve `DUPLICATE` con el recurso ya confirmado.
- La ventana de deduplicación es la de la operación: **7 días** desde la última sincronización (D-14). No se borra el `client_uuid` al confirmar.

### 6.2 Concurrencia

- Bloqueo `SELECT ... FOR UPDATE` sobre el extintor.
- `row_version` se incrementa en cada actualización.
- Conflicto: `409 CONCURRENCY_CONFLICT` con mensaje “recargue la ficha”.
- No se resuelve con “last write wins”.
- Pruebas concurrentes obligatorias.

---

## 7. Rate limits

| Endpoint | Límite propuesto |
|---|---|
| `POST /auth/login` | 5 intentos/min por IP + correo; bloqueo temporal progresivo. |
| `POST /auth/refresh` | 30/min por usuario/IP. |
| `GET /extinguishers/by-code/:code` | 60/min por usuario; 300/min por IP. |
| Escrituras de movimientos | 30/min por usuario. |
| Lecturas generales | 300/min por usuario. |
| Exportaciones | 5/min por usuario. |

Configurables por entorno. Respuesta `429` con `Retry-After`.

> **Implementación (fase 2):** el límite de login es un contador en memoria por IP y por correo con ventana deslizante (`RATE_LIMIT_LOGIN`, `RATE_LIMIT_LOGIN_WINDOW_SECONDS`). Es válido para una sola instancia; con varias debe moverse a un almacén compartido. Un login exitoso limpia solo el contador del correo.

> **Implementación (fase 4A):** `GET /extinguishers/by-code/:assetCode` aplica dos ventanas deslizantes en memoria, por usuario y por IP (`RATE_LIMIT_QR_USER`, `RATE_LIMIT_QR_IP`, `RATE_LIMIT_QR_WINDOW_SECONDS`). Al superar cualquiera responde `429 RATE_LIMITED` con `Retry-After`. El contador por usuario se reinicia al cambiar el identificador de usuario; el de IP es compartido por todos los usuarios de la instancia. Para varias instancias debe migrarse a un almacén compartido.

---

## 8. Estructura del backend (NestJS)

```text
backend/
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    main.ts
    app.module.ts
    config/
      configuration.ts
      validation.ts
    common/
      decorators/
        permissions.decorator.ts
        current-user.decorator.ts
      guards/
        jwt-auth.guard.ts
        permissions.guard.ts
      interceptors/
        audit.interceptor.ts
        request-id.interceptor.ts
        transform.interceptor.ts
      filters/
        http-exception.filter.ts
      errors/
        business-error.ts
        error-codes.ts
      dto/
        pagination.dto.ts
        date-range.dto.ts
      utils/
        dates.ts
        uuids.ts
    prisma/
      prisma.module.ts
      prisma.service.ts
    modules/
      auth/
        auth.module.ts
        auth.controller.ts
        auth.service.ts
        dto/
        strategies/
      users/
      locations/
      catalogs/
        extinguisher-types/
        external-parties/
      extinguishers/
      movements/
      maintenance/
      inspections/
      alerts/
      notifications/
      dashboard/
      reports/
      audit/
      health/
```

### 8.1 Módulos y responsabilidades

| Módulo | Responsabilidad |
|---|---|
| `auth` | Login, refresh, logout, hashing, tokens, guards. |
| `users` | Usuarios, roles, permisos. |
| `locations` | Árbol, ciclos, activación. |
| `catalogs` | Tipos de extintor y contrapartes externas. |
| `extinguishers` | Ficha, código, QR, condición, baja. |
| `movements` | Servicio transaccional de movimientos y ajustes. |
| `maintenance` | Órdenes, servicios, envío/retorno. |
| `inspections` | Inspecciones y fechas objetivo. |
| `alerts` | Cálculo, umbrales, resumen. |
| `notifications` | Resumen diario por correo, configuración, outbox y programador. |
| `dashboard` | Agregados de inicio. |
| `reports` | Consultas y exportación. |
| `audit` | Registro y consulta de auditoría. |
| `health` | Liveness/readiness. |

### 8.2 Reglas de implementación

- Los controladores no contienen reglas de negocio; delegan en servicios de dominio.
- Un único servicio de movimientos es el único autorizado a modificar la proyección de ubicación/estado.
- Los servicios de mantenimiento e inspección actualizan `due_dates` dentro de la misma transacción.
- El servicio de auditoría se invoca dentro de la transacción de la operación.
- No se usan consultas SQL concatenadas; Prisma o SQL parametrizado.
- Los errores de negocio usan códigos estables.

---

## 9. Estructura del frontend (Angular)

```text
frontend/
  src/
    app/
      core/
        auth/
          auth.service.ts
          auth.guard.ts
          permission.guard.ts
          auth.interceptor.ts
        api/
          api.service.ts
          error.interceptor.ts
          models/
        permissions/
          permission.service.ts
        qr/
          zxing-qr-scanner.service.ts
          qr-scanner.port.ts
      shared/
        components/
          page-header/
          data-table/
          status-chip/
          confirm-dialog/
          empty-state/
          pagination/
        directives/
          has-permission.directive.ts
        pipes/
          date-display.pipe.ts
        i18n/
          es-PE.ts
      layout/
        app-shell/
        sidebar/
        topbar/
      features/
        auth/
          login/
          change-password/
        dashboard/
        extinguishers/
          list/
          detail/
          form/
          condition/
          label/
        movements/
          movements.api.ts
          movements.models.ts
          list/
          detail/
          wizard/
        scan/
          scan-page/
        locations/
        maintenance/
          order-list/
          order-detail/
          send/
          return/
        inspections/
          list/
          form/
        alerts/
          list/
          settings/
        reports/
        admin/
          users/
          roles/
          catalogs/
          audit/
      app.routes.ts
      app.config.ts
    environments/
```

> **Localización (D-30):** un solo idioma activo (`es-PE`); los textos viven en `shared/i18n/es-PE.ts` y se consumen por clave. Los formatos de fecha, número y moneda se resuelven en el frontend; la API no envía texto formateado.

### 9.1 Rutas principales

| Ruta | Componente | Guard |
|---|---|---|
| `/login` | Login | Público (redirige si ya hay sesión) |
| `/app/inicio` | Dashboard | Autenticado + `dashboard.read` |
| `/app/cambiar-contrasena` | Cambio obligatorio | Autenticado |
| `/app/sin-permiso` | 403 | Autenticado |
| `/app/extintores` | Lista | `extinguishers.read` |
| `/app/extintores/nuevo` | Alta | `extinguishers.create` + `catalogs.read` + `locations.read` |
| `/app/extintores/:id` | Ficha | `extinguishers.read` |
| `/app/extintores/:id/editar` | Edición técnica | `extinguishers.update` + `extinguishers.read` + `catalogs.read` |
| `/app/extintores/:id/condicion` | Cambio de condición | `extinguishers.condition` + `extinguishers.read` |
| `/app/extintores/:id/etiqueta` | Etiqueta imprimible | `extinguishers.read` |
| `/app/extintores/:id/movimiento/:tipo` | Asistente de movimiento | `movements.create` + `extinguishers.read` + `locations.read` |
| `/app/extintores/:id/baja` | Baja del activo | `extinguishers.retire` + `extinguishers.read` |
| `/app/extintores/:id/ajuste` | Ajuste de colocación | `movements.adjust` + `movements.read` + `extinguishers.read` + `locations.read` + `catalogs.read` |
| `/app/escanear` | Escáner | `extinguishers.read` |
| `/app/movimientos` | Historial global | `movements.read` |
| `/app/movimientos/masivo` | Movimiento para varios extintores | `movements.create` + `extinguishers.read` + `locations.read` |
| `/app/movimientos/:id` | Detalle inmutable del movimiento | `movements.read` |
| `/app/ubicaciones` | Árbol | `locations.read` |
| `/app/mantenimiento` | Órdenes | `maintenance.read` |
| `/app/inspecciones` | Inspecciones | `inspections.read` |
| `/app/alertas` | Alertas | `alerts.read` |
| `/app/reportes` | Reportes | `reports.read` |
| `/app/admin/...` | Administración | Permisos específicos |
| `/app/admin/notificaciones` | Resumen diario por correo | `alerts.settings` |

`pendingPasswordChangeGuard` se aplica como `canActivateChild` de `/app`: mientras
`mustChangePassword` sea verdadero solo permite `/app/cambiar-contrasena`. Cualquier
ruta no reconocida muestra la página 404 sin romper la sesión vigente.

### 9.2 Servicios y estado

- Angular standalone components, `provideRouter`, `provideHttpClient` con interceptores funcionales.
- Estado con signals y servicios; no NgRx en MVP.
- Formularios reactivos tipados; validación de cliente para UX y validación de servidor como fuente de verdad.
- Filtros y paginación reflejados en query params para compartir/enlazar vistas.
- `PermissionService` expone `has(permission)`; `hasPermission` directive oculta acciones, pero el backend decide.
- `AuthService` mantiene el access token en memoria y programa refresh antes de expirar; evita bucles de refresh.
- `ErrorInterceptor` traduce códigos estables a mensajes; no muestra trazas.
- El alta reutiliza la `Idempotency-Key` mientras el payload no cambie y la renueva cuando cambia; el botón se bloquea durante el envío. La edición y el cambio de condición envían `rowVersion` y un 409 ofrece recargar el registro.
- Los formularios replican las reglas del backend (orden de fechas y `NO_OPERATIVO` en un área) solo como ayuda; el servidor vuelve a validarlas.
- El asistente de movimientos (`SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`) toma el origen del activo, filtra los destinos por tipo y excluye el origen; la ficha solo muestra las acciones que `movementAvailability` considera válidas. Cada envío usa una clave de idempotencia nueva y bloquea el botón mientras está en curso.

### 9.3 Servicio de escaneo QR (puerto/adaptador)

```ts
export interface QrScannerPort {
  start(video: HTMLVideoElement): Promise<void>;
  stop(): void;
  results$: Observable<string>;
}
```

- Adaptador inicial: `@zxing/browser` cargado de forma diferida.
- Se puede sustituir por otra librería sin cambiar la lógica de inventario.
- Verificar licencia, mantenimiento y compatibilidad al instalar.
- Cámara: HTTPS/localhost; estados `idle`, `requesting`, `scanning`, `denied`, `unavailable`, `error`.
- Lector USB: campo de texto con autofocus, `autocomplete="off"`, Enter, debounce y limpieza.
- Entrada manual siempre disponible.
- Pausa de escaneo tras una lectura; botón “Escanear otro”.

> **Implementación (fase 9C):** `ZxingQrScannerService` implementa el puerto con
> `import('@zxing/browser')` diferido, por lo que el decodificador no entra en el
> paquete inicial. Los errores de cámara se normalizan a `denied`, `unavailable` o
> `error` mediante `QrScannerError`, y la pantalla `/app/escanear` los traduce sin
> leer mensajes del navegador. El texto decodificado y la entrada manual/USB pasan
> por el mismo camino: se recortan, se pasan a mayúsculas y se resuelven con
> `GET /extinguishers/by-code/:assetCode`; un 404 muestra el código buscado y
> permite reintentar. Escanear no concede acceso: la API vuelve a exigir sesión y
> permiso `extinguishers.read`.

### 9.4 Etiqueta QR

- Contenido: `asset_code` o URL estable aprobada (D-05).
- La etiqueta muestra el código legible y, opcionalmente, el nombre del tipo.
- No incluye ubicación, fechas, responsables ni PII.
- Impresión HTML/CSS con tamaño configurable; PDF en fase 2.
- Verificar legibilidad y contraste.

> **Implementación (fase 9C):** la ruta `/app/extintores/:id/etiqueta` compone la
> etiqueta en el frontend con el código, el tipo y el PNG que devuelve
> `GET /extinguishers/:id/qr?format=png&size=512`. Se descarga como `Blob` con el
> token en memoria y se muestra con `URL.createObjectURL`, que se revoca al salir o
> recargar. La impresión usa `window.print()` y reglas `@media print` que ocultan
> el armazón y los controles; el backend mantiene además su endpoint HTML para
> integraciones futuras.

### 9.5 Pruebas E2E y accesibilidad

- **Herramientas:** Playwright y `@axe-core/playwright`; la suite vive en
  `frontend/e2e/` y usa `frontend/playwright.config.ts`.
- **Servidores:** Playwright levanta el backend compilado (`node dist/src/main.js`
  en `backend/`) y el frontend (`ng serve`) si no están ya en ejecución. En CI
  siempre los levanta.
- **Base desechable:** las pruebas cambian la contraseña del administrador y
  retiran temporalmente `dashboard.read` al rol `CONSULTA`; al terminar restauran
  los permisos. No deben apuntar a una base con datos reales.
- **Cobertura actual:** protección de rutas, credenciales inválidas traducidas,
  cambio obligatorio de contraseña, renovación de sesión tras recargar, cierre de
  sesión, 403 sin permiso, menú oculto, listado de inventario con filtros del
  servidor, navegación desde la lista a la ficha, alta desde la interfaz, edición
  de datos técnicos, cambio de condición con motivo, resolución de un código
  escrito o leído por USB con aviso de código inexistente, etiqueta imprimible con
  el QR del activo, uso a 360 px y navegación por teclado.
- **Accesibilidad:** axe con etiquetas WCAG 2.1/2.2 A y AA; enlace de salto, foco
  al contenido principal, foco visible y campos con etiqueta.
- **CI:** el trabajo `e2e` usa MySQL 8.4 como servicio, migra, siembra, compila el
  backend, instala Chromium y publica `frontend/playwright-report` si falla.
- **Seguridad:** el access token permanece en memoria; la cookie de refresh es
  `HttpOnly` y `SameSite=Strict`, por lo que no se expone a JavaScript ni a
  `localStorage`.

---

## 10. OpenAPI y contrato

- El contrato se genera desde la aplicación con `@nestjs/swagger` y se versiona
  en `docs/api/openapi.yaml`. Al 2026-12-07 contiene 61 rutas y 26 esquemas
  (OpenAPI 3.0.0).
- Regenerarlo tras cambios en controladores, DTO o rutas con
  `npm run openapi:export` (backend). Requiere `dist/` compilado y una base
  accesible, porque inicializar `AppModule` conecta Prisma; no escribe datos.
- La API expone el documento en tiempo de ejecución en `/api/docs-json` y la
  interfaz Swagger en `/api/docs` (bloquear en producción si no se necesita).
- Prueba de contrato: `backend/test/openapi.e2e-spec.ts` (T-API-CONTRACT-01)
  verifica que el documento generado coincide con `docs/api/openapi.yaml` y que
  cada ruta declara operaciones con respuestas.
- Cambios incompatibles requieren nueva versión (`/api/v2`) o ventana de transición.
- Documentar ejemplos de error y idempotencia.

---

## 11. Variables de entorno (nombres, sin secretos)

```text
NODE_ENV=development
PORT=3000
TZ=America/Lima
DATABASE_URL=mysql://user:password@localhost:3306/site_dev
JWT_ACCESS_SECRET=<valor-local>
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=7d
COOKIE_SECURE=false
CORS_ORIGINS=http://localhost:4200
TRUST_PROXY_HOPS=0
HTTPS_REDIRECT=false
PUBLIC_ORIGIN=
RATE_LIMIT_LOGIN=5
RATE_LIMIT_LOGIN_WINDOW_SECONDS=60
RATE_LIMIT_QR_USER=60
RATE_LIMIT_QR_IP=300
RATE_LIMIT_QR_WINDOW_SECONDS=60
UPLOADS_DIR=/var/lib/site/uploads
MAIL_TRANSPORT=memory
MAIL_SCHEDULER_ENABLED=true
# MAIL_HOST / MAIL_PORT / MAIL_SECURE / MAIL_USER / MAIL_PASSWORD / MAIL_FROM
# MAIL_MAX_ATTEMPTS
```

Se publica `.env.example` con valores ficticios; `.env` va en `.gitignore`. Nunca se incluyen secretos en el frontend.

---

## 12. Criterios de aceptación de la API

- Todos los endpoints protegidos devuelven 401 sin token y 403 sin permiso.
- Los DTOs rechazan campos desconocidos y valores inválidos.
- Un movimiento con origen incorrecto devuelve 409 y no altera datos.
- Un reintento idempotente no crea una segunda fila.
- Dos movimientos concurrentes no duplican secuencia ni dejan estado inconsistente.
- Las listas son paginadas y filtradas en servidor.
- Los errores tienen código estable y `requestId`.
- OpenAPI refleja los endpoints y esquemas implementados.
- No se exponen secretos, SQL ni trazas internas.
