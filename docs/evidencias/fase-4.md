# Evidencia de la fase 4 — adjuntos de movimientos y bajas

Fecha: 2026-12-13 (hora local de Lima).

## Alcance

- Adjuntos opcionales para todos los movimientos, incluida la baja (D-13, opción B
  ampliada): `INGRESO`, `SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`,
  `ENVIO_MANTENIMIENTO`, `RETORNO_MANTENIMIENTO`, `BAJA` y `AJUSTE`.
- Se reutilizan las reglas de la fase 3: PDF, JPEG y PNG verificados por firma
  binaria; máximo 5 MB y 5 adjuntos activos por movimiento; duplicado por checksum
  SHA-256; almacenamiento en `UPLOADS_DIR`; descarga autenticada sin URL pública.
- Permisos: `movements.create` para subir y anular; `movements.read` para listar y
  descargar. `SEGURIDAD` puede adjuntar a movimientos que no creó y la acción queda
  auditada.
- Sin borrado físico: anular exige motivo (5–500), cambia a `VOIDED`, conserva el
  archivo y el registro, y registra `ATTACHMENT_VOIDED`; la carga registra
  `ATTACHMENT_ADDED`.
- El adjunto es opcional; `documentRef` conserva su obligatoriedad donde ya la
  tenía. Una reversa o ajuste no copia adjuntos del movimiento original.

## Base de datos

- Migración `backend/prisma/migrations/0004_movement_attachments/migration.sql`:
  `ALTER TABLE attachments MODIFY COLUMN entity_type ENUM('MAINTENANCE_SERVICE',
  'INSPECTION', 'MOVEMENT')`.
- Se aplicó con `prisma migrate deploy` en `site`, `site_test` y `site_e2e`. No se
  recreó la tabla ni se perdieron filas; los adjuntos de la fase 3 quedaron
  intactos.
- También se aplicó desde cero en una base temporal `site_fresh`: las cuatro
  migraciones (`0001` a `0004`) corrieron en orden y el enum resultante fue
  `ENUM('MAINTENANCE_SERVICE','INSPECTION','MOVEMENT')`. La base se eliminó tras la
  comprobación.

## Resultados ejecutados

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm run test` | `backend/` | 22 suites, **197** pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, **33** pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json test/attachments.e2e-spec.ts` | `backend/` | **16/16** pruebas aprobadas. |
| `npx prisma migrate deploy` (base `site_fresh` vacía) | `backend/` | 4 migraciones aplicadas en orden; enum con `MOVEMENT` (log en `docs/evidencias/verify-4-backend-migrate-fresh.txt`). |
| `npm run test:e2e` | `backend/` | 19 suites, **240** pruebas aprobadas (log en `docs/evidencias/verify-4-backend-e2e.txt`). |
| `npm run build` | `backend/` | Compilación correcta. |
| `npm run openapi:export` | `backend/` | `docs/api/openapi.yaml` con 72 rutas, 88 operaciones y 29 esquemas. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 82 archivos, **465** pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (416.84 kB inicial). |
| `npx playwright test e2e/attachments.spec.ts` | `frontend/` | **2/2** pruebas aprobadas (inspección y movimiento). |
| `npm run e2e` | `frontend/` | Suite completa: **57/57** pruebas aprobadas (log en `docs/evidencias/playwright-full-4.log.txt`). |

Logs de esta ejecución: `docs/evidencias/verify-4-backend-lint.txt`,
`verify-4-backend-typecheck.txt`, `verify-4-backend-unit.txt`,
`verify-4-backend-integration.txt`, `verify-4-backend-build.txt`,
`verify-4-backend-openapi.txt`, `verify-4-backend-e2e.txt`,
`verify-4-backend-migrate-fresh.txt`, `verify-4-frontend-lint.txt`,
`verify-4-frontend-typecheck.txt`, `verify-4-frontend-test.txt`,
`verify-4-frontend-build.txt` y `playwright-full-4.log.txt`.

## Cobertura de pruebas

- `backend/test/attachments.e2e-spec.ts` (T-ATT-15..19): carga y listado sobre un
  movimiento, descarga sin sesión y con `CONSULTA`, permisos y aislamiento entre
  módulos, movimiento inexistente, duplicado y límite de cinco, y adjunto/anulación
  del acta de una baja con auditoría.
- `frontend/src/app/features/movements/detail/movement-detail-page.spec.ts`: panel
  con `movements.create` y en solo lectura sin él.
- `frontend/src/app/core/attachments/attachments.api.spec.ts`: ruta
  `/movements/:id/attachments` además de mantenimiento e inspección.
- `frontend/e2e/attachments.spec.ts`: flujo real de subida, descarga, anulación con
  motivo y persistencia tras recargar, con axe (WCAG 2.1/2.2 AA).

## Supuestos de implementación

| ID | Supuesto |
|---|---|
| S-4-1 | El adjunto en movimientos es opcional; `document_ref` sigue siendo la referencia textual obligatoria donde ya lo es. |
| S-4-2 | Se mantienen los límites de la fase 3: PDF/JPEG/PNG por firma, 5 MB, 5 activos y duplicado por checksum dentro del mismo movimiento. |
| S-4-3 | No hay ventana temporal para adjuntar; la auditoría registra autor, fecha y motivo de anulación. |
| S-4-4 | Un ajuste o reversa no copia los adjuntos del movimiento original. |
| S-4-5 | Los adjuntos se conservan indefinidamente y `UPLOADS_DIR` sigue incluido en el respaldo; no se automatiza limpieza. |

## Incidencias corregidas durante la verificación

- **Nombre de descarga con acento:** la prueba E2E esperaba el nombre literal en
  `Content-Disposition`; el servidor envía el nombre ASCII saneado y
  `filename*=UTF-8''...`, que es el comportamiento correcto. Se ajustó la
  expectativa a la variante UTF-8.
- **Formato del spec E2E:** `eslint --fix` normalizó dos expresiones de
  `attachments.e2e-spec.ts` antes de la suite completa.

## Pendiente / siguiente fase

- Firma electrónica, fotos desde cámara, antivirus y almacenamiento de objetos
  siguen fuera de alcance.
- La retención y la purga física requieren política aprobada (D-21).
- El respaldo de `UPLOADS_DIR` debe ejecutarse junto con el de MySQL; está
  documentado en `docs/respaldo-y-restauracion.md`.
