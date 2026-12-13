# Evidencia de la fase 2E - interfaz de carga inicial de extintores

**Fecha de ejecución:** 2026-12-12, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** interfaz para la carga inicial de extintores (D-24)
sobre los endpoints ya implementados en la fase 4B. Permite descargar la
plantilla, previsualizar un CSV o JSON, revisar el reporte por fila, conciliar
por sede y ubicación y confirmar la carga con el comprobante del dry-run. No se
añaden reglas de negocio ni periodos reglamentarios: la página muestra el
reporte del servidor y exige que archivo y formulario coincidan con la
previsualización.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| Sin reglas nuevas | La validación de columnas, tipos, sedes, ubicaciones y fechas sigue en el backend; la interfaz solo presenta el reporte. |
| Dry-run obligatorio | `POST /extinguishers/imports/dry-run` no escribe datos; la confirmación exige el `dryRunToken` devuelto. |
| Comprobante ligado | El token está firmado y vence a las 24 h; cambiar el archivo o cualquier campo invalida la previsualización local. |
| Mismo archivo y campos | La confirmación reutiliza el `File` y el snapshot exacto del formulario usados en el dry-run; no se reconstruye desde el estado actual. |
| Límite de archivo | La página rechaza archivos de más de 5 MB antes de llamar a la API; el backend mantiene el mismo límite. |
| Reporte acotado | La página dibuja como máximo 200 filas de cada reporte (`IMPORT_VISIBLE_ROWS`) y avisa cuántas quedan en el reporte completo del servidor. |
| Permiso | La ruta y el botón de entrada usan `extinguishers.create` (`ADMIN` o `ALMACEN`); sin permiso la página no muestra el formulario. |
| Plantilla estable | La plantilla CSV usa las columnas camelCase de `IMPORT_COLUMNS`; una cabecera desconocida es rechazada por el servidor. |
| Formato es-PE | Todo el texto nuevo usa claves de `core/i18n/es-PE.ts` y los pipes `appDate`/`appNumber`. |

## Implementación

### Frontend

- `frontend/src/app/features/extinguishers/imports/import.models.ts`: formatos,
  columnas, límites, tipos del dry-run/confirmación y claves de etiqueta.
- `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.ts`:
  formulario reactivo, selección y validación local del archivo, dry-run,
  snapshot de confirmación, invalidación por cambios, descarga de plantilla y
  acotado de filas visibles.
- `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.html`:
  formulario, reporte de previsualización (totales, conflictos de serial, filas
  por sede y ubicación, detalle por fila) y resultado de la confirmación.
- `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.scss`:
  estilos de la página, tablas desplazables y disposición responsive.
- `frontend/src/app/features/extinguishers/extinguishers.api.ts`:
  `importDryRun` y `confirmImport` con `FormData`; los campos comunes se envían
  como multipart y `dryRunToken` solo al confirmar.
- `frontend/src/app/app.routes.ts`: ruta `extintores/importar` con
  `permissionGuard` y `extinguishers.create`.
- `frontend/src/app/features/extinguishers/list/extinguisher-list-page.html`:
  botón «Importar carga inicial» junto a «Nuevo extintor», visible con el mismo
  permiso.
- `frontend/src/app/core/i18n/es-PE.ts`: textos `imports.*`, título de página y
  códigos `IMPORT_FILE_INVALID` e `IMPORT_DRY_RUN_INVALID`.

### Backend

Sin cambios: se consumen los endpoints existentes de la fase 4B
(`backend/src/modules/extinguishers/imports/`).

## Archivos

