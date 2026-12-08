# Evidencia de la fase 12

**Fecha de ejecución:** 2026-12-05 (12A), 2026-12-06 (12B y 12C) y 2026-12-07
(12D), hora local `America/Lima`; los logs de respaldo usan UTC.
**Alcance de esta entrega:** subfases 12A (E2E de aceptación E2E-01, E2E-02 y
E2E-03), 12B (seguridad T-SEC-01..17, cabeceras, HTTPS, CORS y dependencias),
12C (rendimiento T-PER-01..06 con volumen sintético) y 12D (migraciones
reproducibles, respaldo cifrado y restauración T-MIG-01..10). La subfase 12E
(configuración de producción, runbook y manual) queda pendiente.

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| MySQL (contenedor `site-mysql`) | 8.4.13, puerto 3307 |
| Navegador E2E | Chromium (Playwright) |
| Base E2E | `site_e2e` desechable, migrada y sembrada |
| Base de rendimiento | `site_perf` desechable, migrada y sembrada (10 000 activos) |
| OpenSSL (Git Bash) | 3.2.4 |
| mysqldump (contenedor) | 8.4.13 |

## Comandos ejecutados y resultado

### Frontend (12A)

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run typecheck` | `frontend/` | Sin errores (`app`, `spec` y `e2e`). |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run e2e` | `frontend/` | 8 archivos, 51 pruebas aprobadas (3.0 min). |

La suite completa se ejecutó con:

```powershell
$env:E2E_SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'
$env:E2E_ADMIN_PASSWORD='E2eAdmin#2026final'
npm run e2e
```

