# Rendimiento (fase 12C)

**Estado:** ejecutado el 2026-12-06. Los seis escenarios T-PER cumplen su
objetivo sobre una base desechable con el volumen de D-22.
**Alcance:** medición de T-PER-01..06, revisión de planes `EXPLAIN` y ajustes de
consulta en alertas y dashboard. No se modifican reglas de negocio ni umbrales.

## Objetivo y volumen

D-22 fija el dimensionamiento del MVP: **10 000 extintores, 100 000 movimientos
y menos de 100 usuarios**. Los objetivos están en `docs/plan-de-pruebas.md` §7 y
se evalúan sobre el percentil 95 (T-PER-06 con 5 iteraciones):

| ID | Escenario | Objetivo |
|---|---|---|
| T-PER-01 | Listado paginado con filtros (10 000 activos) | p95 < 500 ms |
| T-PER-02 | Historial por activo (100 000 movimientos) | p95 < 300 ms |
| T-PER-03 | Dashboard completo | < 1 s |
| T-PER-04 | Alertas por categoría y fecha | p95 < 500 ms |
| T-PER-05 | Búsqueda por código/QR | p95 < 200 ms |
| T-PER-06 | Exportación CSV de 10 000 filas | < 10 s |

## Datos sintéticos

`backend/prisma/perf-seed.ts` genera un escenario determinista (PRNG mulberry32,
semilla `20261206`) y **solo se ejecuta contra la base `site_perf`** (o la que se
indique explícitamente en `PERF_ALLOW_DB`). Nunca usa `site`, `site_test` ni
`site_e2e`.

- 10 000 extintores `EXT-100001`..`EXT-110000` repartidos en 40 áreas
  sintéticas `PERF-AREA-01..40` y el almacén sembrado.
- 100 000 movimientos coherentes (10 por activo): `INGRESO` inicial, `TRASLADO`
  y `RETORNO_ALMACEN` final para los que quedan en almacén.
- 10 000 fechas `EQUIPO` calculadas con la misma regla de negocio
  (`manufacture_date + vida útil` o fecha del fabricante, la más temprana).
- Se conservan los 3 extintores de demostración de `db:seed`; no se duplican
  códigos.
- **No se crean umbrales de alerta**: `days_before` permanece nulo para no
  inventar periodos reglamentarios (D-11). Por eso las alertas solo producen
  `VENCIDO`, `VIGENTE` y `SIN_FECHA_CONFIGURADA`.
- El administrador sembrado queda con `mustChangePassword = false` para que la
  medición HTTP pueda autenticarse.

Las fechas son sintéticas y relativas al día de ejecución: sirven para
dimensionar consultas, no como inventario ni calendario operativo.

## Entorno de medición

| Elemento | Valor |
|---|---|
| CPU | Intel Core i5-8300H, 4 núcleos / 8 hilos, 2.30 GHz |
| RAM | 15.9 GB |
| Sistema | Windows 11 Pro 10.0.26300 |
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| MySQL | 8.4.13 en contenedor `site-mysql`, puerto 3307 |
| Base | `site_perf` desechable, migrada y sembrada |
| API | `node dist/src/main.js`, puerto 3100, `NODE_ENV=test` |

Las mediciones son HTTP reales contra una única instancia de la API y MySQL en
el mismo equipo, con calentamiento previo (2 peticiones por escenario) y sin
carga concurrente.

## Comandos

Orquestación completa (recrea la base, migra, siembra, compila, levanta la API,
mide y revisa `EXPLAIN`):

```powershell
./scripts/perf.ps1
```

Variantes útiles:

```powershell
# Reutilizar site_perf y omitir la compilación
./scripts/perf.ps1 -ReuseDatabase -SkipBuild

# Solo medir o solo revisar planes (API levantada / base sembrada)
cd backend
$env:PERF_ADMIN_PASSWORD='PerfAdmin#2026!'
npm run perf:measure
npm run perf:explain
```

Scripts implicados:

- `backend/prisma/perf-seed.ts` (`npm run perf:seed`): volumen sintético.
- `backend/scripts/perf-measure.mjs` (`npm run perf:measure`): p50, p95, máximo,
  bytes medios y validación de la respuesta.
- `backend/scripts/perf-explain.mjs` (`npm run perf:explain`): planes `EXPLAIN`.
- `scripts/perf.ps1`: orquestación y limpieza del proceso.

## Resultados

Ejecución completa del 2026-12-06 (semilla en 41.5 s; sin errores):

