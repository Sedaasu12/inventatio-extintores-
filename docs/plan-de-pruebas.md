# Plan de pruebas — SITE

> **Estado:** plan vivo. La ejecución real se registra en `docs/evidencias/` y en
> `docs/plan-implementacion.md`; este documento define qué se prueba, cómo y con
> qué criterio de aceptación.
>
> **Regla:** no se declarará una prueba como aprobada sin ejecutar el comando y registrar el resultado real (fecha, entorno, salida resumida y evidencia).

---

## 1. Objetivos

1. Verificar las reglas de negocio críticas, no solo el “camino feliz”.
2. Demostrar atomicidad de movimientos y actualización de estado/ubicación.
3. Demostrar que el historial no se pierde ni se duplica.
4. Verificar autorización en backend, incluso con llamadas directas a la API.
5. Verificar que las fechas y alertas no inventan datos.
6. Verificar QR, cámara, lector USB y entrada manual.
7. Verificar migración desde cero, restauración de respaldo y rendimiento básico.
8. Dejar trazabilidad entre requisito, caso de prueba y evidencia.

---

## 2. Estrategia por niveles

| Nivel | Herramienta propuesta | Alcance | Base de datos |
|---|---|---|---|
| Unitario | Jest (NestJS) | Reglas puras: transiciones, cálculo de alertas, validadores, permisos, generación de código. | No |
| Integración | Jest + Supertest + MySQL 8 de test | Servicios, transacciones, restricciones, concurrencia, idempotencia. | MySQL real, aislada |
| Contrato | OpenAPI + validación de esquemas | Formato de respuestas, códigos de error, campos obligatorios. | No |
| E2E | Playwright | Flujos completos en navegador con API real. | MySQL de test |
| Seguridad | Pruebas de autorización, validación, ZAP baseline opcional | 401/403, inyección, XSS, mass assignment, rate limit. | MySQL de test |
| Rendimiento | k6 o script de carga | Listados, dashboard, alertas con volumen. | MySQL con datos sintéticos |
| Accesibilidad | axe-core + Playwright | Formularios, foco, contraste, teclado. | E2E |
| Migración/respaldo | Prisma + scripts | Base vacía, migración, seed, restauración. | MySQL de test |

### 2.1 Reglas de aislamiento

- Cada prueba de integración usa una base de datos de test dedicada y limpia (transacción rollback o truncado controlado).
- Nunca se ejecutan pruebas destructivas contra desarrollo compartido o producción.
- Los datos de seed son ficticios y están marcados como desarrollo.
- Las pruebas concurrentes usan conexiones independientes, no el mismo cliente Prisma.

---

## 3. Datos de prueba

### 3.1 Usuarios

| Alias | Rol | Estado | Uso |
|---|---|---|---|
| `admin.test` | `ADMIN` | Activo | Configuración, ajustes, auditoría. |
| `almacen.test` | `ALMACEN` | Activo | Altas, salidas, traslados, envíos. |
| `seguridad.test` | `SEGURIDAD` | Activo | Inspecciones, servicios, condición, bajas. |
| `consulta.test` | `CONSULTA` | Activo | Lectura y pruebas 403. |
| `inactivo.test` | `CONSULTA` | Inactivo | Login rechazado. |

### 3.2 Ubicaciones

Estructura D-02: `SEDE` es la raíz; `ALMACEN`, `TALLER` y `AREA` son hijos. Los códigos los genera el servidor.

- `Sede Lima` (SEDE, `UBI-000001`)
- `Almacén central` (ALMACEN, hija de Sede Lima, `UBI-000002`)
- `Taller propio` (TALLER, hija de Sede Lima, `UBI-000003`)
- `Sede Norte` (SEDE, `UBI-000004`)
- `Área de producción` (AREA, hija de Sede Norte, `UBI-000005`)
- `Área de administración` (AREA, hija de Sede Norte, `UBI-000006`)

### 3.3 Catálogos

- Tipo `PQS-6KG` (agente PQS, capacidad nominal 6 kg).
- Tipo `CO2-5LB` (agente CO2, capacidad nominal 5 lb).
- Proveedor `TALLER-UNO` (activo).
- Proveedor `TALLER-DOS` (inactivo).
- Umbrales de alerta: sin configurar por defecto; en pruebas específicas se configuran valores ficticios (ej. 30 días) y se identifican como datos de prueba.

### 3.4 Activos

- `EXT-000001`: en almacén, operativo, con fechas documentadas.
- `EXT-000002`: asignado en área, observado.
- `EXT-000003`: en mantenimiento externo con orden abierta.
- `EXT-000004`: dado de baja.
- `EXT-000005`: sin fechas técnicas configuradas.
- `EXT-000006`: sin número de serie.
- Activos adicionales generados para volumen (10 000) en pruebas de rendimiento.

---

## 4. Casos por flujo

### 4.1 Autenticación y autorización

| ID | Nivel | Precondición | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|---|
| T-AUT-01 | Integración | Usuario activo | Login con credenciales válidas | 200; access token; permisos; cookie refresh `HttpOnly`. | RF-AUT-01 |
| T-AUT-02 | Integración | — | Login con contraseña incorrecta | 401 genérico; no revela si el correo existe; auditoría de fallo. | RF-AUT-01/08 |
| T-AUT-03 | Integración | Usuario inactivo | Login | 401; no emite tokens. | RF-AUT-04 |
| T-AUT-04 | Integración | Sesión activa | Refresh | Nuevo access token; refresh rotado; el anterior queda revocado. | RF-AUT-02 |
| T-AUT-05 | Integración | Refresh ya rotado | Reutilizar refresh anterior | 401; se revoca la familia; no se emite token. | RF-AUT-02 |
| T-AUT-06 | Integración | Sesión activa | Logout | 204; refresh revocado; access token deja de ser aceptado si se consulta `/me` con sesión revocada. | RF-AUT-02 |
| T-AUT-07 | Integración | `consulta.test` | POST movimiento | 403; no se crea movimiento. | RF-AUT-06 |
| T-AUT-08 | Integración | — | 6 intentos de login fallidos en 1 min | 429 con `Retry-After`; no bloqueo permanente por defecto. | RF-AUT-07 |
| T-AUT-09 | Integración | Usuario creado | Inspeccionar DB | `password_hash` no es texto plano; algoritmo/costo verificable. | RNF-01 |
| T-AUT-10 | Integración | Sesión activa | Cambiar contraseña | Éxito; sesiones previas revocadas según política; auditoría. | RF-AUT-03 |
| T-AUT-11 | Unitario | Doble del proveedor de identidad | Resolver identidad y emitir sesión | La sesión y los permisos no dependen del proveedor; cambiar `LOCAL` por un doble no altera el resultado. | D-06 / BR-171/176 |
| T-AUT-12 | Integración | Sin sesión | `POST /users` | 401/403; no existe autorregistro. | BR-175 |
| T-AUT-13 | Integración | Usuario desactivado con access token vigente | `GET /auth/me` | 401; el token deja de ser aceptado. | BR-169/BR-178 |
| T-AUT-14 | Integración | `almacen.test` | `POST /extinguishers/:id/condition` | 403; la condición no cambia. | D-27 / BR-167 |
| T-AUT-15 | Unitario | Contraseña de 11 caracteres | Crear/cambiar contraseña | 422; se exige mínimo 12. | D-06b / BR-179A |
| T-AUT-16 | Unitario | Contraseña común de la lista | Crear/cambiar contraseña | 422; se rechaza. | D-06b / BR-179B |
| T-AUT-17 | Integración | Contraseña de 12 caracteres sin símbolos | Crear/cambiar contraseña | 200; no se exige composición. | D-06b / BR-179A |
| T-AUT-18 | Integración | `ADMIN` resetea contraseña | Siguiente login del usuario | Acceso permitido y cambio obligatorio; auditoría sin contraseña. | D-06b / BR-179C |

### 4.2 Ubicaciones y catálogos

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-UBI-01 | Integración | Crear SEDE y luego un AREA hija | 201; dos niveles; relaciones correctas. | RF-UBI-01 / D-02 |
| T-UBI-02 | Integración | Crear código duplicado | El código lo genera el servidor; el cliente no puede enviarlo. | RF-UBI-01 / D-02 |
| T-UBI-03 | Integración | Asignar un área como padre de otra área | 422 `LOCATION_DEPTH`; sin cambios. | BR-027A |
| T-UBI-04 | Integración | Desactivar ubicación con activos | 409 o desactivación controlada; no deja activos apuntando a ubicación inactiva sin regla. | RF-UBI-04 |
| T-UBI-05 | Integración | Mover activo a ubicación inactiva | 422; sin cambios. | BR-025 |
| T-UBI-06 | Integración | Crear tipo/proveedor con código duplicado | 409. | RF-UBI-05/06 |
| T-UBI-07 | Integración | Enviar a proveedor inactivo | 422 `PROVIDER_INVALID`. | BR-026 |
| T-UBI-08 | Integración | Crear ALMACEN, TALLER o AREA sin `parentId` | 422; el padre es obligatorio. | BR-027B |
| T-UBI-09 | Integración | Crear SEDE con `parentId` | 422; la sede es raíz. | BR-027B |
| T-UBI-10 | Integración | Repetir nombre dentro de la misma sede | 409; sin cambios. | BR-027D |
| T-UBI-11 | Integración | Repetir nombre en sedes distintas | 201; se permite. | BR-027D |
| T-UBI-12 | Integración | Enviar o intentar cambiar `code` | 422 o campo ignorado; el código es generado e inmutable. | BR-027C |
| T-UBI-13 | Integración | Usar una SEDE como ubicación actual de un extintor | 422; solo almacén, taller o área alojan activos. | BR-027A |