### Backend y frontend (12B)

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm run lint` | `backend/` | Sin errores. |
| `npm test -- --runInBand` | `backend/` | 18 suites, 150 pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json --runInBand` | `backend/` | 17 suites, 205 pruebas aprobadas (667 s). |
| `npx jest ... test/movements.e2e-spec.ts` | `backend/` | 34 pruebas aprobadas (93 s), re-ejecutada tras ajustar T-SEC-09. |
| `npm run build` | `backend/` | `nest build` sin errores. |
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run test:ci` | `frontend/` | 76 archivos, 414 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada en `dist/frontend` (404.99 kB inicial). |
| `npm run check:pwa` | `frontend/` | Service worker, manifiesto e iconos presentes. |
| `npm run e2e` | `frontend/` | 8 archivos, 51 pruebas aprobadas (3.1 min) sobre base `site_e2e` recreada. |
| `npm audit --omit=dev` | `backend/` | 0 críticas, 4 altas de `@prisma/config` (excepción documentada). |
| `npm audit --omit=dev` | `frontend/` | 0 críticas, 0 altas, 0 moderadas. |

La suite backend se ejecutó con:

```powershell
$env:DATABASE_URL='mysql://root:root@localhost:3307/site_test'
npx jest --config ./test/jest-e2e.json --runInBand
```

## Cobertura de aceptación (12A)

### E2E-01 — Ciclo completo principal

`frontend/e2e/acceptance.spec.ts` recorre, en modo serial y con usuarios reales:

1. `ALMACEN` da de alta el extintor en el almacén desde la interfaz.
2. Se visualiza la etiqueta (QR solo con `asset_code`) y se localiza el activo por
   entrada manual en la pantalla de escaneo.
3. `ALMACEN` registra una salida al área y consulta ubicación, estado e historial.
4. `SEGURIDAD` registra una inspección con checklist y próxima fecha.
5. `ADMIN` configura el umbral de «Próxima inspección» en 30 días y verifica la
   alerta `POR_VENCER` del activo.
6. `ALMACEN` envía a un taller interno; `SEGURIDAD` registra el servicio con
   certificado y próxima fecha; `ALMACEN` registra el retorno y cierra la orden.
7. `SEGURIDAD` da de baja el activo: desaparece del inventario operativo y
   conserva ficha e historial.
8. `CONSULTA` recibe 403 al intentar un movimiento y la interfaz redirige a sin
   permiso.
9. `ADMIN` revisa la auditoría filtrada por `EXTINGUISHER` y
   `EXTINGUISHER_RETIRED`.

### E2E-02 — Errores y recuperación

`frontend/e2e/resilience.spec.ts` cubre:

- Cámara denegada (`NotAllowedError` inyectado) y uso del campo manual.
- Código inexistente con aviso y sin alta.
- Origen incorrecto: la API devuelve `ORIGIN_MISMATCH` y no crea movimiento.
- Conflicto de origen en la interfaz: otra sesión mueve el activo, el asistente
  muestra el error y no confirma un segundo movimiento.
- Doble clic en confirmar: una sola `SALIDA`.
- Pérdida de red simulada: error visible, sin mensaje de éxito y sin movimiento.
- Refresh inválido: 401 en la petición y en el refresh; la aplicación vuelve a
  `/login` una sola vez, conserva `returnUrl` y permite iniciar sesión de nuevo.

### E2E-03 — Permisos

`frontend/e2e/permissions.spec.ts` verifica en interfaz y API:

- `CONSULTA`: lee ficha y etiqueta; no ve acciones de escritura y recibe 403 en
  movimientos, inspecciones y baja. La ruta del asistente redirige a sin permiso.
- `ALMACEN`: puede crear movimientos, pero no ve ni ejecuta baja, ajuste o cambio
  de condición; las rutas y la API responden con rechazo.
- `SEGURIDAD`: ve y usa inspección, cambio de condición y baja; no accede a
  administración de usuarios y `POST /users` devuelve 403.
- `ADMIN`: accede a usuarios, roles y configuración.
- Usuario inactivo: login API 401 y mensaje genérico en la interfaz, sin revelar
  si el correo existe.

## Controles de seguridad (12B)

- `backend/src/app-setup.ts` centraliza Helmet, CORS, cookies, `trust proxy`,
  validación y redirección HTTPS; `main.ts` y `createTestApp` usan la misma
  configuración.
- Cabeceras verificadas: `X-Content-Type-Options: nosniff`, `X-Frame-Options:
  DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy:
  same-origin`, sin `X-Powered-By`; CSP restrictiva y HSTS en producción.
- Redirección 308 de HTTP a HTTPS, con `PUBLIC_ORIGIN` o el `Host` validado por
  el proxy; `TRUST_PROXY_HOPS` reconoce el TLS terminado en el proxy.
- Validación de entorno: en producción se rechazan cookies inseguras, secretos
  cortos, `PUBLIC_ORIGIN` no HTTPS y valores inválidos de proxy.
- CORS exacto: un origen no listado no recibe `Access-Control-Allow-Origin`.
- Pruebas nuevas: `app-setup.spec.ts` (cabeceras, HSTS y redirección),
  `security.e2e-spec.ts` (CORS), T-SEC-03 y T-SEC-04 en
  `extinguishers.e2e-spec.ts`, y T-SEC-05 en la ficha del extintor.
- Dependencias: `npm audit fix` eliminó la crítica de `cross-spawn`; quedan 4
  altas de `@prisma/config` en backend, documentadas como excepción porque el CLI
  no está en el camino HTTP. El frontend de producción queda sin hallazgos.
- `docker-compose.yml` publica MySQL solo en `127.0.0.1`; la configuración de
  producción exige red privada o túnel cifrado (D-23).

La matriz completa T-SEC-01..17, la configuración de producción y la excepción de
dependencias están en `docs/seguridad.md`.

## Rendimiento (12C)

Ejecución completa con `./scripts/perf.ps1` sobre `site_perf` (10 000
extintores, 100 000 movimientos y 10 000 fechas `EQUIPO`; semilla determinista
`20261206`):

| ID | p50 | p95 | Máx. | Objetivo | Resultado |
|---|---|---|---|---|---|
| T-PER-01 | 26.4 ms | 30.3 ms | 32.9 ms | 500 ms | PASS |
| T-PER-02 | 20.4 ms | 24.3 ms | 30.3 ms | 300 ms | PASS |
| T-PER-03 | 262.0 ms | 351.6 ms | 392.9 ms | 1 000 ms | PASS |
| T-PER-04 | 275.0 ms | 317.1 ms | 360.6 ms | 500 ms | PASS |
| T-PER-05 | 79.2 ms | 135.3 ms | 151.3 ms | 200 ms | PASS |
| T-PER-06 | 1 053.9 ms | 1 250.7 ms | 1 250.7 ms | 10 000 ms | PASS |

Comandos:

```powershell
# Recrea site_perf, migra, siembra 10k/100k, compila, mide y revisa EXPLAIN
./scripts/perf.ps1

