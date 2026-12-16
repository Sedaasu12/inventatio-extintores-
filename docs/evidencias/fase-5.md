# Evidencia de la fase 5 — resumen diario de alertas por correo

Fecha: 2026-12-14 (hora local de Lima).

## Alcance

- Resumen diario por correo (D-20 ampliada, 2026-12-14): un máximo de un envío
  por destinatario y día; sin correo inmediato por movimiento.
- Destinatarios (D-33): usuarios activos con permiso `alerts.read` y correo
  válido. Sin tabla de suscripciones ni lista externa.
- Categorías `VENCIDO` y `POR_VENCER`, configurables; el umbral de «por vencer»
  se reutiliza de `alert-settings` y no se duplica.
- Configuración inicial: 07:00 `America/Lima`, ambas categorías, desactivada
  hasta que un administrador la active (S-5-2).
- SMTP por variables de entorno; en desarrollo y pruebas el transporte es en
  memoria (S-5-3). Outbox persistente y deduplicada en base (S-5-1), máximo 200
  ítems detallados (S-5-4) y auditoría sin cuerpo del mensaje (S-5-6).
- Pantalla de administración en `/app/admin/notificaciones` (desviación
  documentada respecto al borrador del plan, que decía
  `/app/administracion/notificaciones`).

## Base de datos

- Migración `backend/prisma/migrations/0005_email_notifications/migration.sql`:
  enums `EmailDigestStatus` (`SENT`, `PARTIAL`, `FAILED`, `NO_ALERTS`,
  `NO_RECIPIENTS`) y `EmailOutboxStatus` (`PENDING`, `SENT`, `FAILED`); tablas
  `email_notification_settings` (singleton) y `email_outbox` con clave única
  `(digest_date, recipient_email)` e índices por estado/fecha.
- Se aplicó con `prisma migrate deploy` en `site`, `site_test` y `site_e2e`.
- Verificación desde cero: `npm run db:verify-migrations` creó `site_mig_test`,
  aplicó las 5 migraciones base y una incremental de prueba, conservó 3
  extintores y 4 ubicaciones, repitió el deploy (idempotente) y eliminó la base.
- Collation `utf8mb4_unicode_ci` en las columnas que referencian `users.id` para
  no romper la clave foránea; el archivo se guardó sin BOM.

## Resultados ejecutados

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm run test` | `backend/` | 24 suites, **206** pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, **33** pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 20 suites, **251** pruebas aprobadas (799 s). |
| `npx jest --config ./test/jest-e2e.json test/notifications.e2e-spec.ts` | `backend/` | **11/11** pruebas aprobadas tras renombrar la validación de DTO a T-MAIL-15. |
| `npm run build` | `backend/` | Compilación correcta. |
| `npm run openapi:export` | `backend/` | `docs/api/openapi.yaml` con **76 rutas**. |
| `npm run db:verify-migrations` | `backend/` | 5 migraciones base + 1 de prueba; datos conservados; idempotente. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores (app, spec y e2e). |
| `npm run test:ci` | `frontend/` | 84 archivos, **482** pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (421.46 kB inicial; chunk `notifications-page` de 26.59 kB). |
| `npx playwright test e2e/notifications.spec.ts` | `frontend/` | **1/1** prueba aprobada (T-MAIL-14). |
| `npx playwright test` (con `CI=1`) | `frontend/` | Suite completa: **58/58** pruebas aprobadas. |

Logs de esta ejecución: `docs/evidencias/verify-5-backend-lint.txt`,
`verify-5-backend-typecheck.txt`, `verify-5-backend-unit.txt`,
`verify-5-backend-integration.txt`, `verify-5-backend-e2e.txt`,
`verify-5-backend-e2e-notifications.txt`, `verify-5-backend-build.txt`,
`verify-5-backend-openapi.txt`, `verify-5-backend-migrate-fresh.txt`,
`verify-5-frontend-lint.txt`, `verify-5-frontend-typecheck.txt`,
`verify-5-frontend-test.txt`, `verify-5-frontend-build.txt` y
`playwright-full-5.log.txt`.

## Cobertura de pruebas

- `backend/src/modules/notifications/digest-template.spec.ts`: deduplicación por
  activo/categoría/estado, plantilla sin serie/documento/ubicación/tercero,
  escape HTML, límite de 200 ítems y secciones vacías (T-MAIL-02..04).
- `backend/src/modules/notifications/email-settings.service.spec.ts`: valores
  efectivos sin fila y hora local con borde de medianoche (T-MAIL-01 y T-MAIL-13).
- `backend/test/notifications.e2e-spec.ts`: valores por defecto, destinatarios,
  deduplicación del día, configuración desactivada, sin destinatarios, sin
  alertas, correo de prueba solo al actor, fallo de transporte con reintentos y
  sin cuerpo en auditoría, auditoría/paginación de la cola, hora local del
  programador y validación de hora (T-MAIL-01, 05..13 y 15).
- `frontend/src/app/features/admin/notifications/notifications-page.spec.ts` y
  `notifications.api.spec.ts`: carga, guardado, validación de hora, prueba,
  ejecución, filtros/paginación de la cola, estados vacíos y errores.
- `frontend/src/app/features/admin/admin-nav/admin-nav.spec.ts` y
  `admin-home-page.spec.ts`: visibilidad y redirección con `alerts.settings`.
- `frontend/e2e/notifications.spec.ts`: flujo real de activación, guardado,
  correo de prueba, ejecución, consulta de la cola, persistencia tras recargar y
  axe (WCAG 2.1/2.2 AA) (T-MAIL-14).

## Supuestos de implementación

| ID | Supuesto |
|---|---|
| S-5-1 | La clave única `(digest_date, recipient_email)` evita duplicados; dos ejecuciones del mismo día reutilizan las filas. |
| S-5-2 | La configuración inicial es 07:00 `America/Lima`, ambas categorías y desactivada. |
| S-5-3 | En producción se exige SMTP con host y remitente; desarrollo y pruebas usan transporte en memoria. |
| S-5-4 | El correo detalla hasta 200 ítems e informa el total restante. |
| S-5-5 | WhatsApp, SMS, correo inmediato y suscripciones individuales quedan fuera de la fase. |
| S-5-6 | La auditoría guarda contadores, estado y error acotado, nunca el cuerpo; retención indefinida. |

## Incidencias corregidas durante la verificación

- **Dependencia del programador:** `@nestjs/schedule` v12 es ESM-only y rompía
  Jest/CommonJS con Nest 11; se fijó `6.1.3`.
- **E2E con inspección retroactiva:** el primer intento creaba una inspección con
  `inspectedAt` anterior al alta y el backend respondía `DATE_BEFORE_EVENT`. Se
  reemplazó por un alta con `manufactureDate` antiguo y
  `manufacturerExpiryDate` ya vencida, que genera una fecha `EQUIPO` vencida sin
  inventar periodos ni hechos retroactivos.
- **E2E no idempotente:** la base de Playwright persiste entre ejecuciones; la
  prueba elige una hora distinta de la guardada para que el formulario quede
  «sucio» y el guardado esté habilitado.
- **Identificador duplicado:** la validación de DTO del backend usaba T-MAIL-14,
  igual que el E2E de navegador; se renombró a T-MAIL-15 y se añadió al plan de
  pruebas.

## Pendiente / siguiente fase

- Correo inmediato por movimiento, WhatsApp/SMS, suscripciones individuales y
  recuperación de contraseña por correo siguen fuera de alcance.
- La gestión de rebotes/quejas del proveedor SMTP no se automatiza.
- El proveedor SMTP y el dominio de envío los define operación; el código solo
  consume variables de entorno.