| Archivo | Cambio |
|---|---|
| `frontend/src/app/features/extinguishers/imports/import.models.ts` | Tipos, límites y claves de etiqueta. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.ts` | Lógica de la página. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.html` | Plantilla de la página. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.scss` | Estilos. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.spec.ts` | 6 pruebas de la página. |
| `frontend/src/app/features/extinguishers/extinguishers.api.ts` | Métodos multipart de dry-run y confirmación. |
| `frontend/src/app/features/extinguishers/extinguishers.api.spec.ts` | 2 pruebas de `FormData`. |
| `frontend/src/app/features/extinguishers/list/extinguisher-list-page.html` | Botón de entrada a la carga inicial. |
| `frontend/src/app/features/extinguishers/list/extinguisher-list-page.scss` | Disposición del grupo de acciones. |
| `frontend/src/app/features/extinguishers/list/extinguisher-list-page.spec.ts` | Comprobación del enlace de importación. |
| `frontend/src/app/app.routes.ts` | Ruta `extintores/importar`. |
| `frontend/src/app/core/i18n/es-PE.ts` | Textos y códigos nuevos. |
| `frontend/e2e/imports.spec.ts` | 2 pruebas de navegador contra la API real. |
| `docs/plan-de-pruebas.md`, `docs/plan-implementacion.md`, `docs/manual-usuario.md`, `README.md` | Cobertura, fase, guía de uso y descripción. |

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| NestJS | 11.0.1 |
| Angular | 21.2.0 |
| MySQL (contenedor `site-mysql`) | 8.4, puerto 3307 |
| Base E2E/integración | `site_test` en el contenedor |
| Commit base | `8905032` (fase 2C); los cambios de 2D y 2E quedan en el árbol de trabajo |

## Comandos ejecutados y resultado

Verificación completa con `./scripts/verify.ps1` el 2026-12-13 (UTC), código de
salida `0`. La salida completa está en
`docs/evidencias/verify-2e.log.txt`:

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
| `npm run test:ci` | `frontend/` | 79 archivos, 444 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (413.50 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |

Ejecución dirigida previa, para confirmar las suites tocadas:

| Comando | Directorio | Resultado |
|---|---|---|
| `npx ng test --watch=false --include="**/extinguisher-import-page.spec.ts" --include="**/extinguishers.api.spec.ts" --include="**/extinguisher-list-page.spec.ts"` | `frontend/` | 3 archivos, 23 pruebas aprobadas. |
| `npx playwright test e2e/imports.spec.ts` | `frontend/` | 2 pruebas aprobadas contra la API real (log en `docs/evidencias/playwright-imports-2e.log.txt`). |

> Nota ambiental: el primer intento de `./scripts/verify.ps1` falló porque el
> contenedor `site-mysql` no estaba iniciado; tras iniciar Docker Desktop y
> esperar el estado `healthy`, la verificación completa pasó sin cambios de
> código.

## Cobertura de aceptación

- **T-IMP-01/02:** la aceptación con API real está en
  `backend/test/extinguishers-import.e2e-spec.ts`; la página envía el mismo
  archivo y formulario al dry-run y a la confirmación, y muestra el código de
  activo y el resultado por fila que devuelve el servidor.
- **T-IMP-03/04/10:** la aceptación de servidor está en la suite E2E; en la
  interfaz, la confirmación exige el comprobante, cambiar el archivo o los datos
  invalida la previsualización y el archivo faltante o mayor de 5 MB se rechaza
  antes de llamar a la API.
- **T-IMP-05/06:** la previsualización muestra filas válidas e inválidas, los
  conflictos de serial como advertencias y los totales por sede y ubicación.
- **T-IMP-08:** sin `extinguishers.create` la página muestra el aviso y no
  dibuja el formulario; la ruta está protegida por `permissionGuard`.
- **T-IMP-09:** la confirmación repetida se muestra como `REPLAYED`/«Ya
  existente» sin que la interfaz cree activos.
- **Pruebas de página:** `extinguisher-import-page.spec.ts` cubre previsualizar y
  confirmar, archivo obligatorio, límite de 5 MB, invalidación por cambios de
  formulario, falta de permiso y plantilla CSV.
- **Pruebas de API:** `extinguishers.api.spec.ts` verifica que el dry-run envía
  el archivo y los campos comunes sin `dryRunToken`, y que la confirmación añade
  el token.
- **E2E de navegador:** `frontend/e2e/imports.spec.ts` descarga la plantilla,
  comprueba que el dry-run no crea activos, invalida la previsualización al
  cambiar un campo, confirma la carga y verifica el activo creado por su serial;
  además, rechaza una cabecera desconocida sin escribir datos.

## Pendiente

- No se implementa arrastrar y soltar ni vista previa del contenido del archivo
  en el navegador: el reporte autoritativo es el del servidor.
- No se añaden adjuntos ni plantillas en Excel; la plantilla es CSV con las
  columnas estables.
- La importación sigue siendo una operación en línea; no forma parte de la cola
  offline de la fase 11.
