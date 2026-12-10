# Evidencia de la fase 2A - exportación PDF de reportes

**Fecha de ejecución:** 2026-12-09, hora local `America/Lima`; los logs de
verificación usan UTC.
**Alcance de esta entrega:** subfase 2A del backlog de segunda fase. Añade la
exportación PDF de los cinco reportes existentes con los mismos filtros y
columnas que el CSV, sin persistir archivos. No incluye Excel (queda para 2B) ni
cambios en las reglas de negocio.

## Decisiones aplicadas

| Decisión | Aplicación |
|---|---|
| D-19 (PDF/Excel en fase 2) | PDF aprobado como formato opcional; CSV sigue siendo el formato por defecto. |
| Plantilla operativa aprobada (2026-12-09) | A4 horizontal, título, filtros aplicados, fecha de generación, cabecera de tabla repetida y numeración de páginas. Sin logo, firmas ni datos de sede. |
| Límite de PDF | 5 000 filas; por encima se responde `422 VALIDATION_ERROR` con `{ rows, limit }` y se sugiere CSV. |
| Sin persistencia | El documento se construye en memoria con `pdfkit` y se envía como `application/pdf`; no hay archivos temporales. |
| Diccionario `es-PE` | Todas las etiquetas visibles usan claves de traducción; no se añaden literales en las plantillas. |

## Implementación

### Backend

- `backend/src/modules/reports/pdf.ts`: renderizador del documento. Calcula el
  ancho de columnas, repite la cabecera de tabla en cada página, corta filas
  largas y numera al pie. Las fechas calendario (`YYYY-MM-DD`) se imprimen sin
  desplazamiento de zona; los instantes ISO se convierten a `America/Lima`.
  Exporta `PDF_ROW_LIMIT = 5000` y `pdfRowLimitExceeded`.
- `backend/src/modules/reports/reports.service.ts`: `export()` despacha
  `csv|pdf` reutilizando `buildExport()` (mismos filtros y columnas). Devuelve
  `contentType`, nombre de archivo con la extensión correcta y resumen de
  filtros legibles. Por encima del límite lanza `422 VALIDATION_ERROR`.
- `backend/src/modules/reports/reports.controller.ts`: `GET
  /reports/:type/export` envía el `Content-Type` del formato, mantiene
  `reports.export` y `X-Content-Type-Options: nosniff`.
- `backend/src/modules/reports/dto/reports.dto.ts`: `format` se normaliza a
  minúsculas y se valida con `csv|pdf`; cualquier otro valor responde 422.
- Dependencias: `pdfkit` (MIT, sin binarios nativos) y `@types/pdfkit`.

### Frontend

- `reports.api.ts` incorpora `ReportDownload`, `ReportExportFormat` y
  `attachmentFilename`; envía `format` y usa el nombre del servidor o un
  respaldo con la extensión correcta.
- Las cinco páginas de reporte (inventario, movimientos, mantenimiento,
  inspecciones y bajas) muestran «Exportar CSV» y «Exportar PDF» con el mismo
  permiso `reports.export`.
- `es-PE.ts` añade las claves de ambas acciones y las notas de límite.

### Contrato y documentación

- `docs/api/openapi.yaml` regenerado con `npm run openapi:export`: 61 rutas, con
  `format` descrito como `csv|pdf`.
- Actualizados `docs/diseno-api.md` (contrato y límites), `docs/plan-de-pruebas.md`
  (T-REP-05, T-REP-05b y T-REP-05c), `docs/manual-usuario.md`, `README.md` y
  `docs/plan-implementacion.md` §20.

## Archivos

| Archivo | Cambio |
|---|---|
| `backend/src/modules/reports/pdf.ts` | Renderizador PDF y límite de filas. |
| `backend/src/modules/reports/pdf.spec.ts` | Pruebas unitarias del renderizador. |
| `backend/src/modules/reports/reports.service.ts` | Despacho por formato, filtros y error de límite. |
| `backend/src/modules/reports/reports.controller.ts` | `Content-Type` por formato. |
| `backend/src/modules/reports/dto/reports.dto.ts` | Validación `csv|pdf`. |
| `backend/test/reports.e2e-spec.ts` | PDF, formato inválido y tipo desconocido. |
| `frontend/src/app/features/reports/reports.api.ts` | Descarga por formato y nombre de respaldo. |
| `frontend/src/app/features/reports/reports.models.ts` | `ReportExportFormat`. |
| Páginas de reportes (HTML/TS/spec) | Acciones CSV/PDF y pruebas. |
| `frontend/src/app/core/i18n/es-PE.ts` | Claves de exportación CSV/PDF. |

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
| `npm test` | `backend/` | 19 suites, 158 pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 18 suites, 210 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npm run build` | `backend/` | `nest build` sin errores. |
| `npm run prisma:validate` | `backend/` | Esquema válido. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 76 archivos, 421 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (405.05 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |

La suite E2E se ejecutó con:

```powershell
$env:DATABASE_URL='mysql://root:root@localhost:3307/site_test'
npm run test:e2e
```

## Cobertura de aceptación

- **T-REP-05:** `GET /reports/inventory/export?format=pdf` responde 200,
  `Content-Type: application/pdf`, cuerpo que empieza por `%PDF-`, mismos
  filtros y sin persistencia.
- **T-REP-05b:** `format=xlsx` y formatos desconocidos responden 422
  `VALIDATION_ERROR`; `pdf/export` y `excel/export` responden 404.
- **T-REP-05c:** `pdfRowLimitExceeded` detecta el borde de 5 000 filas (probado
  en `pdf.spec.ts`); el servicio aplica la misma comprobación antes de renderizar
  y responde 422 con `rows` y `limit` sin generar el PDF.
- **Unitarias:** `pdf.spec.ts` (8 pruebas) cubre fechas de calendario e instante,
  acentos, documento vacío, varias páginas, repetición de cabecera y límite.
- **Frontend:** `reports.api.spec.ts` y las pruebas de cada página verifican las
  acciones CSV/PDF, el formato enviado y el nombre de archivo.

## Contrato OpenAPI

`npm run openapi:export` regeneró `docs/api/openapi.yaml` después de cambiar el
DTO. La prueba de contrato (`test/openapi.e2e-spec.ts`, 5 pruebas) pasa con el
documento versionado, por lo que la fuente única sigue sincronizada.

## Pendiente

- **2B Excel:** `format=xlsx` con `exceljs`, hoja con encabezados, autofiltro,
  fechas y números tipados, límite de 100 000 filas y pruebas equivalentes.
- La plantilla PDF no incluye logo, firmas ni formato oficial; cualquier cambio
  requiere una decisión del propietario.
