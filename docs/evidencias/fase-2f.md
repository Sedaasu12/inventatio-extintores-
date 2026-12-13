# Evidencia de la fase 2F - endurecimiento E2E de correcciones

**Fecha de ejecución:** 2026-12-12, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** dos pruebas de navegador para los flujos de
corrección de la fase 2D, ejecutadas contra la API real. No se añaden reglas de
negocio ni se modifican las páginas: la entrega demuestra que la corrección crea
un registro nuevo, conserva el original y bloquea una segunda corrección.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| Sin reglas nuevas | La prueba usa los endpoints y validaciones existentes de las fases 2D y 2E. |
| Original inmutable | Tras confirmar, se consulta la API y se comprueba que el registro original mantiene resultado, observaciones o certificado. |
| Trazabilidad explícita | Se verifica que el registro nuevo referencia al original (`correctsId`) y que el original apunta a la corrección (`correctionId`). |
| Sin duplicados | Una segunda visita a la ruta de corrección muestra el aviso de corrección ya registrada y no ofrece el formulario. |
| Permisos reales | La prueba inicia sesión con el administrador sembrado y usa la sesión para preparar los datos por API. |
| Accesibilidad | Las páginas de corrección se analizan con axe (WCAG 2.1/2.2 AA) antes de confirmar. |
| Datos preparados por API | El alta, la inspección, el envío a mantenimiento y el servicio se crean por API para concentrar la prueba en la interfaz de corrección. |

## Implementación

### Frontend

- `frontend/e2e/corrections.spec.ts`:
  - resuelve un tipo de extintor y un almacén y taller internos desde los
    catálogos reales;
  - crea dos activos, una inspección aprobada y una orden de mantenimiento con un
    servicio aprobado;
  - recorre la corrección de la inspección: precarga, motivo obligatorio, cambio
    de resultado y observaciones, confirmación, aviso de éxito, aviso de que el
    registro es una corrección, enlace al registro corregido y bloqueo de una
    segunda corrección;
  - recorre la corrección del servicio: precarga, motivo obligatorio, cambio de
    resultado y certificado, confirmación, aviso de éxito, filas original y de
    corrección en la tabla y bloqueo de una segunda corrección;
  - comprueba por API que el original conserva sus valores y que proveedor y
    ejecutor del servicio se mantienen en la corrección.
- La prueba ajusta la fecha de la inspección 30 s después de la precargada para
  evitar que el recorte de milisegundos del formulario deje el instante antes del
  alta del activo; sigue dentro de la tolerancia de reloj del servidor.

### Backend

Sin cambios. Se consumen los endpoints de las fases 2D y 2E
(`POST /inspections/:id/corrections`,
`POST /maintenance-services/:id/corrections`,
`GET /inspections/:id`, `GET /maintenance-orders/:id`).

## Archivos

| Archivo | Cambio |
|---|---|
| `frontend/e2e/corrections.spec.ts` | 2 pruebas de navegador contra la API real. |
| `README.md` | Descripción de la suite y total de 55 pruebas. |
| `docs/plan-de-pruebas.md` | Cobertura de navegador de la fase 2D. |
| `docs/plan-implementacion.md` | Sección 24 con la fase 2F. |
| `docs/evidencias/fase-2f.md` | Este documento. |
| `docs/evidencias/playwright-corrections-2f.log.txt` | Salida de la ejecución dirigida de correcciones. |
| `docs/evidencias/playwright-full-2f.log.txt` | Suite completa de Playwright: 55/55. |
| `docs/evidencias/verify-2f-backend-e2e.txt` | Backend E2E: 18 suites, 224 pruebas. |
| `docs/evidencias/verify-2f-backend-*.txt` | Lint, typecheck, unitarias, integración, build y Prisma del backend. |
| `docs/evidencias/verify-2f-frontend-*.txt` | Lint, typecheck, pruebas, build y PWA del frontend. |

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| NestJS | 11.0.1 |
| Angular | 21.2.0 |
| MySQL (contenedor `site-mysql`) | 8.4, puerto 3307 |
| Base E2E | `site_e2e` en el contenedor |
| Commit base | `8905032` (fase 2C); las fases 2D, 2E y 2F quedan en el árbol de trabajo |

## Comandos ejecutados y resultado

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run test:ci` | `frontend/` | 79 archivos, 444 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (413.50 kB inicial). |
| `npx playwright test e2e/corrections.spec.ts` | `frontend/` | 2 pruebas aprobadas contra la API real (25.5 s). |
| `npx playwright test e2e/corrections.spec.ts` | `frontend/` | Segunda ejecución consecutiva: 2 pruebas aprobadas (26.0 s; log en `docs/evidencias/playwright-corrections-2f.log.txt`). |
| `npm run e2e` | `frontend/` | Suite completa de navegador: **55/55** pruebas aprobadas en 3.1 min (log en `docs/evidencias/playwright-full-2f.log.txt`). |
| `npm run test:e2e` | `backend/` | **18 suites, 224 pruebas** E2E aprobadas en 691.0 s (log en `docs/evidencias/verify-2f-backend-e2e.txt`). |
| `npm run lint` | `backend/` | Sin errores (log en `docs/evidencias/verify-2f-backend-lint.txt`). |
| `npm run typecheck` | `backend/` | Sin errores (log en `docs/evidencias/verify-2f-backend-typecheck.txt`). |
| `npm test` | `backend/` | 20 suites, 172 pruebas aprobadas (log en `docs/evidencias/verify-2f-backend-unit.txt`). |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas (log en `docs/evidencias/verify-2f-backend-integration.txt`). |
| `npm run build` | `backend/` | Compilación `nest build` sin errores (log en `docs/evidencias/verify-2f-backend-build.txt`). |
| `npm run prisma:validate` | `backend/` | Esquema válido con `DATABASE_URL` del proyecto (log en `docs/evidencias/verify-2f-backend-prisma.txt`). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes (log en `docs/evidencias/verify-2f-frontend-pwa.txt`). |

La verificación se ejecutó por pasos en lugar de `./scripts/verify.ps1` porque la
ejecución monolítica superó el tiempo máximo de la herramienta y se interrumpió
durante la suite E2E del backend. Cada paso se ejecutó por separado con su propio
log persistente; todos terminaron en verde. El backend E2E y la suite completa de
Playwright también se ejecutaron completos y en verde tras el cambio.

## Cobertura de aceptación

- **Inspección (T-INS-07 / T-INS-10):** el original permanece con resultado
  `APROBADO` y sus observaciones; la fila nueva tiene `correctsId` y resultado
  `RECHAZADO`; el detalle del original enlaza la corrección; la ruta de
  corrección ya no ofrece el formulario.
- **Servicio (T-MAN-21 / T-MAN-22):** el original permanece con resultado
  `APROBADO` y su certificado; la fila nueva tiene `correctsId`, resultado
  `APROBADO_CON_OBSERVACIONES` y el certificado corregido; proveedor y ejecutor
  se conservan; la tabla muestra «Corregido» en el original y «Corrección» en la
  fila nueva.
- **Motivo obligatorio (T-INS-11 / T-MAN-25):** ambos formularios muestran
  «Este campo es obligatorio.» y no envían la petición sin motivo.
- **Accesibilidad:** axe no reporta violaciones en las dos páginas de corrección.

## Pendiente

- La suite no cubre reintentos idempotentes desde la interfaz; esa garantía sigue
  probada en el backend con `Idempotency-Key`.
- El resto de módulos conserva su cobertura E2E existente; esta fase solo añade
  los dos flujos de corrección.