### 4.3 Alta, ficha y código

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-EXT-01 | Integración | Alta válida en almacén | 201; `asset_code` generado; `INGRESO` secuencia 1; estado `EN_ALMACEN`; fechas objetivo creadas; auditoría. | RF-EXT-01/02, RF-MOV-01 |
| T-EXT-02 | Integración | Alta en área interna | 201; estado `ASIGNADO`; `INGRESO` a área. | BR-036 |
| T-EXT-03 | Integración | Dos altas concurrentes | Códigos distintos, sin colisión; ambas transacciones consistentes. | RF-EXT-02 |
| T-EXT-04 | Integración | Intentar editar `asset_code` | 422/409; el código no cambia. | BR-002 |
| T-EXT-05 | Integración | PATCH con `currentLocationId` | 422; la ubicación no cambia. | BR-030 |
| T-EXT-06 | Integración | PATCH de marca/modelo | 200; auditoría con antes/después; ubicación intacta. | RF-EXT-07 |
| T-EXT-07 | Integración | Cambiar condición técnica sin motivo | 422. | RF-EXT-08 |
| T-EXT-08 | Integración | Cambiar condición técnica con motivo y permiso | 200; auditoría; ubicación intacta. | RF-EXT-08 |
| T-EXT-09 | Unitario | Validar fechas imposibles | Rechazo o confirmación según regla; no se guarda una fecha futura de fabricación. | RF-EXT-04 |
| T-EXT-10 | Integración | Alta enviando `assetCode` | 422 o campo rechazado; el código lo genera el servidor (D-04). | BR-003 |
| T-EXT-11 | Unitario | Generación de código | Formato `EXT-000001`, padding correcto, sin reutilización. | RF-EXT-02 |
| T-EXT-12 | Integración | Búsqueda/filtros/paginación | Resultados correctos; filtros en servidor; no carga todo el inventario. | RF-EXT-06 |
| T-EXT-13 | Unitario | Enviar condición `EN_REVISION` o texto libre | 422; solo se aceptan los cuatro valores del enum (D-26). | BR-012A |
| T-EXT-14 | Integración | `SEGURIDAD` cambia condición sin documento | 200; auditoría con anterior/nuevo y motivo; la evidencia documental es opcional. | D-27 / BR-167A |
| T-EXT-15 | Integración | Alta en área con `NO_OPERATIVO` | 422 `CONDITION_NOT_ASSIGNABLE`; no se crea el activo. | D-26b / BR-014A |
| T-EXT-16 | Integración | Alta en almacén con `NO_OPERATIVO` | 201; estado `EN_ALMACEN`. | D-26b / BR-014B |
| T-EXT-17 | Integración | Alta en área con `OBSERVADO` | 201; se permite con advertencia. | D-26b / BR-014C |
| T-EXT-18 | Unitario | Tipo con `usefulLifeYears = 10` y fabricación 2015-01-01 | Fecha calculada `2025-01-01`. | D-12 / BR-107B |
| T-EXT-19 | Unitario | Tipo sin `usefulLifeYears` o activo sin `manufactureDate` | No se calcula fecha; no se inventa un periodo. | D-12 / BR-107B |
| T-EXT-20 | Integración | Fecha documentada 2028 y calculada 2025 | La categoría `EQUIPO` usa 2025 (la más temprana). | D-12 / BR-107C |
| T-EXT-21 | Integración | Cambiar `usefulLifeYears` de un tipo | Recalcula `EQUIPO` de sus equipos; auditoría; no toca otras categorías. | D-12 / BR-107E |

### 4.3b Carga inicial (D-24)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-IMP-01 | E2E | Dry-run de un CSV válido | 200; `dryRunToken` y reporte por fila; no crea extintores, movimientos ni consume códigos. | D-24 / RF-EXT-11 |
| T-IMP-02 | E2E | Confirmar el mismo archivo con el comprobante | 200; activo con código generado; `INGRESO` secuencia 1 con `CARGA_INICIAL`, `receivedBy` y `documentRef`; estado según destino. | D-24 / BR-051A / BR-036 |
| T-IMP-03 | E2E | Confirmar sin `dryRunToken` | 422; no se escribe nada. | D-24 |
| T-IMP-04 | E2E | Confirmar con un archivo distinto al del dry-run | 409 `IMPORT_DRY_RUN_INVALID`; sin escrituras. | D-24 |
| T-IMP-05 | E2E | Archivo mixto con filas válidas e inválidas | Solo se importan las válidas; las inválidas quedan `SKIPPED` sin efectos parciales. | D-24 |
| T-IMP-06 | E2E | Seriales duplicados en el archivo y ya registrados | Advertencias `SERIAL_DUPLICATE_IN_FILE` y `SERIAL_ALREADY_REGISTERED`; la carga no se bloquea (D-16). | D-16 / D-24 |
| T-IMP-07 | E2E | Carga en JSON a un área | 200; código generado; estado `ASIGNADO`. | D-19 / D-24 |
| T-IMP-08 | E2E | Dry-run con rol `CONSULTA` | 403; `ALMACEN` y `ADMIN` pueden previsualizar. | D-07 |
| T-IMP-09 | E2E | Repetir la confirmación con el mismo comprobante | 200 con filas `REPLAYED`; no se duplican activos. | D-24 |
| T-IMP-10 | E2E | Dry-run sin archivo adjunto | 422 `IMPORT_FILE_INVALID`. | D-24 |
| T-IMP-11 | Unitario | CSV con comillas, comillas escapadas, `;` y BOM | Se parsea correctamente; cabeceras inválidas rechazan el archivo. | D-19 |
| T-IMP-12 | Unitario | Comprobante de dry-run vencido, alterado o de otro secreto | Se rechaza; el mismo archivo y campos conservan la huella. | D-24 |
| T-IMP-13 | Unitario | Conciliación de tipo, sede y ubicación | `TYPE_NOT_FOUND`, `SEDE_INVALID_TYPE`, `LOCATION_NOT_IN_SEDE`, `CONDITION_NOT_ASSIGNABLE` y fechas inválidas se reportan por fila. | D-24 / D-26b |

> **Implementación (fase 2E):** T-IMP-01 a T-IMP-13 están cubiertos por `backend/test/extinguishers-import.e2e-spec.ts`, las pruebas unitarias de `import-file.spec.ts`, `import-token.spec.ts` e `import-validation.spec.ts`, y la interfaz de `/app/extintores/importar`: `extinguisher-import-page.spec.ts` (archivo obligatorio, límite de 5 MB, invalidación al cambiar datos, confirmación con el mismo comprobante, permiso y plantilla) y `extinguishers.api.spec.ts` (multipart de dry-run y confirmación). Además, `frontend/e2e/imports.spec.ts` recorre el flujo contra la API real: descarga la plantilla, previsualiza sin escribir datos, invalida la previsualización al cambiar un campo, confirma la carga y rechaza una cabecera desconocida.

### 4.4 QR y escaneo

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-QR-01 | Integración | Resolver `EXT-000001` autenticado | 200; ficha correcta. | RF-QR-01, RF-EXT-10 |
| T-QR-02 | Integración | Resolver código inexistente | 404; no crea activo. | RF-QR-05 |
| T-QR-03 | Integración | Resolver código de activo dado de baja | 200 con estado `DADO_DE_BAJA`; sin acciones ordinarias. | BR-144 |
| T-QR-04 | Integración | Resolver sin token | 401. | BR-142 |
| T-QR-05 | Integración | Superar rate limit de resolución | 429 con `Retry-After`. | BR-145 |
| T-QR-06 | E2E | Cámara denegada | Mensaje claro; ofrece entrada manual/lector; no bloquea la app. | RF-QR-01/03 |
| T-QR-07 | E2E | Lector USB escribe código + Enter | Resuelve ficha; no duplica por Enter repetido. | RF-QR-02 |
| T-QR-08 | E2E | Entrada manual válida | Resuelve ficha. | RF-QR-03 |
| T-QR-09 | Unitario | Inspeccionar payload QR | Solo código/URL estable; sin ubicación, fechas, nombres ni PII. | BR-140/141 |
| T-QR-10 | E2E | Lectura rápida/doble clic | Un solo movimiento/confirmación; idempotencia. | RF-QR-04 |

### 4.5 Movimientos

