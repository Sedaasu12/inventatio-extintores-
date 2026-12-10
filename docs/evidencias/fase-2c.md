# Evidencia de la fase 2C - alertas de retornos pendientes

**Fecha de ejecución:** 2026-12-09, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** nueva categoría calculada
`RETORNO_MANTENIMIENTO` para órdenes de mantenimiento abiertas con fecha
prevista de retorno. Reutiliza `expectedReturnDate` y los umbrales configurables;
no persiste alertas ni añade reglas reglamentarias.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| Fuente de la alerta | La fecha sale de `maintenance_orders.expected_return_date`; `sourceType = MAINTENANCE_ORDER` y `sourceId` es la orden. |
| Alcance | Solo órdenes `ABIERTA` o `EN_PROVEEDOR` con `expectedReturnDate`. |
| Sin fecha prevista | No se genera una fila `SIN_FECHA_CONFIGURADA`; la categoría no inventa fechas. |
| Umbral | Se reutiliza `PUT /alert-settings/:eventType`; sin umbral no existe `POR_VENCER` (D-11). |
| Estados | `VENCIDO` si la fecha es anterior a hoy; `POR_VENCER` solo dentro del umbral; `VIGENTE` en el resto. |
| Filtros | Se aplican `eventType`, `status`, `locationId`, `assetCode` e `includeRetired` con la misma condición que los activos. |
| Sin persistencia | Las filas se calculan en cada consulta; no se guardan ni se duplican. |

## Implementación

### Backend

- `backend/prisma/schema.prisma`: `DueDateEventType` incorpora
  `RETORNO_MANTENIMIENTO`.
- `backend/prisma/migrations/0002_retorno_mantenimiento_alert/migration.sql`:
  amplía los enums de `due_dates` y `alert_settings`. La tabla `due_dates`
  conserva solo las cinco fechas documentadas; la categoría nueva vive en la
  orden.
- `backend/src/modules/alerts/alert-policy.ts`: `ALERT_EVENT_TYPES` contiene las
  seis categorías configurables; `DUE_DATE_EVENT_TYPES` mantiene las cinco
  respaldadas por `due_dates`; `isDueDateEventType` separa ambas.
- `backend/src/modules/alerts/alerts.service.ts`: `buildRows` carga las órdenes
  abiertas con fecha prevista y crea una fila por orden, sin mezclarla con el
  bucle de activos y fechas. Las órdenes sin fecha o cerradas no producen filas.
- `GET /alerts`, `GET /alerts/summary`, `GET /alert-settings` y
  `PUT /alert-settings/:eventType` aceptan y devuelven la nueva categoría.
- `GET /dashboard/summary` incluye la categoría en su bloque de alertas cuando
  hay órdenes con retorno previsto; `overdueReturns` se mantiene como contador
  específico de mantenimiento.

### Frontend

- `extinguisher.models.ts` separa `DueDateEventType` (cinco fechas documentadas)
  de `AlertEventType` (seis categorías de alerta) y expone
  `ALERT_EVENT_LABEL_KEYS`.
- La lista de alertas muestra la categoría en el filtro y en la tabla; la
  configuración muestra su interruptor y umbral con la misma validación que las
  demás.
- `es-PE.ts` añade «Retorno de mantenimiento pendiente». La ficha del extintor
  conserva solo las cinco fechas documentadas.

## Archivos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma` | Valor `RETORNO_MANTENIMIENTO` en el enum. |
| `backend/prisma/migrations/0002_retorno_mantenimiento_alert/migration.sql` | Migración de los dos enums. |
| `backend/src/modules/alerts/alert-policy.ts` | Categorías configurables y helper. |
| `backend/src/modules/alerts/alerts.service.ts` | Carga de órdenes y filas de retorno. |
| `backend/src/modules/alerts/alert-policy.spec.ts` | Seis categorías y helper. |
| `backend/test/alerts.e2e-spec.ts` | T-ALE-21 a T-ALE-24 y ajuste de T-ALE-17. |
| `backend/test/dashboard.e2e-spec.ts` | Conteo de alertas con retorno pendiente. |
| `frontend/src/app/features/extinguishers/extinguisher.models.ts` | `AlertEventType` y etiquetas. |
| `frontend/src/app/features/alerts/*` | Modelos, API, lista y configuración. |
| `frontend/src/app/features/dashboard/*` | Tipos y etiqueta de la categoría. |
| `frontend/src/app/core/i18n/es-PE.ts` | Clave de traducción. |
| `docs/api/openapi.yaml` | Regenerado (61 rutas); el documento no cambia porque el esquema no enumera la categoría. |

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| MySQL (contenedor `site-mysql`) | 8.4.13, puerto 3307 |
| Base E2E/integración | `site_test` en el contenedor |

## Comandos ejecutados y resultado

Verificación completa con `./scripts/verify.ps1`:

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run openapi:export` | `backend/` | OpenAPI regenerado (61 rutas). |
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm test` | `backend/` | 20 suites, 167 pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 18 suites, 214 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npm run build` | `backend/` | `nest build` sin errores. |
| `npm run prisma:validate` | `backend/` | Esquema válido. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 76 archivos, 428 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (405.18 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |

## Cobertura de aceptación

- **T-ALE-21:** una orden abierta con retorno previsto vencido genera una fila
  `RETORNO_MANTENIMIENTO` con la fecha, `VENCIDO`, los días restantes y el
  identificador de la orden; el resumen la cuenta.
- **T-ALE-22:** un umbral nuevo reclasifica una fecha futura a `POR_VENCER` sin
  modificar la orden; al deshabilitar la categoría, la fila desaparece.
- **T-ALE-23:** las órdenes sin fecha prevista y las cerradas no generan
  alertas de retorno.
- **T-ALE-24:** la configuración devuelve la nueva categoría habilitada y sin
  umbral cuando no existe fila.
- **Unitarias:** `alert-policy.spec.ts` cubre las seis categorías, el valor
  predeterminado y la separación de las fechas documentadas.
- **Dashboard:** el resumen incluye la categoría y actualiza los totales cuando
  existe una orden con retorno previsto.

## Contrato OpenAPI

`npm run openapi:export` regeneró `docs/api/openapi.yaml` después de ampliar el
enum; el documento no cambia porque el esquema no enumera la categoría en la
ruta. La prueba de contrato (`test/openapi.e2e-spec.ts`, 5 pruebas) pasa con el
documento versionado.

## Pendiente

- No se añade notificación por correo ni otro canal externo: las alertas siguen
  consultándose solo en la aplicación (D-20).
