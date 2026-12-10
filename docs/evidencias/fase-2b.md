# Evidencia de la fase 2B - exportación Excel de reportes

**Fecha de ejecución:** 2026-12-09, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** subfase 2B del backlog de segunda fase. Añade la
exportación XLSX de los cinco reportes existentes con los mismos filtros y
columnas que el CSV y el PDF, sin persistir archivos. No cambia reglas de
negocio ni consultas.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| D-19 (PDF/Excel en fase 2) | Excel aprobado como formato opcional; CSV sigue siendo el formato por defecto. |
| Hoja operativa | Una hoja «Reporte» con título, filtros, fecha de generación, cabecera fija, autofiltro, panel inmovilizado y anchos ajustados. |
| Tipos de celda | Fechas calendario e instantes como celdas de fecha; capacidad, secuencia y costo como números. Los textos que parecen fórmulas se conservan como texto. |
| Límite | 100 000 filas, el mismo límite de la consulta de exportación. Comprobación defensiva antes de generar el libro. |
| Sin persistencia | El libro se construye en memoria con `exceljs` y se envía como hoja de cálculo OOXML. |
| Diccionario `es-PE` | Las acciones usan claves de traducción; no se añaden literales en las plantillas. |

## Implementación

### Backend

- `backend/src/modules/reports/xlsx.ts`: crea el libro con `exceljs` y
  `XLSX_MAX_ROWS = 100_000`. Convierte fechas calendario (`YYYY-MM-DD`) sin
  desplazamiento de zona y los instantes ISO a la zona configurada; los tipos de
  columna permiten escribir capacidad, secuencia y costo como números.
  `xlsxRowLimitExceeded` es una función pura para probar el borde.
- `backend/src/modules/reports/reports.service.ts`: `REPORT_COLUMNS` declara el
  tipo de cada columna de los cinco reportes. `export()` despacha `csv|pdf|xlsx`
  reutilizando `buildExport()` y `describeFilters()`; el XLSX devuelve
  `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` y nombre
  `.xlsx`.
- `backend/src/modules/reports/dto/reports.dto.ts`: `format` se normaliza y se
  valida con `csv|pdf|xlsx`.
- Dependencia: `exceljs`, con overrides de `unzipper` y `uuid` para eliminar las
  vulnerabilidades altas de sus dependencias transitivas. La escritura usa
  `jszip`; `archiver` solo interviene en el modo streaming, que no se emplea.

### Frontend

- `REPORT_EXPORT_FORMATS` incluye `xlsx`; `ReportsApi` envía el formato y usa el
  nombre del servidor o un respaldo `.xlsx`. El tipo MIME de respaldo es el de
  hoja de cálculo OOXML.
- Las cinco páginas de reporte (inventario, movimientos, mantenimiento,
  inspecciones y bajas) muestran «Exportar Excel» junto a CSV y PDF, con el
  mismo permiso `reports.export`.
- `es-PE.ts` añade la clave de la acción y actualiza la nota de límites.

### Contrato y documentación

- `docs/api/openapi.yaml` regenerado con `npm run openapi:export`: 61 rutas, con
  `format` descrito como `csv|pdf|xlsx`.
- Actualizados `docs/diseno-api.md`, `docs/plan-de-pruebas.md`,
  `docs/manual-usuario.md`, `README.md` y `docs/plan-implementacion.md` §20.

## Archivos

| Archivo | Cambio |
|---|---|
| `backend/src/modules/reports/xlsx.ts` | Libro XLSX, tipos de columna y límite. |
| `backend/src/modules/reports/xlsx.spec.ts` | Pruebas unitarias del libro y del límite. |
| `backend/src/modules/reports/reports.service.ts` | Tipos por reporte y despacho `xlsx`. |
| `backend/src/modules/reports/dto/reports.dto.ts` | Validación `csv|pdf|xlsx`. |
| `backend/src/modules/reports/reports.controller.ts` | Resumen de la operación. |
| `backend/test/reports.e2e-spec.ts` | Excel verificado y formato no soportado. |
| `backend/package.json` | `exceljs` y overrides de dependencias transitivas. |
| `frontend/src/app/features/reports/reports.api.ts` | Formato XLSX y nombre de respaldo. |
| `frontend/src/app/features/reports/reports.models.ts` | `ReportExportFormat` con `xlsx`. |
| Páginas de reportes (HTML/TS/spec) | Acción Excel y pruebas. |
| `frontend/src/app/core/i18n/es-PE.ts` | Clave «Exportar Excel» y límites. |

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
| `npm test` | `backend/` | 20 suites, 166 pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 18 suites, 210 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npm run build` | `backend/` | `nest build` sin errores. |
| `npm run prisma:validate` | `backend/` | Esquema válido. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 76 archivos, 428 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (405.10 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |

## Cobertura de aceptación

- **T-REP-05:** PDF 200 con `application/pdf`, `%PDF-` y mismos filtros.
- **T-REP-05b:** `docx` u otro formato responde 422 `VALIDATION_ERROR`;
  `pdf/export` y `excel/export` responden 404.
- **T-REP-05c:** `pdfRowLimitExceeded` detecta el borde de 5 000 filas.
- **T-REP-05d:** XLSX 200 con el `Content-Type` de hoja de cálculo, nombre
  `.xlsx`, archivo `PK`; al abrirlo, cabecera en la fila 5, activo en la fila 6,
  fecha de fabricación tipada, autofiltro `A5:Q6` y exportación correcta de los
  cinco reportes.
- **T-REP-05e:** `xlsxRowLimitExceeded` detecta el borde de 100 000 filas.
- **Unitarias:** `xlsx.spec.ts` (8 pruebas) cubre fechas de calendario e
  instante, acentos, tipos de celda, fórmulas como texto, libro vacío y límite.
- **Frontend:** `reports.api.spec.ts` y las pruebas de cada página verifican la
  acción XLSX, el formato enviado y el nombre de archivo.

## Contrato OpenAPI

`npm run openapi:export` regeneró `docs/api/openapi.yaml` después del cambio en
el DTO. La prueba de contrato (`test/openapi.e2e-spec.ts`, 5 pruebas) pasa con el
documento versionado.

## Dependencias

`npm audit --omit=dev` en backend informa 9 hallazgos (5 moderados, 4 altos)
procedentes de dos avisos preexistentes de Prisma (`deepmerge-ts` y `effect`) y
un aviso moderado de `glob` en `archiver`, ruta de streaming de `exceljs` que no
se usa al generar con `writeBuffer()`/`jszip`. Los overrides de `unzipper` y
`uuid` eliminaron los hallazgos altos que `exceljs` introducía. El frontend
informa 0 vulnerabilidades.

## Pendiente

- No se añaden logo, firmas ni plantilla oficial sin una decisión del
  propietario.