> **Implementación (fase 5, 2026-11-17):** los casos T-MOV-01 a T-MOV-42 se ejecutan en `backend/test/movements.e2e-spec.ts`. T-MOV-16/17 se cubren con un fallo simulado de auditoría que revierte la transacción completa; T-MOV-25/26/27 usan la condición `NO_OPERATIVO`.

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-MOV-01 | Integración | `SALIDA` desde almacén correcto | 201; estado `ASIGNADO`; origen/destino correctos; historial. | RF-MOV-02 |
| T-MOV-02 | Integración | `SALIDA` con origen incorrecto | 409 `ORIGIN_MISMATCH`; estado intacto. | RF-MOV-09 |
| T-MOV-03 | Integración | `SALIDA` a almacén | 422; usar `TRASLADO`/`RETORNO` según corresponda. | BR-064 |
| T-MOV-04 | Integración | `TRASLADO` área→área | 201; estado `ASIGNADO`. | RF-MOV-03 |
| T-MOV-05 | Integración | `TRASLADO` almacén→almacén | 201; estado `EN_ALMACEN`. | BR-065 |
| T-MOV-06 | Integración | `RETORNO_ALMACEN` desde área | 201; estado `EN_ALMACEN`. | RF-MOV-04 |
| T-MOV-07 | Integración | Movimiento sobre activo en mantenimiento | 409 `INVALID_TRANSITION`. | BR-032 |
| T-MOV-08 | Integración | Movimiento sobre activo dado de baja | 409 `ASSET_RETIRED`. | BR-033 |
| T-MOV-09 | Integración | Falta `received_by` en salida | 422; no se crea. | BR-050 |
| T-MOV-10 | Integración | Falta `reason` | 422. | BR-049 |
| T-MOV-11 | Integración | Fecha futura > 5 min | 422 `DATE_IN_FUTURE`. | BR-056 |
| T-MOV-12 | Integración | Fecha anterior al último movimiento | 422; se indica usar ajuste. | BR-055 |
| T-MOV-13 | Integración | Reintento con misma `Idempotency-Key` | Devuelve el mismo movimiento; no crea otro. | RF-MOV-13 |
| T-MOV-14 | Integración | Misma clave, payload distinto | 409 `IDEMPOTENCY_CONFLICT`. | BR-059 |
| T-MOV-15 | Integración | Dos salidas concurrentes del mismo activo | Una se confirma; la otra devuelve 409; secuencia única; estado coherente. | RF-MOV-14 |
| T-MOV-16 | Integración | Fallo simulado tras insertar movimiento | Rollback: no queda movimiento ni cambio de estado. | RF-MOV-10 |
| T-MOV-17 | Integración | Fallo simulado tras actualizar estado | Rollback: no queda cambio sin movimiento. | RF-MOV-10 |
| T-MOV-18 | Integración | Renombrar ubicación después de un movimiento | El historial conserva el snapshot; la ficha muestra el nombre actual. | BR-041 |
| T-MOV-19 | Integración | `AJUSTE` por `ALMACEN` | 403. | BR-071 |
| T-MOV-20 | Integración | `AJUSTE` por `ADMIN` con motivo/documento | 201; proyección corregida; original conservado. | RF-MOV-08 |
| T-MOV-21 | Integración | Baja válida | 201; `DADO_DE_BAJA`; colocación `NONE`; historial; excluido de operativos. | RF-MOV-07 |
| T-MOV-22 | Integración | Baja con orden activa | 409/422; no se permite por defecto. | BR-069 |
| T-MOV-23 | Integración | Movimiento posterior a baja | 409. | BR-054 |
| T-MOV-24 | Integración | Historial paginado/ordenado | Orden correcto por secuencia/fecha; sin huecos. | RF-MOV-11/15 |
| T-MOV-25 | Integración | Mover un equipo `NO_OPERATIVO` a un `AREA` | 422 `CONDITION_NOT_ASSIGNABLE`; sin cambios. | D-26b / BR-014A |
| T-MOV-26 | Integración | Mover un equipo `NO_OPERATIVO` a almacén o taller | 201; destino permitido. | D-26b / BR-014B |
| T-MOV-27 | Integración | Cambiar a `NO_OPERATIVO` un equipo `ASIGNADO` en área | 422; indica retirarlo primero a almacén o taller. | D-26b / BR-014D |
| T-MOV-28 | Integración | `BAJA` ejecutada por usuario con `extinguishers.retire` | 201 inmediato; no queda en estado pendiente ni requiere segundo usuario (D-08b). | D-08b / BR-165 |
| T-MOV-29 | Integración | `BAJA` sin `authorizedBy` o sin `documentRef` | 422; no se crea el movimiento. | D-08b / BR-165 |
| T-MOV-30 | Integración | `BAJA` por usuario sin `extinguishers.retire` | 403; no se crea el movimiento. | D-08b / BR-160 |
| T-MOV-31 | Integración | `AJUSTE` por `ADMIN` sin `documentRef` | 422; no se crea el movimiento. | D-08b / BR-071 |
| T-MOV-32 | Integración | Enviar un archivo o campo `attachments` en un movimiento | 422 por campo no permitido; no se almacena ningún archivo (D-13). | D-13 / BR-051C |
| T-MOV-33 | Integración | `documentRef` de más de 100 caracteres | 422; la referencia es textual y limitada (D-13). | D-13 / BR-051C |
| T-MOV-34 | Integración | Confirmar una selección múltiple de 5 activos con destinos válidos | Se crea una cabecera de lote y 5 movimientos individuales enlazados, cada uno con su `asset_sequence` y auditoría | D-25 / D-34 / BR-072A |
| T-MOV-35 | Integración | Lote donde 1 activo tiene origen distinto | Los otros 4 se confirman con la cabecera y ese devuelve `ORIGIN_MISMATCH`; no hay rollback de los confirmados | D-25 / D-34 / BR-072B |
| T-MOV-36 | Integración | Enviar `batchId` a `POST /extinguishers/:id/movements` | 422 por campo no permitido; el lote solo se crea con `POST /movement-batches` | D-34 / BR-072A |
| T-MOV-37 | Integración | `AJUSTE` reactiva una baja con `correctsMovementId` | 201; `EN_ALMACEN` o `ASIGNADO` según destino; `retiredAt` nulo; historial conservado | BR-072 |
| T-MOV-38 | Integración | Reactivar sin `correctsMovementId` o con un movimiento distinto de la `BAJA` | 422; no se crea el ajuste | BR-072 |
| T-MOV-39 | Integración | `AJUSTE` a una entidad externa | 201; colocación `EXTERNAL`; estado `EN_MANTENIMIENTO`; un movimiento ordinario posterior devuelve 409 | BR-052 / D-31 |
| T-MOV-40 | Integración | `AJUSTE` a la misma colocación actual | 422 `DESTINATION_INVALID` | BR-043 |
| T-MOV-41 | Integración | `TRASLADO` con destino `TALLER` | 422 `DESTINATION_INVALID`; el taller se usa en el flujo de mantenimiento | D-31 |
| T-MOV-42 | Integración | Falta `Idempotency-Key`, `CONSULTA` intenta crear un movimiento o consulta el historial | 422; 403 al crear; 200 al leer | BR-047 / BR-058 / D-07 |

### 4.6 Mantenimiento

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-MAN-01 | Integración | Enviar a mantenimiento | 201; orden `EN_PROVEEDOR`; movimiento; estado `EN_MANTENIMIENTO`; colocación externa. | RF-MAN-01 |
| T-MAN-02 | Integración | Segundo envío con orden activa | 409 `MAINTENANCE_ORDER_ACTIVE`. | RF-MAN-08 |
| T-MAN-03 | Integración | Enviar a proveedor inactivo | 422. | BR-026 |
| T-MAN-04 | Integración | Retorno sin servicio | 422 `MAINTENANCE_SERVICE_REQUIRED`; estado intacto. | RF-MAN-04 |
| T-MAN-05 | Integración | Servicio `RECARGA` con `next_due_date` | Actualiza solo `RECARGA`, no mantenimiento/prueba. | BR-087 |
| T-MAN-06 | Integración | Servicio sin `next_due_date` | Elimina la fecha objetivo de esa categoría; `SIN_FECHA_CONFIGURADA`. | BR-088 |
| T-MAN-07 | Integración | Servicio retroactivo anterior | No reemplaza la fecha objetivo vigente. | BR-111 |
| T-MAN-08 | Integración | Servicio posterior | Reemplaza la fecha objetivo. | BR-112 |
| T-MAN-09 | Integración | Retorno con servicio aprobado | Orden cerrada; movimiento de retorno; estado según destino; la condición no cambia por el resultado (D-10). | RF-MAN-05 |
| T-MAN-10 | Integración | Retorno con resultado `RECHAZADO` | Orden cerrada; historial; la condición no cambia automáticamente; el cambio exige D-27. | RF-MAN-05 / D-10 |
| T-MAN-11 | Integración | Retorno con proveedor distinto | 409; no cierra. | BR-067 |
| T-MAN-12 | Integración | Retorno antes del envío/servicio | 422. | BR-091 |
| T-MAN-13 | Integración | Servicio interno sin orden | 201; actualiza fechas; auditoría. | RF-MAN-03 |
| T-MAN-14 | Integración | Orden cerrada recibe servicio/retorno | 409. | RF-MAN-09 |
| T-MAN-15 | Unitario | El resultado del servicio no altera la condición | Tras un servicio aprobado o rechazado, la condición permanece; el cambio explícito sí queda auditado | RF-MAN-05 / BR-089 |
| T-MAN-16 | Unitario | Servicio a las 02:00 UTC (21:00 local) con próxima fecha al día siguiente local | `performed_on` es la fecha local correcta; `next_due_date` válida. | BR-113 |
| T-MAN-17 | Integración | Servicio con costo 150.00 y moneda `PEN` | Se guarda el costo; se muestra en la ficha y el detalle; no hay totales ni reporte financiero | D-29 / BR-095 |
| T-MAN-18 | Integración | Servicio con costo negativo o moneda de 2 letras | 422; no se crea el servicio | D-29 / BR-095 |
| T-MAN-19 | Integración | Servicio sin costo pero con moneda, o con costo y sin moneda | 422; costo y moneda son coherentes o ambos nulos | D-29 / BR-096 |
| T-MAN-20 | Integración | Consultar `/reports/maintenance` con costos registrados | Muestra el costo por servicio; no existe endpoint de totales ni exportación financiera | D-29 / BR-097 |
| T-MAN-21 | Integración | Corregir un servicio de una orden | 201; fila nueva con `corrects_id`; el original se conserva; orden, proveedor y ejecutor idénticos; auditoría con motivo | RF-MAN-09 / BR-085A |
| T-MAN-22 | Integración | Segunda corrección del mismo servicio / reintento idéntico | `409 CORRECTION_ALREADY_EXISTS` con otra clave; `200` con `Idempotent-Replay` al reintentar la misma | RF-MAN-09 / BR-085A |
| T-MAN-23 | Integración | Corregir cambiando el tipo de servicio | Recalcula la categoría anterior (puede desaparecer) y la nueva desde el último hecho vigente | BR-085A / BR-087 |
| T-MAN-24 | Integración | Corregir un servicio de una orden ya cerrada | 201 si el activo no está dado de baja; la orden no se reabre | RF-MAN-09 / BR-085A |
| T-MAN-25 | Integración | Corrección sin motivo válido o de un servicio inexistente | 422 `VALIDATION_ERROR` / 404 `MAINTENANCE_SERVICE_NOT_FOUND`; no se crea la fila | RF-MAN-09 / BR-085A |

> **Implementación (fase 6A):** T-MAN-01 a T-MAN-14, T-MAN-17 a T-MAN-19 y T-CON-02 están cubiertos por `backend/test/maintenance.e2e-spec.ts`; T-MAN-15 y T-MAN-16 por unitarios de `maintenance-policy` y `due-date-projection`. T-MAN-20 (reportes) se cubre en `backend/test/reports.e2e-spec.ts`.

> **Implementación (fase 6B):** T-INS-01 a T-INS-06, T-INS-09 y T-CON-04 están cubiertos por `backend/test/inspections.e2e-spec.ts`; T-INS-08 por `inspection-policy.spec.ts` (inspección a las 02:00 UTC = 21:00 del día anterior en Lima).

> **Implementación (fase 2D):** T-INS-07 y T-INS-10 a T-INS-13 están cubiertos por `backend/test/inspections.e2e-spec.ts`; T-MAN-21 a T-MAN-25 por `backend/test/maintenance.e2e-spec.ts`. Las páginas de corrección y las acciones de los detalles se cubren con `inspection-correction-page.spec.ts` y `maintenance-service-correction-page.spec.ts`. Además, `frontend/e2e/corrections.spec.ts` recorre ambos flujos contra la API real: corrige, verifica que el original no cambió, que la fila nueva lo referencia y que una segunda corrección se bloquea.

> **Regresión (instantes con milisegundos):** al interpretar `movedAt`/`performedAt` se confundía la fracción de segundo con el campo de segundos y se rechazaban instantes válidos cuando el segundo era `59` y había milisegundos. `instant.spec.ts` cubre `59.120`, `59.999`, sin fracción y con offset; las pruebas e2e se anclan al mayor valor entre `movedAt` del alta y `createdAt` para no depender de la latencia de la inserción.