| ID | p50 | p95 | Máx. | Objetivo | Respuesta media | Resultado |
|---|---|---|---|---|---|---|
| T-PER-01 | 26.4 ms | **30.3 ms** | 32.9 ms | 500 ms | 25.0 kB | PASS |
| T-PER-02 | 20.4 ms | **24.3 ms** | 30.3 ms | 300 ms | 8.5 kB | PASS |
| T-PER-03 | 262.0 ms | **351.6 ms** | 392.9 ms | 1 000 ms | 6.3 kB | PASS |
| T-PER-04 | 275.0 ms | **317.1 ms** | 360.6 ms | 500 ms | 21.2 kB | PASS |
| T-PER-05 | 79.2 ms | **135.3 ms** | 151.3 ms | 200 ms | 1.2 kB | PASS |
| T-PER-06 | 1 053.9 ms | **1 250.7 ms** | 1 250.7 ms | 10 000 ms | 1.87 MB | PASS |

T-PER-01..05 usan 20 iteraciones; T-PER-06, 5. El CSV de 10 000 filas se genera
en memoria y se sirve completo; no fue necesario streaming para cumplir el
objetivo.

## Planes de ejecución

Salida de `npm run perf:explain`:

| Consulta | Tabla | Tipo | Índice | Filas estimadas | Extra |
|---|---|---|---|---|---|
| Listado por estado (T-PER-01) | `extinguishers` | `index` | `extinguishers_asset_code_key` | 50 | `Using where` |
| Historial por activo (T-PER-02) | `movements` | `ref` | `movements_extinguisher_id_moved_at_idx` | 1 | `Backward index scan` |
| Código de activo (T-PER-05) | `extinguishers` | `const` | `extinguishers_asset_code_key` | 1 | `Using index` |
| Alertas EQUIPO (T-PER-04) | `due_dates` | `ref` | `due_dates_event_type_due_date_idx` | ~4 900 | — |
| Conteo del dashboard (T-PER-03) | `extinguishers` | `index` | `extinguishers_logistics_status_idx` | ~8 900 | `Using where; Using index` |

No se añadieron índices nuevos: los existentes cubren los accesos. El listado
recorre el índice de `asset_code` y filtra por estado (50 filas leídas); el
historial usa el índice compuesto por activo y fecha con escaneo inverso; el
código y la alerta son accesos directos.

## Ajustes realizados

La primera medición con el código de la fase 7 dejó **T-PER-04 en 913 ms**
(objetivo 500 ms) y **T-PER-03 en 907 ms**, cerca del límite de 1 s. El coste
estaba en `AlertsService`, que cargaba los 10 000 activos con sus relaciones
anidadas y luego construía 10 000–50 000 filas en memoria:

1. **Consultas separadas en lugar de relaciones anidadas.** La carga anidada de
   Prisma (`currentLocation`, `currentExternalParty` y `dueDates` por activo)
   medía ~560–640 ms; dos consultas planas (activos y fechas) midieron
   ~260–320 ms. `loadDueDates` filtra por las categorías habilitadas y por la
   misma condición de activos (estado, ubicación, código) para no perder
   semántica.
2. **Hidratación solo de la página.** La ubicación y el tercero se cargan
   únicamente para los activos de la página devuelta (máximo `pageSize`), no para
   los 10 000. `summary` ya no carga esas relaciones porque solo cuenta estados.
3. **Mapa por activo y categoría.** Se sustituye la búsqueda lineal
   `dueDates.find(...)` por un `Map` con clave `extinguisherId:eventType`.

Tras el ajuste, T-PER-04 bajó de 913 ms a 317–437 ms de p95 según la ejecución y
T-PER-03 de 907 ms a ~350–380 ms. No cambian reglas, estados, umbrales ni el
contrato de la API.

## Limitaciones e interpretación

- Los tiempos varían entre ejecuciones por caché, antivirus y carga del equipo.
  En esta máquina T-PER-04 se midió entre 317 ms y 437 ms de p95 y T-PER-05 entre
  101 ms y 135 ms; el margen frente a sus objetivos es suficiente pero menor que
  el de los demás escenarios.
- Los datos son sintéticos y calientes (misma base recién sembrada). Un arranque
  en frío o un disco más lento pueden aumentar los valores.
- La medición es secuencial y de una sola instancia. No sustituye una prueba de
  carga concurrente con decenas de usuarios; D-22 asume menos de 100 usuarios y
  el límite de login es en memoria por instancia.
- La fecha `EQUIPO` sintética no representa vencimientos reales. En producción,
  los umbrales y fechas provienen de documentos y responsables autorizados.
- Si el volumen supera 10× lo previsto (D-22), se deben revisar índices,
  paginación y estrategia de exportación antes de asumir estos resultados.

## Evidencia

- Consolidado de la fase: `docs/evidencias/fase-12.md`.
- Objetivos y estado de casos: `docs/plan-de-pruebas.md` §7.
- Plan de la fase: `docs/plan-implementacion.md` §15 (implementación 12C).
