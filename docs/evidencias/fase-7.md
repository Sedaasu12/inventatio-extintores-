# Evidencia de la fase 7 - cabecera de lote con documento único

**Fecha:** 2026-12-15 (verificación final el 2026-12-16)
**Alcance:** 7A (modelo, API y E2E de backend), 7B (interfaz de lote, listado,
detalle y movimiento múltiple) y 7C (E2E de navegador, documentación y cierre).
**Decisión aplicada:** D-34 (ampliación de D-25) y supuestos S-7-1..S-7-6.

## Entorno

| Elemento | Versión / valor |
|---|---|
| Node.js | v22.17.1 |
| Angular CLI | 21.2.32 |
| @angular/core | 21.2.26 |
| MySQL | 8.4.13 (contenedor `site-mysql`, `127.0.0.1:3307`) |
| Base E2E | `site_e2e`, recreada, migrada y sembrada antes de la suite |
| Navegador E2E | Chromium de Playwright |

## Archivos entregados

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma` | Modelos `MovementBatch`, relación `Movement.batchId` e índices. |
| `backend/prisma/migrations/0006_movement_batches/migration.sql` | Tabla, columna, índices y claves foráneas. |
| `backend/src/common/codes/code-counter.service.ts` | Contador `MOVEMENT_BATCH_COUNTER` con prefijo `LOTE-`. |
| `backend/src/modules/movements/dto/movement-batches.dto.ts` | Validación del lote: 1–100 ítems, documento obligatorio, tipo operativo. |
| `backend/src/modules/movements/movement-batch-view.ts` | Selección y proyección de la cabecera. |
| `backend/src/modules/movements/movements.service.ts` | `createBatch`, `listBatches`, `getBatch`, hash de idempotencia y transacción. |
| `backend/src/modules/movements/movements.controller.ts` | `POST/GET /movement-batches` y `GET /movement-batches/:id`. |
| `backend/src/modules/movements/movement-view.ts` | `batch: { id, code } \| null` en la vista de movimiento. |
| `backend/test/movement-batches.e2e-spec.ts` | 8 pruebas T-BATCH-01..08. |
| `backend/test/openapi.e2e-spec.ts` y `docs/api/openapi.yaml` | Contrato regenerado con 78 rutas. |
| `frontend/src/app/features/movements/movements.models.ts` | Tipos de lote, filtros y `batch` en `Movement`. |
| `frontend/src/app/features/movements/movements.api.ts` | `createBatch`, `listBatches`, `getBatch`. |
| `frontend/src/app/features/movements/bulk/*` | Un solo envío de lote, documento obligatorio y resultado por activo. |
| `frontend/src/app/features/movements/batches/*` | Listado y detalle de lotes con sus pruebas. |
| `frontend/src/app/features/movements/detail/movement-detail-page.html` | Enlace al lote desde el detalle del movimiento. |
| `frontend/src/app/features/movements/list/movements-list-page.html` | Acción **Ver lotes**. |
| `frontend/src/app/app.routes.ts` | Rutas `movimientos/lotes` y `movimientos/lotes/:id`. |
| `frontend/src/app/core/i18n/es-PE.ts` | Claves `movementBatch.*`, resultados y textos de ayuda. |
| `frontend/e2e/movement-batches.spec.ts` | 3 pruebas de listado, detalle y estado vacío. |
| `frontend/e2e/extinguishers.spec.ts` | Flujo masivo actualizado al lote. |

## Comandos y resultados reales

### Backend

| Comando | Resultado | Log |
|---|---|---|
| `npm run lint` | Sin errores. | `verify-7-backend-lint.txt` |
| `npm run typecheck` | Sin errores. | `verify-7-backend-typecheck.txt` |
| `npm run build` | Build correcto. | `verify-7-backend-build.txt` |
| `npm run test` | **206/206** en 24 suites. | `verify-7-backend-unit.txt` |
| `npm run test:e2e -- movement-batches.e2e-spec` | **8/8** (T-BATCH-01..08). | `verify-7-backend-e2e-batches.txt` |
| `npm run test:e2e -- openapi.e2e-spec` | **5/5**. | `verify-7-backend-e2e-openapi.txt` |
| `npm run openapi:export` | 78 rutas; incluye `/api/v1/movement-batches` y `/{id}`. | `verify-7-backend-openapi.txt` |

La base `site_e2e` se recreó con `DROP DATABASE`/`CREATE DATABASE`, se aplicaron
las migraciones `0001`–`0006` y se ejecutó el seed con
`SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'`.

### Frontend

| Comando | Resultado | Log |
|---|---|---|
| `npm run lint` | Sin errores. | `verify-7-frontend-lint.txt` |
| `npm run typecheck` | Sin errores (app, specs y e2e). | `verify-7-frontend-typecheck.txt` |
| `npm run test:ci` | **520/520** pruebas en **88** archivos. | `verify-7-frontend-test.txt` |
| `npm run build` | Build de producción correcto; total inicial 426,66 kB (108,70 kB comprimido). | `verify-7-frontend-build.txt` |
| `npm run check:pwa` | Service worker, manifiesto e iconos presentes. | `verify-7-frontend-pwa.txt` |
| `npm run e2e -- movement-batches` | **3/3**. | `verify-7-e2e-batches.txt` |
| `npm run e2e` | **62/62** en 3,3 min. | `playwright-full-7.log.txt` |

## Cobertura de los criterios de aceptación

1. **Cabecera y movimientos:** T-BATCH-01 confirma dos activos con un código
   `LOTE-` y `itemCount = 2`; cada movimiento conserva su `assetSequence`, su
   origen y el documento común. El E2E de navegador registra un lote desde la
   selección múltiple y muestra el código enlazado.
2. **Rechazo por activo sin rollback:** T-BATCH-02 confirma los activos válidos y
   devuelve `ORIGIN_MISMATCH` para el inválido; el flujo de la interfaz muestra
   el resultado por equipo y permite reintentar solo los pendientes.
3. **Lote sin movimientos:** T-BATCH-03 responde 422 con los errores por ítem y
   no crea cabecera ni modifica extintores.
4. **Validación de entrada:** T-BATCH-04 rechaza activos repetidos, documento
   ausente y más de 100 ítems sin escribir nada.
5. **Transacción:** la cabecera y los movimientos válidos se escriben en una
   transacción `Serializable`; un error técnico revierte el lote completo (la
   prueba de lote parcial verifica que solo se confirman los válidos).
6. **Idempotencia:** T-BATCH-06 devuelve la misma cabecera con
   `Idempotent-Replay: true`, no duplica movimientos y responde 409 si la clave
   se reutiliza con otro payload.
7. **Permisos:** T-BATCH-05 confirma 403 al crear sin `movements.create`, 401 al
   leer sin sesión y 200 con `movements.read`; no se crean permisos nuevos.
8. **Consultas:** T-BATCH-07 verifica el detalle con los movimientos enlazados,
   `batch: null` en un movimiento anterior y el filtro por código/tipo en el
   listado. El listado de la interfaz aplica filtros y paginación del servidor.
9. **Varios orígenes en retorno:** T-BATCH-08 confirma un `RETORNO_ALMACEN` con
   dos almacenes de origen y sin `requestedBy`.
10. **Accesibilidad e i18n:** el E2E de lotes y la suite completa ejecutan axe sin
    infracciones; toda la interfaz usa claves `es-PE`.
11. **Verificación completa:** lint, typecheck, unitarias, E2E de backend, E2E de
    navegador y builds ejecutados y registrados arriba.

## Incidencias y desviaciones

- **Aserciones ambiguas en Playwright:** el código `LOTE-000001` aparece en el
  eyebrow, en la ficha y en el `caption` de la tabla del detalle. Las pruebas se
  ajustaron a localizadores específicos (`.batch-detail__eyebrow` y el enlace
  **Abrir el lote**) en lugar de `getByText`.
- **Payload de alta en la prueba de backend:** el helper enviaba `requestedBy`,
  campo que no existe en `CreateExtinguisherDto`; con `forbidNonWhitelisted`
  producía 422. Se eliminó del payload y las 8 pruebas pasaron.
- **Formato Prettier:** dos expresiones del E2E de backend quedaron partidas en
  varias líneas; se corrigieron con `eslint --fix` antes de la verificación.
- **Sin cambios de alcance:** no se añadieron permisos, adjuntos, estados ni
  edición de cabecera. Los movimientos anteriores y los flujos de `INGRESO`,
  `BAJA`, `AJUSTE` y mantenimiento conservan `batch: null`.

## Limitaciones conocidas

- No hay adjuntos, estados (borrador/aprobado/anulado), edición ni anulación a
  nivel de cabecera; la corrección sigue siendo un ajuste justificado.
- La captura sin conexión mantiene un borrador por activo y no crea cabecera.
- Los reportes no agregan por lote; el filtro por código o documento puede
  añadirse cuando el proceso administrativo lo requiera.
- Los lotes de `INGRESO`, `BAJA` y mantenimiento requieren una decisión posterior
  del propietario.
- Un lote grande mantiene el bloqueo de cada activo dentro de una única
  transacción; el límite de 100 ítems acota el tiempo de bloqueo.

## Siguiente fase recomendada

Firma electrónica de conformidad o reportes agregados por lote. Ambas necesitan
su propio plan y criterios de aceptación antes de programar.