### 4.7 Inspecciones

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-INS-01 | Integración | Inspección válida con próxima fecha | 201; fecha objetivo `INSPECCION` actualizada. | RF-INS-01/02 |
| T-INS-02 | Integración | Inspección sin próxima fecha | Fecha objetivo eliminada; `SIN_FECHA_CONFIGURADA`. | RF-INS-02 |
| T-INS-03 | Integración | Próxima fecha anterior a inspección | 422. | RF-INS-03 |
| T-INS-04 | Integración | Inspección no cambia condición | Condición intacta. | RF-INS-05 |
| T-INS-05 | Integración | Inspección por `ALMACEN` | 403. | RF-AUT-06 |
| T-INS-06 | Integración | Inspección retroactiva | No reemplaza una inspección posterior vigente. | BR-111 |
| T-INS-07 | Integración | Corrección (fase 2D) | 201; fila nueva con `corrects_id`; original conservado; proyección desde el último hecho vigente; auditoría con motivo. | RF-INS-06 / BR-105A |
| T-INS-08 | Unitario | Inspección a las 02:00 UTC (21:00 local) con próxima fecha al día siguiente local | `inspected_on` es la fecha local correcta; `next_due_date` válida. | BR-101 |
| T-INS-09 | Integración | Inspección con resultado `RECHAZADO` | La condición técnica **no** cambia; la ficha muestra el último resultado; el cambio exige la acción de D-27. | D-28 / BR-103 |
| T-INS-10 | Integración | Segunda corrección de la misma inspección / reintento idéntico | `409 CORRECTION_ALREADY_EXISTS` con otra clave; `200` con `Idempotent-Replay` al reintentar la misma. | RF-INS-06 / BR-105A |
| T-INS-11 | Integración | Corrección sin motivo válido | 422 `VALIDATION_ERROR`; no se crea la fila. | RF-INS-06 / BR-105A |
| T-INS-12 | Integración | Corregir una inspección anterior | No pisa la fecha vigente de una inspección posterior vigente. | BR-104 / BR-105A |
| T-INS-13 | Integración | Corregir una inspección inexistente | 404 `INSPECTION_NOT_FOUND`. | RF-INS-06 / BR-105A |

### 4.7b Adjuntos (fase 3)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-ATT-01 | Integración | Subir un PDF a una inspección y listarlo | 201 con autor, checksum y estado `ACTIVE`; auditoría `ATTACHMENT_ADDED`; `GET` devuelve el adjunto. | D-13 |
| T-ATT-02 | Integración | Descargar sin sesión y con `CONSULTA` | 401 sin sesión; 200 autenticado; `Content-Disposition`, `no-store` y contenido idéntico. | D-13 |
| T-ATT-03 | Integración | Permisos cruzados y aislamiento entre módulos | 403 al subir sin el permiso del módulo; un adjunto de inspección no se alcanza por la ruta de mantenimiento (404). | D-13 / D-07 |
| T-ATT-04 | Integración | Subir un GIF renombrado a `.pdf` | 422 `ATTACHMENT_TYPE_INVALID`; sin fila. | D-13 |
| T-ATT-05 | Integración | Subir un archivo vacío | 422 `VALIDATION_ERROR`; sin fila. | D-13 |
| T-ATT-06 | Integración | Subir más de 5 MB | 422 `ATTACHMENT_TOO_LARGE`; sin fila. | D-13 |
| T-ATT-07 | Integración | Subir el mismo contenido activo | 409 `ATTACHMENT_DUPLICATE`; sigue habiendo un solo adjunto. | D-13 |
| T-ATT-08 | Integración | Superar cinco adjuntos activos y anular uno | 409 `ATTACHMENT_LIMIT_REACHED`; anular libera un cupo y permite subir otro. | D-13 |
| T-ATT-09 | Integración | Anular con motivo | 200 `VOIDED` con autor, fecha y motivo; auditoría `ATTACHMENT_VOIDED`; el archivo sigue descargable; se puede volver a subir. | D-13 |
| T-ATT-10 | Integración | Motivo corto y doble anulación | 422 `VALIDATION_ERROR`; segunda anulación 409 `ATTACHMENT_ALREADY_VOIDED`. | D-13 |
| T-ATT-11 | Integración | Entidad o adjunto inexistente | 404 `INSPECTION_NOT_FOUND`, `ATTACHMENT_NOT_FOUND` o `MAINTENANCE_SERVICE_NOT_FOUND`. | D-13 |
| T-ATT-12 | Unitario | Detección por firma, tamaño, saneado y nombre UTF-8 | PDF/JPEG/PNG detectados; texto y vacío rechazados; ruta eliminada; nombre latin1→UTF-8 recuperado; máximo 5 MB. | D-13 |
| T-ATT-13 | Unitario | Claves de almacenamiento | Clave opaca con fecha; escritura atómica; lectura/borrado; salida de la raíz rechazada. | D-13 |
| T-ATT-14 | Unitario | Cliente y panel de adjuntos | Rutas por módulo, multipart, anulación, descarga con nombre; envío de los formularios por `submit` (FormsModule), límites, solo lectura, errores y confirmación. | D-13 |

> **Implementación (fase 3A/3B):** T-ATT-01 a T-ATT-11 están cubiertos por
> `backend/test/attachments.e2e-spec.ts`; T-ATT-12 y T-ATT-13 por
> `attachment-policy.spec.ts` y `attachment-storage.service.spec.ts`; T-ATT-14 por
> `attachments.api.spec.ts`, `attachment-panel.spec.ts` y
> `maintenance-service-attachments-page.spec.ts`. La página de detalle de
> inspección integra el mismo panel reutilizable.

### 4.7c Adjuntos de movimientos, incluida la baja (fase 4)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-ATT-15 | Integración | Subir un PDF a un movimiento y listarlo | 201 con `entityType = MOVEMENT`, autor y estado `ACTIVE`; clave `movement/...`; auditoría `ATTACHMENT_ADDED`; `GET` devuelve el adjunto. | D-13 / RF-MOV-16 |
| T-ATT-16 | Integración | Descargar sin sesión y con `CONSULTA` | 401 sin sesión; 200 autenticado; `Content-Disposition`, `no-store` y contenido idéntico. | D-13 / RF-MOV-18 |
| T-ATT-17 | Integración | Permisos y aislamiento | 403 al subir o anular sin `movements.create`; un adjunto de inspección no se alcanza por la ruta del movimiento (404); movimiento inexistente 404 `MOVEMENT_NOT_FOUND`. | D-13 / D-07 |
| T-ATT-18 | Integración | Duplicado y límite de cinco | 409 `ATTACHMENT_DUPLICATE` y 409 `ATTACHMENT_LIMIT_REACHED`; quedan cinco activos. | D-13 |
| T-ATT-19 | Integración | Adjuntar y anular el acta de una baja | 201 `MOVEMENT`; anulación 200 `VOIDED` con auditoría `ATTACHMENT_VOIDED`; el archivo sigue descargable. | D-13 / RF-MOV-07 |

> **Implementación (fase 4A/4B):** T-ATT-15 a T-ATT-19 están cubiertos por
> `backend/test/attachments.e2e-spec.ts`; el panel del detalle de movimiento se
> prueba en `movement-detail-page.spec.ts` y el flujo de navegador en
> `frontend/e2e/attachments.spec.ts`.

### 4.8 Alertas

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-ALE-01 | Unitario | Fecha ayer | `VENCIDO`. | RF-ALE-02 |
| T-ALE-02 | Unitario | Fecha hoy con umbral configurado | `POR_VENCER`. | BR-122 |
| T-ALE-03 | Unitario | Fecha dentro del umbral | `POR_VENCER`; días restantes correctos. | RF-ALE-02 |
| T-ALE-04 | Unitario | Fecha fuera del umbral | `VIGENTE`. | RF-ALE-02 |
| T-ALE-05 | Unitario | Sin umbral configurado | Hoy y futura → `VIGENTE`; no se genera `POR_VENCER`; no se inventa periodo. | D-11 / BR-125 |
| T-ALE-06 | Integración | Activo sin fecha documentada | `SIN_FECHA_CONFIGURADA`; no se inventa fecha. | RF-ALE-08 |
| T-ALE-07 | Integración | Activo dado de baja | Excluido por defecto; incluido con filtro explícito. | RF-ALE-05 |
| T-ALE-08 | Integración | Categoría deshabilitada | No aparece en alertas operativas. | BR-130 |
| T-ALE-09 | Integración | Repetir consulta de alertas | Mismos resultados; no se duplican filas. | RF-ALE-06 |
| T-ALE-10 | Unitario | Borde de zona horaria | El cálculo usa `America/Lima`; no cambia por UTC del servidor. | RNF/BR-109 |
| T-ALE-11 | Integración | Cambiar umbral | Reclasifica; no cambia fechas fuente; auditoría. | RF-ALE-03 |
| T-ALE-12 | Integración | Umbral negativo | 422. | BR-129 |
| T-ALE-13 | Unitario | `EQUIPO` con documentada y calculada | Se usa la más temprana; el estado se calcula sobre esa fecha. | D-12 / BR-107C |
| T-ALE-14 | Integración | `EQUIPO` solo con calculada | Alerta correcta desde `manufactureDate + usefulLifeYears`. | D-12 / BR-107B |
| T-ALE-15 | Integración | `EQUIPO` sin documentada ni calculable | `SIN_FECHA_CONFIGURADA`; no se inventa fecha. | D-12 / RF-ALE-08 |
| T-ALE-16 | Integración | Inspección/servicio sin `nextDueDate` | La categoría queda `SIN_FECHA_CONFIGURADA`; el servidor no calcula un intervalo. | D-11 / BR-108A |
| T-ALE-17 | Integración | Instalación sin umbrales sembrados | `alert_settings.days_before` nulo; no aparecen `POR_VENCER`. | D-11 / BR-125A |
| T-ALE-18 | Integración | Consultar alertas con cualquier rol que tenga `alerts.read` | Las alertas se ven en la app; el envío de correo es independiente y no altera el cálculo. | D-20 / D-33 / BR-131A |
| T-ALE-19 | Integración | Buscar endpoint de suscripción individual | 404; la fase 5 no crea suscripciones ni listas externas (los endpoints de administración están bajo `/notifications/email`). | D-20 / D-33 / BR-131A |
| T-ALE-20 | Integración | Paginar y ordenar alertas | El servidor pagina y ordena; filtros inválidos responden 422. | RF-ALE-06 |
| T-ALE-21 | Integración | Orden abierta con retorno previsto vencido | Fila `RETORNO_MANTENIMIENTO` con `expectedReturnDate`, `VENCIDO` y `sourceType = MAINTENANCE_ORDER`. | RF-MAN-07 |
| T-ALE-22 | Integración | Umbral de retorno y categoría deshabilitada | Reclasifica a `POR_VENCER` sin cambiar la fecha de la orden; al deshabilitar desaparece. | D-11 / BR-130 |
| T-ALE-23 | Integración | Orden sin fecha prevista o cerrada | No genera alerta de retorno. | RF-MAN-07 |
| T-ALE-24 | Integración | Configuración de retorno sin fila | Se expone habilitada y sin umbral, como las demás categorías. | D-11 / BR-125A |

