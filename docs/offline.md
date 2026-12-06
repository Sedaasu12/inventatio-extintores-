# Operación sin conexión (fase 11)

Guía funcional y técnica de la PWA, la copia local cifrada y la cola de
borradores. Complementa `docs/plan-implementacion.md` (§14) y
`docs/plan-de-pruebas.md` (§4.11).

## 1. Alcance

- **Lectura sin red:** fichas resumidas, ubicaciones, tipos y contrapartes del
  alcance descargado para el usuario y su dispositivo.
- **Borradores explícitos:** movimientos operativos, inspecciones, envío a
  mantenimiento y retorno de mantenimiento.
- **Solo en línea:** `BAJA`, `AJUSTE`, cambio de condición técnica y toda la
  administración (usuarios, ubicaciones, catálogos, dispositivos). La interfaz no
  ofrece guardarlos como borrador y el servidor los rechaza con
  `422 OFFLINE_NOT_ALLOWED` si llegaran en un lote.
- **Ventana:** siete días desde la última sincronización, aplicada en cliente y
  servidor.
- **Fuente de verdad:** el servidor. Un borrador no modifica ubicación, estado,
  condición, fechas ni historial hasta que se confirma.

## 2. Requisitos y alta de dispositivo

1. Un administrador con `devices.manage` registra el dispositivo en
   `POST /api/v1/devices` con `label` y `assignedUserId`. El servidor genera el
   código `DIS-000001` y audita `DEVICE_CREATED`.
2. El operador inicia sesión y abre **Sincronización**
   (`/app/sincronizacion`). Solo ve los dispositivos que tiene asignados
   (`GET /devices/mine`).
3. El dispositivo debe estar activo. Un dispositivo inactivo devuelve
   `DEVICE_INACTIVE` y no permite descargar el alcance.

No existe autorregistro de dispositivos. Escanear un QR o abrir la PWA no
concede acceso: la sesión y los permisos siguen siendo obligatorios.

## 3. Descarga y vigencia del alcance

- `GET /api/v1/sync/scope?deviceId=...` exige `extinguishers.read` y
  `locations.read`; incluye los catálogos solo con `catalogs.read`.
- La descarga actualiza `lastSyncAt` y devuelve la hora del servidor, el usuario
  con sus permisos, el dispositivo, la ventana, las ubicaciones activas y las
  fichas resumidas.
- La ventana se ancla en `lastSyncAt`; si el dispositivo nunca se sincronizó, en
  `createdAt`. Son siete días exactos. `GET /sync/status` informa `canSync` sin
  renovar la ventana.
- Al vencer la ventana, la copia local deja de mostrarse y se bloquean nuevas
  capturas. Hay que conectarse y descargar el alcance de nuevo.
- Descargar el alcance o confirmar un lote dentro de la ventana renueva
  `lastSyncAt`.

## 4. Almacenamiento local cifrado

- Base IndexedDB `site-offline`, versión 1, con almacenes `keys`, `snapshots` y
  `drafts`.
- Cada usuario tiene una clave AES-GCM de 256 bits generada en el navegador y
  guardada como `CryptoKey` **no extraíble**. La clave no se envía al servidor ni
  se puede exportar desde JavaScript.
- El alcance y el contenido de los borradores se guardan como sobres
  `{ v, iv, data }` con datos autenticados adicionales por contexto
  (`scope:<userId>:<deviceId>` y `draft:<userId>:<clientUuid>`).
- La metadata legible se limita a lo necesario para listar la cola: usuario,
  dispositivo, tipo, estado, fechas y, en conflictos, código y mensaje.
- La base es por usuario: un usuario no puede leer ni descifrar los datos de
  otro. Al cerrar sesión se eliminan su alcance, sus borradores y su clave.
- El service worker cachea solo el shell y los recursos estáticos. No hay
  `dataGroups` de API, por lo que las respuestas del servidor no se guardan en la
  caché HTTP.

## 5. Captura de borradores

Los formularios ofrecen la acción explícita **Guardar borrador sin conexión**:

| Origen | Tipo de borrador | Permiso exigido |
|---|---|---|
| Asistente de movimientos operativos | `MOVEMENT` | `movements.create` |
| Registro de inspección | `INSPECTION` | `inspections.create` |
| Envío a mantenimiento | `MAINTENANCE_SEND` | `maintenance.manage` |
| Retorno de mantenimiento | `MAINTENANCE_RETURN` | `maintenance.manage` |

Reglas de captura:

- Un envío en línea fallido **no** se convierte automáticamente en borrador. El
  operador decide guardarlo.
- El guardado exige una copia local vigente, un dispositivo activo y el permiso
  correspondiente en el alcance. Si falta algo, se rechaza con un mensaje claro.
- El retorno de mantenimiento solo puede guardarse después de haber cargado la
  orden en línea: las órdenes no forman parte de `SyncScopeView`.
- Cada borrador recibe un `clientUuid` estable y conserva la hora local declarada
  por el dispositivo (`clientClockAt`).
- Si la consulta de una ficha falla por red, los formularios de movimiento,
  inspección y envío a mantenimiento cargan los datos de la copia local y muestran
  el aviso de modo offline. Un error de regla nunca se presenta como falta de red.

## 6. Cola de sincronización

Estados locales:

| Estado | Significado |
|---|---|
| `PENDING` | Guardado local, aún no enviado o pendiente de reintento. |
| `SYNCING` | Enviado al servidor y esperando respuesta. |
| `CONFLICT` | El servidor rechazó el borrador; se conserva con código y mensaje. |

La pantalla **Sincronización** permite enviar todos los pendientes o reintentar un
conflicto concreto. Los borradores se agrupan por dispositivo y se envían a
`POST /api/v1/sync/drafts` en lotes de hasta 50.

Resultado por ítem:

- `CONFIRMED`: el hecho se creó y el borrador se elimina de la cola.
- `DUPLICATE`: el `clientUuid` ya estaba confirmado; no se duplica y se elimina.
- `REJECTED`: queda como `CONFLICT` con el código y mensaje del servidor.
- Sin respuesta para un ítem: vuelve a `PENDING`.
- Fallo de red antes de la respuesta: todos los ítems del grupo vuelven a
  `PENDING`; no se pierde ni se marca nada como enviado.

Códigos de conflicto habituales:

| Código | Causa |
|---|---|
| `ORIGIN_MISMATCH` | El origen o `rowVersion` cambió desde la descarga del alcance. |
| `PERMISSION_REVOKED` | El usuario ya no tiene el permiso necesario. |
| `DEVICE_INACTIVE` | El dispositivo fue desactivado. |
| `SYNC_WINDOW_EXPIRED` | Pasaron más de siete días sin sincronizar. |
| `OFFLINE_NOT_ALLOWED` | El tipo de operación es sensible y solo se admite en línea. |
| `RULE_VIOLATION` | Otra regla del negocio o un payload distinto para el mismo `clientUuid`. |
| `DUPLICATE` | Reenvío idéntico ya confirmado (no es un conflicto). |

Un conflicto no se reintenta solo: el operador debe revisar el mensaje y corregir
el formulario o descartar el borrador con confirmación. El servidor procesa cada
ítem en su propia transacción, por lo que un rechazo no revierte los demás.

## 7. Confirmación en servidor

Al confirmar un borrador, el servidor:

1. Valida dispositivo, ventana, permisos y que la operación no sea sensible.
2. Vuelve a validar el origen, el `rowVersion` y las reglas del tipo de hecho.
3. Ejecuta el hecho y la actualización de la proyección en una transacción.
4. Registra `captureMode = OFFLINE`, `deviceId`, `syncedAt` (hora del servidor),
   `clientUuid` y la auditoría con el reloj declarado y su desfase.
5. Usa la clave de idempotencia `sync:<clientUuid>`; un reenvío idéntico devuelve
   `DUPLICATE` y uno con payload distinto `RULE_VIOLATION`.

La hora del hecho sigue siendo la enviada en el payload; `syncedAt` y el reloj
del dispositivo quedan como evidencia de auditoría.

## 8. Cierre de sesión y borrado local

- Al solicitar el cierre, la aplicación cuenta los borradores pendientes
  (`PENDING`/`SYNCING`) y avisa con la cantidad. Los conflictos se listan aparte
  y no cuentan como pendientes, pero también se borran al cerrar sesión.
- Al confirmar, se llama a `POST /auth/logout`; aunque falle, se limpia la sesión
  local.
- Después se intenta eliminar el alcance, todos los borradores del usuario y su
  clave; un fallo del almacenamiento local no bloquea el cierre de sesión. Luego
  se navega a `/login`.
- Si la clave se pierde o el sobre está corrupto, el alcance se descarta y se
  vuelve a descargar; nunca se muestra información indescifrable.

## 9. Instalación y prueba de la PWA

`ng serve` no registra el service worker. Para probar la PWA:

```bash
cd frontend
npm run build
npm run check:pwa
npx http-server dist/frontend/browser -p 8080
```

Abrir `http://localhost:8080`. El service worker se registra cuando la aplicación
está estable (`registerWhenStable:30000`) y no está en modo desarrollo.

`npm run check:pwa` verifica que el build contiene `ngsw-worker.js`, `ngsw.json`,
`manifest.webmanifest` y los iconos 192/512/maskable. CI y los scripts de
verificación ejecutan esta comprobación después del build.

## 10. Limitaciones conocidas

- El alcance son las ubicaciones legibles con `locations.read`; no existe todavía
  un modelo `user_locations` por operador (S-11-1).
- Tras confirmar borradores, la pantalla actualiza estado y cola, pero la copia
  local no se vuelve a descargar automáticamente; si estaba vencida, hace falta
  una descarga manual con conexión.
- Las órdenes de mantenimiento no se cachean, por lo que el retorno solo se puede
  preparar sin red si la orden ya se había abierto en línea.
- La aplicación ayuda a controlar registros y avisos; no sustituye inspecciones,
  certificados ni criterios del personal competente.

## 11. Verificación

- Unitaria: `frontend/src/app/core/offline/*.spec.ts`,
  `frontend/src/app/features/sync/sync-page.spec.ts`,
  `frontend/src/app/layout/app-shell/app-shell.spec.ts` y los specs de los cuatro
  formularios.
- Integración: `backend/test/devices-sync.e2e-spec.ts` (T-SYNC-01..10) y
  `backend/test/sync-drafts.e2e-spec.ts` (T-OFF-03..09, T-OFF-12 y S-11-6).
- La evidencia de la fase 11 está en `docs/evidencias/fase-11.md`.