# Reutiliza la base y omite la compilación
./scripts/perf.ps1 -ReuseDatabase -SkipBuild
```

`EXPLAIN` confirmó los índices esperados: `asset_code` para el listado y la
búsqueda por código, `(event_type, due_date)` para alertas,
`(extinguisher_id, moved_at)` para el historial y `logistics_status` para los
conteos del dashboard. No se añadieron índices nuevos.

El ajuste que corrigió T-PER-04 (913 ms → 317 ms de p95 en la ejecución final) y
mejoró T-PER-03 (907 ms → 352 ms) está en `AlertsService`: se separaron las
consultas de activos y fechas en lugar de la carga anidada de Prisma, la
ubicación y el tercero se hidratan solo para la página devuelta y las fechas se
indexan en un `Map`. No se alteraron reglas ni contratos.

El detalle de volumen, entorno, planes y limitaciones está en
`docs/rendimiento.md`.

## Migración, respaldo y restauración (12D)

### Migraciones reproducibles

```powershell
cd backend
npm run db:verify-migrations
```

| Comprobación | Resultado |
|---|---|
| Base desechable | `site_mig_test` creada y eliminada al final. |
| Migración desde cero (T-MIG-01) | `0001_init` aplicada sobre base vacía. |
| `prisma validate` (T-MIG-03) | Esquema válido, sin errores. |
| Semilla (T-MIG-04) | 3 extintores, 4 ubicaciones, roles y permisos; `days_before` nulo. |
| Migración incremental (T-MIG-02) | `20991231235959_probe` aplicada sobre una copia temporal del esquema; datos intactos y una migración más. |
| Idempotencia | El segundo `migrate deploy` no reaplicó migraciones ni alteró datos. |
| Constraint (T-MIG-07) | `npm run test:integration`: 1 suite, **33 pruebas aprobadas** en 32.5 s. |

La prueba incremental usa una migración ficticia porque hoy solo existe
`0001_init`; no se altera el esquema real.

### Respaldo, restauración y cronometraje

Simulacro sobre `site_perf` (10 003 extintores, 100 003 movimientos, 10 000
fechas `EQUIPO`, 44 ubicaciones) con clave de prueba en un directorio temporal:

| Paso | Resultado real |
|---|---|
| Respaldo (T-MIG-08) | 51 944 176 bytes cifrados con AES-256-CBC/PBKDF2 (200 000 iteraciones) en **2 s**; `.sha256` y `.meta` generados. |
| Fallo forzado | Base inexistente: código 2, archivo parcial descartado, `BACKUP_FAILURE_HOOK` ejecutado. |
| Restauración (T-MIG-05/09) | Base limpia `site_restore` en **13 s** en total (12 s de descifrado e importación); 21 tablas y 1 migración aplicada. |
| Conteos | **21 tablas comparadas, 0 diferencias** (10 003 activos, 100 003 movimientos, 10 000 fechas, 44 ubicaciones). |
| Migraciones | `prisma migrate status` contra `site_restore`: «Database schema is up to date!». |
| Cifrado (T-MIG-10) | Cabecera `Salted__`; 0 coincidencias de `CREATE TABLE` en claro; SHA-256 coincide; clave errónea rechazada. |
| API restaurada (T-MIG-06) | `NODE_ENV=production` contra `site_restore`: `/health` ok, login de `admin@site.local`, listado con `meta.total=10003`, primer activo `EXT-000001` en `EN_ALMACEN`. |

El RTO medido es de segundos frente al objetivo de 4 h; el RPO de 24 h se cubre
con la programación diaria. Los permisos `0600` se aplican en Linux; en Windows
el ACL del archivo solo admite SYSTEM, Administradores y el usuario.

El procedimiento, las variables, la programación con cron/systemd, la copia
externa y las limitaciones están en `docs/respaldo-y-restauracion.md`.

## Decisiones y suposiciones aplicadas

- Los usuarios de rol se crean por API con contraseña temporal, se cambia la
  contraseña y se comprueba el login final; no se reutilizan sesiones.
- Cada prueba usa un contexto limpio de Playwright y el ciclo E2E-01 comparte
  estado por modo serial.
- El umbral de «Próxima inspección» se configura a 30 días y la inspección usa una
  fecha a 10 días; no se asume ningún periodo reglamentario.
- Los datos son ficticios y se ejecutan solo contra la base desechable `site_e2e`.
- En producción se asume TLS terminado en un proxy (D-23); por eso el backend
  escucha HTTP y confía en `X-Forwarded-Proto` según `TRUST_PROXY_HOPS`.

## Limitaciones registradas

- La expiración real de la cookie de refresh no se puede provocar desde fuera del
  navegador porque es `HttpOnly` y el access token vive en memoria. E2E-02.6
  simula la cadena 401 + refresh 401 con intercepción de red; la rotación y
  reutilización reales se cubren en `backend/test/auth.e2e-spec.ts`
  (T-AUT-04/05/07).
- La cámara denegada se simula reemplazando `getUserMedia`; no se dispone de una
  cámara física en el entorno de CI.
- E2E-01 usa las ubicaciones y el tipo sembrados; el alta de catálogos y
  ubicaciones se cubre en `admin.spec.ts`.
- T-SEC-17 se valida por configuración y revisión de despliegue, no desde la
  máquina de desarrollo.
- El límite de login es en memoria y asume una sola instancia.
- La migración incremental de 12D se prueba con una migración ficticia en una
  copia temporal del esquema, porque solo existe `0001_init`; al añadir
  migraciones reales debe repetirse `npm run db:verify-migrations`.
- El respaldo no incluye *point-in-time recovery* ni binlogs: el RPO depende del
  respaldo diario. La copia fuera del sitio es un paso operativo (S-12D-2).
- La restauración no es transaccional: una interrupción deja la base destino a
  medias y exige repetirla con `RESTORE_DROP_EXISTING=1`.
- En Git Bash sobre NTFS, `chmod 600` se emula como `644`; el ACL real restringe
  el acceso. En Linux los permisos son `0600`.

## Pendiente para completar la fase 12

- 12E: configuración de producción, runbook, manual de usuario y evidencia final
  de la puerta H9.
