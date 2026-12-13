# Evidencia de la fase 2D - corrección de inspecciones y servicios

**Fecha de ejecución:** 2026-12-11, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** corrección de inspecciones y de servicios de
mantenimiento desde la interfaz. Cada corrección es un registro nuevo enlazado
con `correctsId`; el original se conserva intacto, el motivo queda en la
auditoría y las fechas objetivo se recalculan desde el último hecho vigente. No
se añaden reglas reglamentarias ni periodos calculados.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| Inmutabilidad | El original nunca se actualiza ni se elimina; la corrección es una fila nueva con `corrects_id`. |
| Una sola corrección | Un original ya corregido responde `409 CORRECTION_ALREADY_EXISTS`; una corrección no puede corregirse a su vez. |
| Motivo auditado | `reason` es obligatorio (5–500 caracteres) y se guarda solo en la auditoría (`INSPECTION_CORRECTED` / `MAINTENANCE_SERVICE_CORRECTED`); no añade columnas. |
| Servicios | Se conservan `maintenanceOrderId`, `providerId` y `performedByUserId`; el DTO no los admite y `forbidNonWhitelisted` rechaza intentos de cambiarlos. |
| Orden cerrada | Se permite corregir un servicio aunque la orden esté cerrada; solo se exige que el activo no esté dado de baja. |
| Proyección de fechas | Tras corregir se recalcula la categoría afectada desde el último hecho **no corregido** (`corrections: { none: {} }`). Si cambia `serviceType`, se recalculan la categoría anterior y la nueva. |
| Idempotencia | Ambas rutas exigen `Idempotency-Key`; el `request_hash` incluye el registro original y el motivo. Un reintento idéntico responde `200` y una clave reutilizada con otro payload `409 IDEMPOTENCY_CONFLICT`. |
| Concurrencia | La comprobación de “ya corregido” se ejecuta después de `lockAsset`, de modo que dos correcciones simultáneas se serializan y la segunda ve el commit de la primera. |

## Implementación

### Backend

- `backend/src/common/errors/error-codes.ts`: nuevos códigos
  `MAINTENANCE_SERVICE_NOT_FOUND` y `CORRECTION_ALREADY_EXISTS`.
- `backend/src/modules/inspections/dto/inspection.dto.ts`:
  `CorrectInspectionDto` extiende el alta y añade `reason` con longitud 5–500.
- `backend/src/modules/inspections/inspections.service.ts`:
  `InspectionsService.correct` bloquea el activo, valida el original, crea la
  inspección nueva con `correctsId`, recalcula `INSPECCION` y audita en la misma
  transacción `Serializable`. `hashInspectionCorrection` fija el hash de
  idempotencia.
- `backend/src/modules/maintenance/dto/maintenance.dto.ts`:
  `CorrectServiceDto` solo admite los campos de evidencia y `serviceType`; omite
  orden, proveedor y ejecutor.
- `backend/src/modules/maintenance/maintenance.service.ts`:
  `MaintenanceService.correctService` copia orden, proveedor y ejecutor del
  original, crea la fila nueva, audita y llama a `refreshServiceProjection` para
  recalcular las categorías afectadas.
- `backend/src/modules/due-dates/due-date-projection.ts`:
  `serviceTypesForEventType` y `replaceProjectionFromLatest` centralizan el
  recálculo y el borrado de la proyección cuando no queda un hecho vigente.
- `backend/src/modules/inspections/inspections.controller.ts` y
  `backend/src/modules/maintenance/maintenance.controller.ts`: rutas
  `POST /inspections/:id/corrections` y
  `POST /maintenance-services/:id/corrections`.
- Las vistas de inspección y de servicio exponen `correctsId` y `correctionId`.

### Frontend

- `frontend/src/app/features/inspections/correct/`: página de corrección de
  inspección con checklist editable, motivo obligatorio y bloqueo si el registro
  ya fue corregido o es una corrección.
- `frontend/src/app/features/maintenance/service-correction/`: página de
  corrección de servicio; no envía orden, proveedor ni ejecutor y exige
  `maintenance.manage`.
- Rutas `inspecciones/:id/correccion` y
  `mantenimiento/:id/servicios/:serviceId/correccion`.
- Detalle de inspección: acción «Corregir inspección», aviso de corrección
  registrada y enlace a la corrección vigente.
- Detalle de orden: columna de acciones por servicio con «Corregir» o
  «Corregido», marca «Corrección» y aviso `serviceCorrected`.
- `frontend/src/app/core/i18n/es-PE.ts`: textos de ambas páginas, avisos y los
  dos códigos de error nuevos.

## Archivos