### 4.8b Notificaciones por correo (fase 5)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-MAIL-01 | Unitario | Configuración sin fila | Valores efectivos: 07:00, `VENCIDO`/`POR_VENCER`, desactivada; no se inventa hora. | D-20 / S-5-2 |
| T-MAIL-02 | Unitario | Construir digest con activos repetidos | Un ítem por `assetCode + categoría + estado`; total correcto. | S-5-1 |
| T-MAIL-03 | Unitario | Plantilla texto y HTML | Incluye código, categoría, fecha, estado y enlace; no incluye serie, documento, ubicación ni tercero. | D-20 / S-5-4 |
| T-MAIL-04 | Unitario | Digest con más de 200 ítems | Se detallan 200 y se informa el total restante. | S-5-4 |
| T-MAIL-05 | Integración | Destinatarios | Solo usuarios activos con `alerts.read` y correo; se excluyen inactivos, sin permiso y sin correo. | D-33 |
| T-MAIL-06 | Integración | Ejecutar dos veces el mismo día | La clave única evita duplicados; no se envía dos veces al mismo destinatario. | S-5-1 |
| T-MAIL-07 | Integración | Configuración desactivada | No genera outbox ni envía; `POST /run` responde conflicto controlado. | D-20 |
| T-MAIL-08 | Integración | Sin destinatarios | La ejecución termina `NO_RECIPIENTS`, sin error 500 ni filas de outbox. | D-33 |
| T-MAIL-09 | Integración | Sin alertas | La ejecución termina `NO_ALERTS`; no envía correo vacío. | D-20 |
| T-MAIL-10 | Integración | Envío de prueba | Llega solo al correo del actor; sin `alerts.settings` responde 403. | D-33 / S-5-3 |
| T-MAIL-11 | Integración | Fallo del transporte | Incrementa intentos, conserva la fila y registra error acotado; no expone secretos ni cuerpo. | S-5-3 / S-5-6 |
| T-MAIL-12 | Integración | Cambiar configuración y consultar outbox | Cambio auditado, sin cuerpo; la cola se pagina y filtra por fecha/estado. | S-5-6 |
| T-MAIL-13 | Unitario | Hora local y borde de medianoche | La ejecución usa `America/Lima`; no depende de UTC del servidor. | D-15 / S-5-2 |
| T-MAIL-14 | E2E navegador | Activar, guardar, enviar prueba y ejecutar | La pantalla refleja el resultado y la cola sin exponer datos sensibles. | D-20 / D-33 |
| T-MAIL-15 | Integración | Validar la configuración | Rechaza `sendHour=24` y `sendMinute=60` sin guardar cambios. | D-20 / S-5-2 |

### 4.8c Captura de fotos desde cámara (fase 6)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-CAM-01 | Unitario | Consultar soporte de cámara | Sin `getUserMedia` o con contexto inseguro devuelve `false`; con ambos devuelve `true`. | S-6-1 |
| T-CAM-02 | Unitario | Iniciar cámara | Pide `facingMode` trasero y `audio: false`; permiso denegado → `denied`; sin dispositivo u ocupada → `unavailable`. | S-6-1 |
| T-CAM-03 | Unitario | Detener la pista | Detiene todas las pistas; `null` y una segunda llamada no fallan. | S-6-1 |
| T-CAM-04 | Unitario | Codificar el fotograma | Lado mayor 1600 px, tipo `image/jpeg`, nombre `foto-AAAAMMDD-HHmmss.jpg`; una imagen menor no se amplía. | S-6-2 / S-6-4 |
| T-CAM-05 | Unitario | Fotograma que supera 5 MB | Baja la calidad y luego la escala hasta caber; si ninguna combinación cabe, responde `tooLarge`. | S-6-2 |
| T-CAM-06 | Componente | Panel sin soporte o con permiso denegado | La acción **Tomar foto** se oculta sin soporte; con denegación muestra el error y mantiene el selector de archivos. | S-6-1 |
| T-CAM-07 | Componente | Capturar, previsualizar y subir | La foto queda seleccionada, se previsualiza, se sube por el endpoint de adjuntos y la cámara se detiene. | S-6-2 / D-13 |
| T-CAM-08 | Componente | Cancelar o destruir el panel | No queda ninguna pista activa; no se solicita la cámara al cargar. | S-6-1 |
| T-CAM-09 | E2E navegador | Capturar con cámara simulada, subir y verificar | El adjunto queda `image/jpeg` activo con nombre generado; axe sin infracciones y el flujo existente sigue pasando. | S-6-2 / D-13 |

### 4.8d Lotes de movimiento (fase 7)

> **Implementación (fase 7, 2026-12-15):** T-BATCH-01 a T-BATCH-08 se ejecutan
> en `backend/test/movement-batches.e2e-spec.ts`. La interfaz se cubre con
> `frontend/e2e/movement-batches.spec.ts` y con el flujo masivo de
> `frontend/e2e/extinguishers.spec.ts`.

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-BATCH-01 | Integración | Crear un lote `SALIDA` con dos activos y documento único | 201; cabecera `LOTE-000001` con `itemCount = 2`; cada movimiento enlazado conserva origen, secuencia y documento | D-34 / BR-072A |
| T-BATCH-02 | Integración | Un activo con origen distinto dentro del lote | Los válidos se confirman; el inválido devuelve `ORIGIN_MISMATCH`; no hay rollback de los confirmados | D-25 / D-34 / BR-072B |
| T-BATCH-03 | Integración | Ningún activo válido en el lote | 422 con el error por ítem; no se crea cabecera ni movimientos | D-34 |
| T-BATCH-04 | Integración | Activos repetidos o `documentRef` ausente/fuera de 1–100 | 422; no se escribe nada | S-7-1 / D-34 |
| T-BATCH-05 | Integración | Crear sin `movements.create` y leer sin sesión/permiso | 403 al crear sin permiso; 401 al leer sin sesión; 200 al leer con `movements.read` | D-34 / D-07 |
| T-BATCH-06 | Integración | Reintento idéntico con la misma `Idempotency-Key` | 200 con `Idempotent-Replay`; misma cabecera y movimientos sin duplicar; 409 si se reutiliza la clave con otro payload | S-7-4 |
| T-BATCH-07 | Integración | Consultar el detalle y filtrar el listado por código/tipo/fecha | El detalle incluye la cabecera y los movimientos; el listado aplica filtros y paginación del servidor | RF-MOV-21 |
| T-BATCH-08 | Integración | Lote `RETORNO_ALMACEN` con activos de almacenes distintos | 201; varios orígenes válidos; `requestedBy` se omite; la cabecera no lo conserva | S-7-2 / D-34 |
| T-BATCH-09 | E2E navegador | Registrar un lote desde la selección múltiple y abrir su detalle | Un solo envío; se muestra el código `LOTE-`; el detalle enlaza cada movimiento; axe sin infracciones | D-34 |
| T-BATCH-10 | E2E navegador | Abrir un movimiento enlazado y volver al lote | El detalle del movimiento muestra el lote y navega a la cabecera | D-34 |

### 4.9 Dashboard, reportes y auditoría

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-DASH-01 | Integración | Consultar resumen | Conteos coinciden con datos; bajas excluidas. | RF-DASH-01..04 |
| T-REP-01 | Integración | Inventario por ubicación/estado | Totales y filas consistentes; paginación. | RF-REP-01 |
| T-REP-02 | Integración | Movimientos por periodo/tipo | Filtros y totales correctos. | RF-REP-02 |
| T-REP-03 | Integración | Exportar CSV con permiso | Archivo válido; sin datos de más; sin permiso 403. | RF-REP-06 / D-19 |
| T-REP-04 | Integración | Exportar sin `reports.export` | 403; no se genera archivo. | RF-REP-06 / D-19 |
| T-REP-05 | Integración | Exportar PDF con permiso | 200; `application/pdf`; archivo `%PDF-`; mismos filtros; sin persistencia. | RF-REP-06 / D-19 |
| T-REP-05b | Integración | Solicitar formato no soportado o tipo desconocido | `docx` u otro formato → 422 `VALIDATION_ERROR`; `pdf/export` y `excel/export` → 404. | RF-REP-05 / D-19 |
| T-REP-05c | Unitaria | PDF por encima de 5 000 filas | `pdfRowLimitExceeded` detecta el borde; el servicio rechaza con `rows` y `limit` y sugiere CSV o Excel. | RF-REP-06 / D-19 |
| T-REP-05d | Integración | Exportar Excel con permiso | 200; `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`; archivo `PK`; hoja con cabecera, autofiltro y fechas/números tipados; sin persistencia. | RF-REP-06 / D-19 |
| T-REP-05e | Unitaria | Límite de Excel | `xlsxRowLimitExceeded` detecta el borde de 100 000 filas. | RF-REP-06 / D-19 |
| T-AUD-01 | Integración | Alta/edición/movimiento | Auditoría con actor, entidad, antes/después, request ID. | RF-AUD-01..03 |
| T-AUD-02 | Integración | Intentar editar/borrar auditoría | No existe endpoint; DB restringe; 404/405. | RF-AUD-04 |
| T-AUD-03 | Integración | Revisar auditoría | No contiene contraseñas, tokens ni secretos. | BR-182 |
| T-AUD-04 | Integración | Buscar job de purga, archivo o anonimización | No existe; el MVP conserva todo el historial y la auditoría. | D-21 / BR-186 |
| T-AUD-05 | Integración | Consultar movimientos antiguos | Siguen disponibles sin recortes por antigüedad. | D-21 / BR-186 |

---

### 4.10 Casos añadidos por las decisiones aprobadas (2026-11-10)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-ENTRY-01 | Integración | Alta directa en área con `entrySource` y motivo | Estado `ASIGNADO`; `INGRESO` con `entry_source`; sin movimiento de paso por almacén | D-03 / BR-037 |
| T-ENTRY-02 | Unit/Integración | Alta sin `entrySource` | 422; no se crea activo ni movimiento | D-03 / BR-037A |
| T-ENTRY-03 | Integración | Alta en almacén con `COMPRA_CENTRAL` | Estado `EN_ALMACEN`; historial inicia en almacén | D-03 / BR-036 |
| T-ENTRY-04 | Integración | Alta con `assetCode` en el cuerpo | 422 o campo ignorado explícitamente; el código lo genera el servidor | D-04 |
| T-SAL-01 | Integración | Salida a sede | Ubicación actual = destino; sin estado `EN_TRANSITO`; receptor y documento registrados | D-09 / BR-064A |
| T-MNT-01 | Integración | Envío a taller interno | `EN_MANTENIMIENTO` con colocación `INTERNAL` en `TALLER`; sin `documentRef` obligatorio | D-31 / BR-022A |
| T-MNT-02 | Integración | Envío a proveedor externo sin `documentRef` | 422 | D-18 / BR-051 |
| T-MNT-03 | Integración | Retorno con resultado `APROBADO` | La condición técnica **no** cambia; queda evidencia del servicio | D-10 / BR-089 |
| T-COND-01 | Integración | Cambio de condición sin motivo o sin permiso | 422 / 403; con permiso y motivo, auditoría | BR-167 |
| T-SER-01 | Integración | Alta con serial duplicado | Se acepta; se devuelve advertencia y aparece en reporte de duplicados | D-16 |
| T-QR-01 | Unit | Generar payload de etiqueta | Solo `asset_code`; sin URL, ubicación, fechas ni PII | D-05 / BR-140 |

