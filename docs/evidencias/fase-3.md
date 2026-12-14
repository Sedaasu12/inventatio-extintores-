# Evidencia de la fase 3 — adjuntos de mantenimiento e inspecciones

Fecha: 2026-12-13 (hora local de Lima).

## Alcance

- Adjuntos opcionales para `MAINTENANCE_SERVICE` e `INSPECTION` (D-13, opción B
  acotada). Las bajas quedan fuera.
- PDF, JPEG y PNG verificados por firma binaria; máximo 5 MB y 5 adjuntos activos
  por registro.
- Almacenamiento local con `UPLOADS_DIR`, escritura temporal + renombrado atómico
  y claves opacas. La base conserva nombre saneado, MIME, tamaño, checksum
  SHA-256, autor y trazabilidad de anulación.
- Sin borrado físico: anular exige motivo (5–500), cambia a `VOIDED`, conserva el
  archivo y registra `ATTACHMENT_VOIDED`; la carga registra `ATTACHMENT_ADDED`.
- Permisos por módulo: `maintenance.manage`/`inspections.create` para subir y
  anular; `maintenance.read`/`inspections.read` para listar y descargar.
- UI reutilizable: panel en el detalle de inspección y página
  `/app/mantenimiento/:id/servicios/:serviceId/adjuntos`.

## Base de datos

- Migración `backend/prisma/migrations/0003_attachments/migration.sql`:
  - Tabla `attachments` con enums `MAINTENANCE_SERVICE`/`INSPECTION` y
    `ACTIVE`/`VOIDED`.
  - Índices por `(entity_type, entity_id, uploaded_at)`, `checksum_sha256`,
    `status` y `storage_key` único.
  - Claves foráneas a `users` para autor y anulación (`RESTRICT`).
- La migración se generó a mano y se aplicó con `prisma migrate deploy` porque el
  usuario `site` no puede crear la base shadow. El `diff` proponía eliminar
  `maintenance_orders.active_key`, una columna generada definida en `0001_init`
  que Prisma no representa; se excluyó del SQL para no romper la restricción.
- `prisma validate` y `prisma generate` correctos.

## Resultados ejecutados

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm run test` | `backend/` | 22 suites, **197** pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, **33** pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json test/attachments.e2e-spec.ts` | `backend/` | **11/11** pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 19 suites, **235** pruebas aprobadas en 825.2 s (log en `docs/evidencias/verify-3-backend-e2e.txt`). |
| `npm run build` | `backend/` | Compilación correcta. |
| `npm run openapi:export` | `backend/` | `docs/api/openapi.yaml` con 69 rutas. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 82 archivos, **463** pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (416.84 kB inicial). |
| `npx playwright test e2e/attachments.spec.ts` | `frontend/` | 1/1 prueba aprobada (log en `docs/evidencias/playwright-attachments-3.log.txt`). |
| `npm run e2e` | `frontend/` | Suite completa: **56/56** pruebas aprobadas en 3.5 min (log en `docs/evidencias/playwright-full-3.log.txt`). |

Logs de esta ejecución: `docs/evidencias/verify-3-backend-e2e.txt`,
`docs/evidencias/verify-3-frontend.txt`,
`docs/evidencias/playwright-attachments-3.log.txt` y
`docs/evidencias/playwright-full-3.log.txt`.

## Cobertura de pruebas

- `backend/src/modules/attachments/attachment-policy.spec.ts`: firma PDF/JPEG/PNG,
  rechazo de texto/vacío, tamaño, saneado de nombre y decodificación UTF-8.
- `backend/src/modules/attachments/attachment-storage.service.spec.ts`: claves
  opacas, escritura/lectura/borrado y protección contra salida de la raíz.
- `backend/test/attachments.e2e-spec.ts` (T-ATT-01..11): carga, listado,
  descarga autenticada, permisos cruzados, tipo inválido, vacío, tamaño, duplicado,
  límite, anulación con motivo, doble anulación y 404.
- `frontend/src/app/core/attachments/attachments.api.spec.ts`: rutas por módulo,
  multipart, anulación y nombre de descarga.
- `frontend/src/app/shared/components/attachment-panel/attachment-panel.spec.ts`:
  listado, validación local, subida, errores, anulación, descarga, límite, solo
  lectura y reintento.
- `frontend/src/app/features/maintenance/service-attachments/maintenance-service-attachments-page.spec.ts`:
  servicio válido, permiso, servicio ajeno a la orden y error con reintento.
- `frontend/e2e/attachments.spec.ts`: flujo real de subida, descarga y anulación
  desde la ficha de inspección, con comprobación del estado persistido por API y
  axe (WCAG 2.1/2.2 AA).

## Incidencias corregidas durante la verificación

- **Formularios del panel sin `FormsModule`:** el componente usaba `(ngSubmit)`
  en los formularios de subida y anulación, pero no importaba `FormsModule`. En el
  navegador real el evento Angular nunca se emitía y el formulario hacía un envío
  nativo que recargaba la página; las pruebas unitarias no lo detectaban porque
  llamaban a `upload()` directamente. La prueba de Playwright lo evidenció (sin
  `POST` en la traza). Se añadió `FormsModule` y la prueba unitaria ahora despacha
  el evento `submit` del DOM y verifica `defaultPrevented`, la llamada a la API y
  el resultado en pantalla.
- **`site_e2e` desactualizada:** la base desechable de Playwright estaba en
  `0001_init`; se aplicaron `0002_retorno_mantenimiento_alert` y
  `0003_attachments` con `prisma migrate deploy` y se documentó el paso en el
  README.

## Supuestos de implementación

| ID | Supuesto |
|---|---|
| S-3A-1 | PDF, JPEG y PNG; máximo 5 MB por archivo y 5 adjuntos activos por registro. |
| S-3A-2 | El tipo se decide por firma binaria; el `Content-Type` del cliente no autoriza. |
| S-3A-3 | Almacenamiento en disco local con `UPLOADS_DIR`; sin servicio de objetos ni antivirus en esta fase. |
| S-3A-4 | La anulación conserva el archivo; no hay purga física desde la aplicación. |
| S-3B-1 | El panel se integra en el detalle de inspección y en una página propia por servicio de mantenimiento. |
| S-3B-2 | Los adjuntos de una corrección son independientes; no se copian del registro original. |

## Pendiente / siguiente fase

- Antivirus y almacenamiento de objetos quedan fuera de esta fase.
- La purga física de adjuntos requiere una política aprobada y un procedimiento
  externo registrado.
- El respaldo debe incluir `UPLOADS_DIR` además de MySQL (ver
  `docs/respaldo-y-restauracion.md`).