| Archivo | Cambio |
|---|---|
| `backend/src/common/errors/error-codes.ts` | Dos códigos nuevos. |
| `backend/src/modules/due-dates/due-date-projection.ts` | Helpers de recálculo por categoría. |
| `backend/src/modules/due-dates/due-date-projection.spec.ts` | Pruebas de tipos y reemplazo de proyección. |
| `backend/src/modules/inspections/dto/inspection.dto.ts` | `CorrectInspectionDto`. |
| `backend/src/modules/inspections/inspection-view.ts` | `correctionId`. |
| `backend/src/modules/inspections/inspections.service.ts` | `correct` y hash de corrección. |
| `backend/src/modules/inspections/inspections.controller.ts` | Ruta de corrección. |
| `backend/src/modules/maintenance/dto/maintenance.dto.ts` | `CorrectServiceDto`. |
| `backend/src/modules/maintenance/maintenance.service.ts` | `correctService` y proyección. |
| `backend/src/modules/maintenance/maintenance.controller.ts` | Ruta de corrección. |
| `backend/src/modules/maintenance/maintenance-view.ts` | `correctionId` en servicios. |
| `backend/test/inspections.e2e-spec.ts` | T-INS-07 y T-INS-10 a T-INS-13. |
| `backend/test/maintenance.e2e-spec.ts` | T-MAN-21 a T-MAN-25. |
| `docs/api/openapi.yaml` | Regenerado (63 rutas). |
| `frontend/src/app/features/inspections/correct/*` | Página de corrección. |
| `frontend/src/app/features/maintenance/service-correction/*` | Página de corrección. |
| `frontend/src/app/features/inspections/detail/*` | Acción y avisos. |
| `frontend/src/app/features/maintenance/detail/*` | Columna de acciones por servicio. |
| `frontend/src/app/app.routes.ts` | Rutas de corrección. |
| `frontend/src/app/core/i18n/es-PE.ts` | Textos y códigos nuevos. |
| `docs/diseno-api.md`, `docs/reglas-de-negocio.md`, `docs/plan-de-pruebas.md`, `docs/plan-implementacion.md`, `docs/manual-usuario.md`, `README.md` | Contrato, reglas, pruebas y guía de uso. |

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| NestJS | 11.0.1 |
| Angular | 21.2.0 |
| MySQL (contenedor `site-mysql`) | 8.4, puerto 3307 |
| Base E2E/integración | `site_test` en el contenedor |
| Commit base | `8905032` (fase 2C); los cambios de 2D quedan en el árbol de trabajo |

## Comandos ejecutados y resultado

Verificación completa con `./scripts/verify.ps1` el 2026-12-11, código de salida
`0`:

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm test` | `backend/` | 20 suites, 172 pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 18 suites, 224 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npm run build` | `backend/` | `nest build` sin errores. |
| `npm run prisma:validate` | `backend/` | Esquema válido. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 78 archivos, 436 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (409.12 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |

Ejecución dirigida previa, para confirmar las suites tocadas tras el ajuste de
bloqueo:

| Comando | Directorio | Resultado |
|---|---|---|
| `npx jest --config ./test/jest-e2e.json test/inspections.e2e-spec.ts test/maintenance.e2e-spec.ts test/openapi.e2e-spec.ts` | `backend/` | 3 suites, 43 pruebas aprobadas. |
| `npm run openapi:export` | `backend/` | `docs/api/openapi.yaml` regenerado (63 rutas). |

## Cobertura de aceptación

- **T-INS-07:** corregir una inspección crea una fila nueva con `correctsId`,
  conserva el original y deja la auditoría con el motivo; la proyección se
  recalcula desde el último hecho vigente.
- **T-INS-10:** una segunda corrección responde `409 CORRECTION_ALREADY_EXISTS`;
  el reintento idéntico con la misma clave responde `200` con
  `Idempotent-Replay`.
- **T-INS-11:** un motivo fuera de rango responde `422 VALIDATION_ERROR` y no
  crea la fila.
- **T-INS-12:** corregir una inspección anterior no pisa la fecha de una
  inspección posterior vigente.
- **T-INS-13:** corregir una inspección inexistente responde
  `404 INSPECTION_NOT_FOUND`.
- **T-MAN-21:** la corrección conserva orden, proveedor y ejecutor del original y
  registra la auditoría con el motivo.
- **T-MAN-22:** la segunda corrección responde `409 CORRECTION_ALREADY_EXISTS` y
  el reintento idéntico responde `200`.
- **T-MAN-23:** cambiar `serviceType` recalcula la categoría anterior (puede
  desaparecer) y la nueva.
- **T-MAN-24:** se corrige un servicio de una orden ya cerrada sin reabrirla,
  siempre que el activo no esté dado de baja.
- **T-MAN-25:** el motivo inválido responde `422` y un servicio inexistente
  `404 MAINTENANCE_SERVICE_NOT_FOUND`.
- **Unitarias:** `due-date-projection.spec.ts` cubre `serviceTypesForEventType`
  y el reemplazo/borrado de la proyección.
- **Frontend:** `inspection-correction-page.spec.ts` y
  `maintenance-service-correction-page.spec.ts` verifican el envío del motivo, el
  bloqueo de registros ya corregidos o correcciones, el permiso de mantenimiento
  y que el payload del servicio no incluye orden, proveedor ni ejecutor.

## Contrato OpenAPI

`npm run openapi:export` regeneró `docs/api/openapi.yaml` con 63 rutas,
incluidas `POST /api/v1/inspections/{id}/corrections` y
`POST /api/v1/maintenance-services/{id}/corrections`. La prueba de contrato
(`backend/test/openapi.e2e-spec.ts`, 5 pruebas) pasa con el documento
versionado.

## Pendiente

- No se añade adjunto de archivos: la evidencia sigue siendo textual
  (`documentRef`) en el MVP.
- No se corrige desde la lista; la corrección se inicia desde el detalle y
  requiere permiso de creación (`inspections.create`) o de gestión
  (`maintenance.manage`).