### 4.11 Operación sin conexión (D-14)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-OFF-01 | E2E | Abrir la app sin red tras una sincronización previa | Se consultan fichas y ubicaciones del alcance; no hay error de red | RF-OFF-01 |
| T-OFF-02 | E2E | Preparar un movimiento sin red | Se guarda como borrador marcado “pendiente”; ubicación y estado no cambian en el servidor | RF-OFF-02 / BR-188 |
| T-OFF-03 | Integración | Sincronizar un borrador válido | Se confirma el movimiento, se actualiza la proyección y se audita con `captureMode = OFFLINE` | RF-OFF-03 / BR-189 |
| T-OFF-04 | Integración | Sincronizar con origen ya modificado | Rechazo `ORIGIN_MISMATCH`, sin cambios parciales; queda como conflicto | RF-OFF-04 / BR-189 |
| T-OFF-05 | Integración | Reenviar el mismo `clientUuid` | `DUPLICATE`; no se duplica el movimiento ni la inspección | RF-OFF-05 / BR-190 |
| T-OFF-06 | Integración | Enviar borrador de `BAJA`, `AJUSTE` o cambio de condición | `422 OFFLINE_NOT_ALLOWED`; no se crea nada | RF-OFF-06 / BR-191 |
| T-OFF-07 | Unit/E2E | Superar 7 días sin sincronizar | Se bloquean nuevas escrituras; la lectura sigue disponible; el servidor rechaza `SYNC_WINDOW_EXPIRED` | RF-OFF-07 / BR-192 |
| T-OFF-08 | Integración | Sincronizar con permiso revocado | `PERMISSION_REVOKED`; no se confirma el borrador | RF-OFF-04 |
| T-OFF-09 | Integración | Sincronizar con dispositivo inactivo | `DEVICE_INACTIVE`; no se confirma nada | RF-OFF-08 |
| T-OFF-10 | Unit | Inspeccionar el almacenamiento local | Datos cifrados; no hay texto plano de fichas ni responsables | BR-194 |
| T-OFF-11 | E2E | Cerrar sesión con borradores pendientes | Se advierte antes de borrar; tras confirmar, no quedan datos locales | BR-194 |
| T-OFF-12 | Integración | Reloj del dispositivo adelantado o atrasado | Se guardan ambos tiempos; la auditoría advierte la diferencia sin alterar `syncedAt` | RF-OFF-08 / BR-193 |

### 4.11a Base de sincronización (fase 11A)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-SYNC-01 | Integración | Alta de dispositivo con `devices.manage` | Código `DIS-\d{6}` generado; asignación al usuario; auditoría `DEVICE_CREATED` | RF-OFF-08 |
| T-SYNC-02 | Integración | Alta o listado sin `devices.manage` | 403; no se crea ni expone nada | RF-OFF-08 |
| T-SYNC-03 | Integración | Asignar un dispositivo a un usuario inactivo | 422 `VALIDATION_ERROR`; no se crea | RF-OFF-08 |
| T-SYNC-04 | Integración | Consultar dispositivos propios y ajenos | `mine` solo devuelve los propios; el alcance ajeno responde 404 | RF-OFF-08 |
| T-SYNC-05 | Integración | Descargar el alcance con dispositivo activo | Incluye ubicaciones, catálogos y fichas; actualiza `lastSyncAt` | RF-OFF-01 |
| T-SYNC-06 | Integración | Consultar el estado | No renueva la ventana; `canSync` refleja el estado | RF-OFF-01 |
| T-SYNC-07 | Integración | Descargar con dispositivo inactivo | 409 `DEVICE_INACTIVE`; `status` devuelve `canSync = false` | RF-OFF-08 |
| T-SYNC-08 | Integración | Descargar con ventana vencida | 409 `SYNC_WINDOW_EXPIRED`; `status` devuelve `canSync = false` | RF-OFF-07 |
| T-SYNC-09 | Integración | `devices.manage` consulta el alcance de otro usuario | Permitido; el usuario común no puede | RF-OFF-08 |
| T-SYNC-10 | Integración | Filtrar dispositivos por estado y texto | Solo devuelve coincidencias, con paginación de servidor | RF-OFF-08 |

### 4.11b Confirmación de borradores (fase 11B)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-OFF-03 | Integración | Sincronizar un movimiento, una inspección y un envío/retorno de mantenimiento válidos | Se confirman, actualizan la proyección y se auditan con `captureMode = OFFLINE`, `deviceId`, `syncedAt` y `clientUuid` | RF-OFF-03 / BR-189 |
| T-OFF-04 | Integración | Sincronizar con origen ya modificado | `ORIGIN_MISMATCH`; no hay cambios parciales | RF-OFF-04 / BR-189 |
| T-OFF-05 | Integración | Reenviar el mismo `clientUuid` con el mismo payload | `DUPLICATE`; no se duplica el hecho | RF-OFF-05 / BR-190 |
| T-OFF-05b | Integración | Reenviar el mismo `clientUuid` con payload distinto | `RULE_VIOLATION`; no se reescribe el hecho | S-11-6 |
| T-OFF-06 | Integración | Enviar `BAJA`, `AJUSTE` o cambio de condición | `422 OFFLINE_NOT_ALLOWED`; no se crea nada | RF-OFF-06 / BR-191 |
| T-OFF-07 | Integración | Sincronizar fuera de la ventana de 7 días | Todos los ítems `SYNC_WINDOW_EXPIRED`; no se escribe | RF-OFF-07 / BR-192 |
| T-OFF-08 | Integración | Sincronizar con permiso revocado | `PERMISSION_REVOKED`; el ítem no se confirma | RF-OFF-04 |
| T-OFF-09 | Integración | Sincronizar con dispositivo inactivo | Todos los ítems `DEVICE_INACTIVE`; no se confirma nada | RF-OFF-08 |
| T-OFF-12 | Integración | Reloj del dispositivo adelantado o atrasado | Se guardan ambos tiempos; la auditoría advierte la diferencia sin alterar `syncedAt` | RF-OFF-08 / BR-193 |
| T-OFF-13 | Integración | Lote con un ítem válido y otro rechazado | El válido se confirma y el inválido se rechaza; cada ítem es independiente | RF-OFF-03 / BR-188 |

### 4.11c PWA y lectura cifrada (fase 11C)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-SYNC-11 | Unitaria | Elegir dispositivo y consultar estado | Se lista el dispositivo asignado, se muestra la ventana de 7 días y la última sincronización | RF-OFF-01 |
| T-SYNC-12 | Unitaria | Descargar el alcance | Se guarda el sobre cifrado para el usuario y se refresca la ventana mostrada | RF-OFF-01 / BR-194 |
| T-OFF-01b | Unitaria | Abrir sin red con copia vigente | Se muestran fichas, ubicación, estado y condición; aparece el aviso de modo offline | RF-OFF-01 |
| T-OFF-10b | Unitaria | Buscar en la copia local | Filtra por código, tipo o ubicación sin llamar al servidor; limita el número de filas pintadas | RF-OFF-01 |
| T-OFF-07b | Unitaria | Copia local fuera de la ventana de 7 días | Se oculta la lectura, se avisa del vencimiento y se bloquea la descarga | RF-OFF-07 / BR-192 |
| T-OFF-10c | Unitaria | Revisar el almacenamiento local | El alcance y los borradores son sobres AES-GCM; no hay texto plano de fichas | BR-194 |
| T-OFF-11b | Unitaria | Cerrar sesión | Se eliminan alcance, borradores y clave del usuario; los de otro usuario permanecen | BR-194 |

### 4.11d Captura de borradores y conflictos (fase 11D)

| ID | Nivel | Acción | Resultado esperado | Regla |
|---|---|---|---|---|
| T-OFF-02b | Unitaria | Guardar un borrador desde movimiento, inspección, envío o retorno de mantenimiento | Se persiste cifrado con `clientUuid`; no se llama al servidor y se muestra la confirmación | RF-OFF-02 / BR-188 |
| T-OFF-01c | Unitaria | Abrir un formulario con la red caída y copia vigente | Carga ficha, ubicaciones y contrapartes de la copia local y muestra el aviso de modo offline | RF-OFF-01 |
| T-OFF-04b | Unitaria | Sincronizar un borrador que el servidor rechaza | La cola lo deja `CONFLICT` con código y mensaje; se conserva para reintento o descarte | RF-OFF-04 / BR-189 |
| T-OFF-04c | Unitaria | Fallo de red durante la sincronización | Los borradores vuelven a `PENDING`; no se pierden ni se marcan como enviados | RF-OFF-03 / BR-188 |
| T-OFF-05c | Unitaria | Sincronizar un borrador confirmado o duplicado | Se elimina de la cola local; no se reenvía | RF-OFF-05 / BR-190 |
| T-OFF-07c | Unitaria | Guardar un borrador con la ventana vencida | Se rechaza el guardado local con mensaje de ventana; no se crea el registro | RF-OFF-07 / BR-192 |
| T-OFF-10d | Unitaria | Guardar sin copia local, con dispositivo inactivo o sin permiso | Se rechaza con el mensaje correspondiente; no se escribe el borrador | RF-OFF-08 / BR-194 |
| T-OFF-11c | Unitaria | Cerrar sesión con borradores pendientes | Se advierte la cantidad; al confirmar se limpian alcance, borradores y clave aunque falle la API | BR-194 |

### 4.12 Contrato OpenAPI (fase 12E)

| ID | Nivel | Acción | Resultado esperado | Referencia |
|---|---|---|---|---|
| T-API-CONTRACT-01 | Contrato | Generar el documento y compararlo con `docs/api/openapi.yaml` | OpenAPI 3 con título/versión; 12 rutas críticas; cada operación con respuestas; Bearer y ≥20 esquemas; mismas rutas que el YAML versionado | `backend/test/openapi.e2e-spec.ts` |
| T-API-CONTRACT-02 | Contrato | Alterar una ruta del YAML versionado y repetir la prueba | La prueba falla y detecta la desincronización (verificado manualmente el 2026-12-07) | `docs/api/openapi.yaml` |

---

## 5. Pruebas de transacción y concurrencia (detalle)

### 5.1 Fallo atómico

**Método:** inyectar un fallo controlado en el paso posterior a la inserción del movimiento (por ejemplo, un mock del servicio de auditoría o una restricción temporal) y verificar:

- `movements` no tiene la fila.
- `extinguishers` conserva estado/colocación/versión anteriores.
- `maintenance_orders` no quedó creada.
- `due_dates` no cambió.
- No hay auditoría de una operación inexistente.

Repetir para fallo después de actualizar el extintor y antes de insertar la auditoría.

### 5.2 Concurrencia

| ID | Escenario | Resultado esperado |
|---|---|---|
| T-CON-01 | Dos `SALIDA` simultáneas del mismo activo | Una 201; una 409; una sola fila; secuencia sin duplicado. |
| T-CON-02 | Dos envíos a mantenimiento simultáneos | Una orden activa; la otra 409; sin doble movimiento. |
| T-CON-03 | Dos altas simultáneas | Códigos distintos; sin colisión; contador correcto. |
| T-CON-04 | Dos inspecciones simultáneas | Ambas se registran; la proyección usa la fecha/creación posterior; sin corrupción. |
| T-CON-05 | Reintento idempotente simultáneo | Una operación; ambas respuestas coherentes. |
| T-CON-06 | Deadlock transitorio | Reintento limitado; no duplica; error controlado si persiste. |

### 5.3 Verificación de invariantes

Después de cada operación, ejecutar consultas de verificación:

- `EN_ALMACEN` ⇒ ubicación tipo `ALMACEN`.
- `ASIGNADO` ⇒ ubicación tipo `AREA`.
- `EN_MANTENIMIENTO` interno ⇒ ubicación tipo `TALLER`.
- Una `SEDE` no puede ser ubicación actual de un extintor.
- `ASIGNADO` ⇒ `technical_condition <> 'NO_OPERATIVO'` (D-26b).
- `EN_MANTENIMIENTO` ⇒ contraparte externa + orden activa.
- `DADO_DE_BAJA` ⇒ `placement_type='NONE'`, FKs nulas, `retired_at` no nulo.
- Secuencia de movimientos sin huecos.
- Una sola orden activa por activo.
- `due_dates` sin duplicados por activo/categoría.

### 5.4 Idempotencia

| ID | Escenario | Resultado esperado |
|---|---|---|
| T-IDM-01 | Reintento de alta con la misma clave | Misma ficha, mismo `INGRESO`; no se duplica. |
| T-IDM-02 | Alta con misma clave y payload distinto | 409; no se crea nada. |
| T-IDM-03 | Reintento de inspección con la misma clave | Una sola inspección; misma fecha objetivo. |
| T-IDM-04 | Reintento de servicio con la misma clave | Un solo servicio; sin duplicar fechas. |
| T-IDM-05 | Reintento de envío/retorno de mantenimiento | Una sola orden/movimiento; respuesta coherente. |
| T-IDM-06 | Fallo de transacción con clave registrada | El registro se revierte; la clave puede reutilizarse. |

---

## 6. Pruebas de seguridad

| ID | Prueba | Resultado esperado |
|---|---|---|
| T-SEC-01 | Invocar endpoints sin token | 401. |
| T-SEC-02 | Invocar con token de rol sin permiso | 403; sin efectos. |
| T-SEC-03 | Enviar `createdBy`, `currentLocationId`, `logisticsStatus` en DTO | 422; no se aplican. |
| T-SEC-04 | Inyección SQL en búsqueda/filtros | Prisma parametriza; no se ejecuta SQL; sin error interno. |
| T-SEC-05 | XSS en nombre/notas | Se escapa en UI; no ejecuta script. |
| T-SEC-06 | Fuerza bruta de login | Rate limit 429; no bloqueo permanente por defecto. |
| T-SEC-07 | Reutilización de refresh | 401; familia revocada. |
| T-SEC-08 | CORS desde origen no permitido | Bloqueado. |
| T-SEC-09 | Error interno | Respuesta genérica con request ID; sin stack/SQL. |
| T-SEC-10 | Access token en `localStorage` | Revisión de frontend: no se usa; memoria/refresh cookie. |
| T-SEC-11 | Contraseña en logs/auditoría | No aparece. |
| T-SEC-12 | Enumeración de correos | Login no revela existencia. |
| T-SEC-13 | CSRF en refresh | `SameSite=Strict` + validación de origen; no acepta peticiones cruzadas. |
| T-SEC-14 | Fuerza bruta de códigos QR | Rate limit; no revela datos sin autenticación. |
| T-SEC-15 | Dependencias vulnerables | `npm audit` sin críticos/altos abiertos o con excepción documentada. |
| T-SEC-16 | Acceso por HTTP sin TLS en producción | Redirección a HTTPS o rechazo; HSTS activo; la cámara no se ofrece en contexto inseguro (D-23). |
| T-SEC-17 | Intento de conexión directa a MySQL desde Internet | Puerto no expuesto; solo accesible por red privada o túnel cifrado (D-23). |

### 6.1 Cobertura implementada (fase 12B)

| ID | Archivo / prueba |
|---|---|
| T-SEC-01 | `backend/test/rbac.e2e-spec.ts` — 401 con contrato de error y `requestId`. |
| T-SEC-02 | `rbac.e2e-spec.ts` y `frontend/e2e/permissions.spec.ts` — 403 sin efectos. |
| T-SEC-03 | `backend/test/extinguishers.e2e-spec.ts` (T-SEC-03) — 422 y ningún alta. |
| T-SEC-04 | `extinguishers.e2e-spec.ts` (T-SEC-04) — la inyección se busca como texto. |
| T-SEC-05 | `frontend/.../extinguisher-detail-page.spec.ts` (T-SEC-05) — HTML escapado. |
| T-SEC-06 | `backend/test/auth.e2e-spec.ts` (T-AUT-08) — 429 y `Retry-After`. |
| T-SEC-07 | `auth.e2e-spec.ts` (T-AUT-04/05) — rotación y revocación de familia. |
| T-SEC-08 | `backend/test/security.e2e-spec.ts` (T-SEC-08) — CORS por origen exacto. |
| T-SEC-09 | `movements.e2e-spec.ts` y `extinguishers-rollback.e2e-spec.ts` — error genérico. |
| T-SEC-10 | `frontend/.../auth.service.spec.ts` — token solo en memoria. |
| T-SEC-11 | `rbac.e2e-spec.ts` y `auth.e2e-spec.ts` — sin contraseñas en auditoría. |
| T-SEC-12 | `auth.e2e-spec.ts` (T-AUT-02/03) — mensaje genérico. |
| T-SEC-13 | `auth.e2e-spec.ts` (T-SEC-13) — origen no confiable rechazado. |
| T-SEC-14 | `extinguishers.e2e-spec.ts` (T-QR-05) — 429 y sesión obligatoria. |
| T-SEC-15 | `npm audit --omit=dev`; excepción de Prisma en `docs/seguridad.md`. |
| T-SEC-16 | `backend/src/app-setup.spec.ts` — redirección, HSTS y CSP. |
| T-SEC-17 | `docker-compose.yml` (MySQL en `127.0.0.1`) y D-23. |

La configuración HTTP se centraliza en `backend/src/app-setup.ts`, de modo que
las pruebas E2E usan las mismas cabeceras, CORS y validación que `main.ts`.

---

## 7. Pruebas de rendimiento

| ID | Escenario | Objetivo |
|---|---|---|
| T-PER-01 | 10 000 activos, listado paginado con filtros | p95 < 500 ms. |
| T-PER-02 | 100 000 movimientos, historial por activo | p95 < 300 ms. |
| T-PER-03 | Dashboard con 10 000 activos | < 1 s. |
| T-PER-04 | Consulta de alertas por categoría/fecha | p95 < 500 ms. |
| T-PER-05 | Búsqueda por código/QR | p95 < 200 ms. |
| T-PER-06 | Exportación CSV de 10 000 filas | < 10 s; streaming si es necesario. |

Verificar `EXPLAIN` de las consultas principales y que se usen los índices definidos. El escenario de volumen está confirmado en D-22 (10 000 activos, 100 000 movimientos, <100 usuarios); si se supera 10×, se revisan los umbrales y el diseño.

**Estado (fase 12C, 2026-12-06):** los seis escenarios se ejecutaron sobre la base
desechable `site_perf` con datos sintéticos deterministas y cumplen su objetivo.
Resultados, entorno, planes `EXPLAIN` y limitaciones en `docs/rendimiento.md`;
resumen en `docs/evidencias/fase-12.md`. La medición es secuencial y de una sola
instancia; no sustituye una prueba de carga concurrente.

---

## 8. Pruebas de accesibilidad y usabilidad

- Navegación completa por teclado en login, alta, ficha, movimiento y escaneo.
- Foco visible y orden lógico.
- Etiquetas asociadas a campos; mensajes de error anunciados.
- Contraste WCAG 2.1 AA.
- Formularios utilizables a 360 px de ancho.
- Estados de carga, vacío y error claros.
- Cámara denegada: alternativa visible y comprensible.
- Lector USB: el campo correcto recibe el foco; no se pierde el código.
- Confirmación antes de baja/ajuste; no doble envío.

### 8.1 Localización (D-30)

| ID | Nivel | Acción | Resultado esperado | Requisito |
|---|---|---|---|---|
| T-UI-01 | Unitario | Formatear fechas, importes y moneda en la interfaz | Fecha `dd/mm/aaaa`, decimal con `.` y moneda `S/`; el valor transportado por la API no cambia | D-30 / BR-196 |
| T-UI-02 | Revisión de código | Buscar cadenas visibles escritas en componentes | Todos los textos se resuelven por clave desde `shared/i18n/es-PE.ts`; no hay literales de interfaz | D-30 / BR-197 |
| T-UI-03 | Integración | Provocar un error de negocio (por ejemplo, origen inválido) | El mensaje se muestra en español; el `code` estable no se traduce y se usa para la lógica del cliente | D-30 / BR-198 |
| T-UI-04 | Unitario | Cargar el único archivo de idioma activo | No existe selector de idioma; cambiar de archivo de traducción no exige tocar componentes | D-30 / BR-195 |

---

## 9. Pruebas de migración, respaldo y restauración

| ID | Prueba | Resultado esperado |
|---|---|---|
| T-MIG-01 | `prisma migrate deploy` desde base vacía | Migración completa; tablas, enums, índices y constraints. |
| T-MIG-02 | `prisma migrate deploy` desde versión anterior | Migración incremental sin pérdida de datos. |
| T-MIG-03 | `prisma validate` | Esquema válido. |
| T-MIG-04 | Seed de desarrollo | Datos ficticios; no umbrales/fechas inventadas. |
| T-MIG-05 | Restaurar backup en base limpia | Datos y relaciones consistentes; app funciona. |
| T-MIG-06 | Reinicio con datos de prueba | App y pruebas E2E funcionan. |
| T-MIG-07 | Verificar constraints | Intentos de violar unicidad/placement/órdenes activas fallan. |
| T-MIG-08 | Respaldo diario programado de MySQL | Copia completa generada y cifrada; registro de éxito/fallo y alerta al responsable si falla (D-23). |
| T-MIG-09 | Restauración cronometrada en entorno limpio | Se restaura el último respaldo dentro de **RTO 4 h** y el punto recuperado no supera **RPO 24 h** (D-23). |
| T-MIG-10 | Verificar cifrado y acceso al respaldo | El archivo está cifrado, requiere credencial y no es accesible públicamente (D-23). |

**Estado (fase 12D, 2026-12-07):** T-MIG-01..10 ejecutados sobre bases
desechables. La verificación de migraciones es reproducible con
`npm run db:verify-migrations`; el respaldo y la restauración se ensayaron sobre
`site_perf` con conteos idénticos y RTO de segundos. El detalle está en
`docs/evidencias/fase-12.md` y el procedimiento en
`docs/respaldo-y-restauracion.md`.

**Estado (fase 12E, 2026-12-07):** `scripts/verify.ps1` ejecutó sin fallos
lint, typecheck, unitarias, E2E de API, integración, build y PWA de backend y
frontend (150 unitarias + 205 E2E + 33 integración en backend; 414 en frontend).
El arranque `npm run start:prod` se probó con `NODE_ENV=production` contra la base
restaurada y una configuración inválida se rechazó con código 1. El runbook
(`docs/operacion.md`) y el manual (`docs/manual-usuario.md`) están disponibles; la
aprobación de H9 y la capacitación dependen del propietario.

---

## 10. E2E de punta a punta

### E2E-01 — Ciclo completo principal

1. `ADMIN` inicia sesión.
2. Crea sede, almacén, área, tipo y proveedor.
3. `ALMACEN` da de alta un extintor en almacén; se genera QR.
4. Imprime/visualiza etiqueta; escanea por entrada manual.
5. Registra salida al área; verifica ficha e historial.
6. `SEGURIDAD` registra inspección con próxima fecha; verifica alerta.
7. `ALMACEN` envía a mantenimiento; verifica estado externo.
8. `SEGURIDAD` registra servicio con certificado y próxima fecha.
9. Registra retorno al almacén; verifica cierre de orden, estado y fechas.
10. Configura umbral; verifica alerta `POR_VENCER`.
11. `SEGURIDAD`/`ADMIN` da de baja; verifica que desaparece de operativos y conserva historial.
12. `CONSULTA` intenta crear movimiento; recibe 403.
13. `ADMIN` revisa auditoría.

### E2E-02 — Errores y recuperación

- Cámara denegada → entrada manual.
- Código inexistente → aviso, sin alta.
- Origen incorrecto → error, sin cambios.
- Doble clic en confirmar → un solo movimiento.
- Pérdida de red simulada → mensaje de error; no se muestra éxito falso.
- Refresh token expirado → login o refresh correcto, sin bucle.

### E2E-03 — Permisos

- `CONSULTA` solo lectura.
- `ALMACEN` no puede baja/ajuste.
- `SEGURIDAD` puede inspección/servicio; no administra usuarios.
- `ADMIN` administra todo.
- Usuario inactivo no accede.

### Cobertura E2E implementada (fase 12A)

Los usuarios de rol se crean por API con contraseña temporal y cambio obligatorio
(`ensureRoleUser`); las pruebas no reutilizan sesiones ni permisos alterados.

| Caso | Archivo y prueba | Qué verifica |
|---|---|---|
| E2E-01 alta | `acceptance.spec.ts` E2E-01.3 | `ALMACEN` crea el extintor en el almacén desde la interfaz. |
| E2E-01 etiqueta y escaneo | E2E-01.4 | QR solo con `asset_code`; entrada manual abre la ficha. |
| E2E-01 salida e historial | E2E-01.5 | Salida al área, ubicación/estado y movimiento en el historial. |
| E2E-01 inspección | E2E-01.6 | `SEGURIDAD` registra inspección con checklist y próxima fecha. |
| E2E-01 umbral y alerta | E2E-01.10 | `ADMIN` configura 30 días y la alerta queda `POR_VENCER`. |
| E2E-01 mantenimiento | E2E-01.7/8/9 | Envío a taller, servicio con certificado, retorno y cierre. |
| E2E-01 baja | E2E-01.11 | Sale de operativos, conserva ficha e historial. |
| E2E-01 permisos y auditoría | E2E-01.12/13 | `CONSULTA` recibe 403; `ADMIN` consulta `EXTINGUISHER_RETIRED`. |
| E2E-02 cámara y código | `resilience.spec.ts` E2E-02.1/2 | Cámara denegada usa entrada manual; código inexistente avisa. |
| E2E-02 origen | E2E-02.3/3b | API devuelve `ORIGIN_MISMATCH`; la interfaz muestra conflicto sin confirmar. |
| E2E-02 doble envío | E2E-02.4 | Un doble clic produce una sola `SALIDA`. |
| E2E-02 red y sesión | E2E-02.5/6 | Sin red hay error y no éxito falso; refresh inválido vuelve al login sin bucle. |
| E2E-03 lectura | `permissions.spec.ts` E2E-03.1 | `CONSULTA` lee ficha/etiqueta y la API rechaza escrituras con 403. |
| E2E-03 almacén | E2E-03.2 | `ALMACEN` no ve ni ejecuta baja, ajuste o cambio de condición. |
| E2E-03 seguridad | E2E-03.3 | Inspecciona, cambia condición y da de baja; no administra usuarios. |
| E2E-03 administración | E2E-03.4 | `ADMIN` accede a usuarios y roles. |
| E2E-03 inactivo | E2E-03.5 | Login 401 genérico, sin revelar la causa. |

---

## 11. Matriz de trazabilidad resumida

| Flujo | Requisitos | Pruebas clave |
|---|---|---|
| Alta e ingreso | RF-EXT-01/02, RF-MOV-01 | T-EXT-01/02/03, T-MOV-16, E2E-01 |
| Salida | RF-MOV-02/09 | T-MOV-01/02/03, T-CON-01 |
| Traslado | RF-MOV-03 | T-MOV-04/05 |
| Retorno almacén | RF-MOV-04 | T-MOV-06 |
| Mantenimiento | RF-MAN-01..09, RF-MOV-05/06 | T-MAN-01..19, T-MAN-21..25, E2E-01 |
| Inspección | RF-INS-01..06 | T-INS-01..07, T-INS-10..13 |
| Alertas | RF-ALE-01..10 | T-ALE-01..19 |
| Reportes | RF-REP-01..06 | T-REP-01..05 |
| Baja | RF-MOV-07 | T-MOV-21/22/23/28/29/30, E2E-01 |
| Ajuste | RF-MOV-08 | T-MOV-19/20/31 |
| Evidencia textual | RF-MOV-16, RF-MOV-17 | T-MOV-32/33 |
| QR | RF-QR-01..06 | T-QR-01..10 |
| Permisos | RF-AUT-06 | T-AUT-07, T-SEC-02, E2E-03 |
| Auditoría | RF-AUD-01..05 | T-AUD-01..05 |
| Migración | RNF-08/09 | T-MIG-01..10 |
| Despliegue y respaldo | RNF-08, RNF-12 | T-SEC-16/17, T-MIG-08..10 |
| Operación sin conexión | RF-OFF-01..08, RNF-16 | T-OFF-01..12 |

---

## 12. Comandos de verificación (previstos)

> Estos comandos se ejecutarán cuando exista el proyecto. **No se han ejecutado todavía.**

### Backend

```bash
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run build
npm run openapi:export
npx prisma validate
npx prisma migrate deploy
```

### Frontend

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run e2e
```

### Raíz / base de datos

```bash
docker compose up -d db
npm run db:reset
npm run db:seed
npm run verify
```

Si un script no existe, se debe crear o documentar su ausencia; no se afirmará que la verificación pasó.

---

## 13. Registro de evidencia

Cada ejecución debe registrar:

| Campo | Contenido |
|---|---|
| Fecha/hora | UTC y hora local. |
| Entorno | Commit, versiones de Node/Angular/Nest/MySQL, SO. |
| Comando | Comando exacto. |
| Resultado | Código de salida, resumen, número de pruebas aprobadas/fallidas. |
| Evidencia | Log o captura, sin secretos ni PII real. |
| Incidencias | Enlace/descripción y decisión. |

Formato sugerido: `docs/evidencias/AAAA-MM-DD-fase.md` (se crea en la fase 0).

---

## 14. Criterios de aceptación de una fase

1. Lint, typecheck, pruebas y build ejecutados y aprobados, o excepciones documentadas.
2. Migración desde cero ejecutada.
3. Pruebas de la regla nueva (camino feliz y rechazo) ejecutadas.
4. Pruebas de transacción/concurrencia cuando aplique.
5. E2E del flujo afectado cuando aplique.
6. Documentación de API/operación actualizada.
7. Sin secretos, datos personales reales ni datos de producción en fixtures.
8. Limitaciones conocidas registradas.

---

## 15. Limitaciones actuales

- Los umbrales, intervalos y fechas de prueba son ficticios y deben reemplazarse por datos aprobados.
- Las pruebas de cámara/lector requieren hardware y HTTPS; se simulan en E2E y se validan manualmente en el entorno real.
- El rendimiento se mide con volumen sintético determinista (fase 12C); no sustituye una prueba de concurrencia ni un entorno de producción.
- El respaldo diario sostiene RPO 24 h y no incluye *point-in-time recovery* ni binlogs. La restauración no es transaccional y la copia fuera del sitio es un paso operativo (S-12D-2).
- La migración incremental se prueba con una migración ficticia mientras solo exista `0001_init`.
- La retención es indefinida (D-21) y el respaldo híbrido apunta a RPO 24 h / RTO 4 h (D-23); ambos deben verificarse en el entorno real de producción.
- El endpoint `/api/v1/health` no consulta MySQL; la verificación de arranque incluye login y una consulta real.
- La activación de cron/systemd, del proxy TLS y de la copia externa se realiza en el servidor de producción y no se demuestra desde desarrollo.
- La matriz de permisos es una semilla editable por `ADMIN`; la matriz inicial está aprobada en D-07.
