# Plan de implementación por fases — SITE

> **Estado:** propuesta para aprobación. **No se inicia ninguna fase de código de producción hasta que el propietario apruebe el análisis, los documentos y las decisiones bloqueantes.**
>
> **Principio:** cada fase es un corte vertical pequeño, verificable y con pruebas. No se implementa “todo el backend” ni “todo el frontend” de una vez. Cada fase termina con lint, typecheck, pruebas, build y evidencia real.

---

## 1. Estrategia

1. **Primero decisiones y entorno; luego datos; luego backend; luego frontend; luego E2E.**
2. **La base de datos y las reglas transaccionales se estabilizan antes de la UI.**
3. **Cada fase produce algo demostrable:** un endpoint probado, una pantalla conectada a la API real, un flujo E2E.
4. **No se avanza con pruebas rojas o no ejecutadas.** Si una prueba no existe, se dice y se crea.
5. **Los datos de desarrollo son ficticios y están separados de producción.**
6. **Los cambios de alcance se registran y se reestiman.**

---

## 2. Resumen de fases

| Fase | Nombre | Depende de | Esfuerzo relativo | Entregable principal |
|---|---|---|---:|---|
| 0 | Preparación, decisiones y entorno | Aprobación de documentos | S | Repositorio, apps vacías, CI, configuración, MySQL. |
| 1 | Modelo de datos y migración inicial | Fase 0 + D-01/02/15/26 | M | Esquema Prisma, migración, constraints, seed. |
| 2 | Autenticación, RBAC y auditoría base | Fase 1 + D-06/07/27 | M | Login, refresh, permisos, auditoría. |
| 3 | Ubicaciones y catálogos | Fase 2 + D-02 | M | CRUD de sedes y de sus almacenes, taller y áreas (dos niveles), tipos y proveedores. |
| 4 | Extintores, código, QR y alta inicial | Fase 3 + D-03/04/05/16/26b | L | Ficha, código, QR, etiqueta, `INGRESO` inicial. |
| 5 | Motor de movimientos | Fase 4 + D-08/08b/09/13/17/26b | L | Salida, traslado, retorno, baja, ajuste, historial. |
| 6 | Mantenimiento, inspecciones y fechas | Fase 5 + D-10/13/18/28 | L | Órdenes, servicios, retornos, inspecciones, `due_dates`. |
| 7 | Alertas, dashboard y reportes | Fase 6 + D-11/12/19 | M | Alertas, umbrales, resumen, reportes y CSV. |
| 8 | Frontend: base, login y shell | Fase 2 + Fase 7 (API estable) | M | Login, layout, guards, API client, accesibilidad base. |
| 9 | Frontend: inventario y QR | Fase 8 + Fase 4 | L | Lista, ficha, alta, escaneo, etiqueta. |
| 10 | Frontend: operaciones y administración | Fase 9 + Fases 5–7 | L | Movimientos, mantenimiento, inspecciones, alertas, reportes, admin. |
| 11 | Operación sin conexión (PWA) | Fase 10 + D-14 | L | Caché de lectura, borradores cifrados, sincronización y conflictos. |
| 12 | E2E, seguridad, rendimiento y despliegue | Fase 11 | L | Suite completa, hardening, backups, runbook. |

**MVP demostrable:** fases 0–11. **Listo para producción:** fase 12 aprobada.

---

## 3. Fase 0 — Preparación, decisiones y entorno

### Objetivo

Crear un repositorio limpio, reproducible y verificable, con las decisiones bloqueantes registradas, antes de escribir reglas de negocio.

### Dependencias

- Aprobación de la documentación de análisis (2026-11-10).
- **Solo D-01 (single-tenant) y D-15 (zona horaria)** para la configuración inicial. Las decisiones D-03, D-04, D-05, D-07, D-09, D-10, D-16, D-17, D-18, D-24 y D-31 ya fueron aprobadas y se aplican en sus fases.
- El ajuste de dependencias fue autorizado por el propietario el 2026-11-10.

### Alcance

- Inicializar Git y `.gitignore` (incluir `.env`, `node_modules`, `dist`, artefactos).
- Estructura `backend/`, `frontend/`, `docs/`, `scripts/`.
- Backend NestJS con TypeScript estricto, lint, typecheck, test, build y health check.
- Frontend Angular con standalone components, lint, typecheck, test, build.
- MySQL 8 local y/o `docker-compose.yml` opcional; documentar ambas rutas.
- `.env.example` con nombres de variables y valores ficticios.
- CI (GitHub Actions u equivalente) con lint, typecheck, test, build, validación del esquema Prisma y comprobación de conexión a MySQL. La migración desde cero se ejecutará cuando existan modelos (fase 1).
- Swagger base y documento OpenAPI inicial.
- `docs/evidencias/` para registrar ejecuciones.
- Registrar decisiones aprobadas en `decisiones-pendientes.md`.

### Archivos esperados

```text
.gitignore
README.md
docker-compose.yml
.env.example
scripts/
  db-reset.sh
  verify.sh
backend/
  package.json
  tsconfig.json
  nest-cli.json
  eslint.config.*
  src/main.ts
  src/app.module.ts
  src/modules/health/
  test/
frontend/
  package.json
  angular.json
  tsconfig.json
  src/app/app.config.ts
  src/app/app.routes.ts
  src/app/features/auth/login/
docs/
  evidencias/
  api/openapi.yaml
```

### Criterios de aceptación

- `git status` limpio después del primer commit.
- Backend y frontend compilan desde cero.
- `GET /api/v1/health` responde 200.
- MySQL 8 responde y la conexión se configura por `.env`.
- CI ejecuta lint, typecheck, test y build sin secretos.
- No hay contraseñas, tokens ni datos reales en el repositorio.
- Versiones exactas registradas en `package.json`/`package-lock.json`.
- Decisiones aprobadas documentadas con fecha y responsable.

### Estado de ejecución (2026-11-11)

Implementado y verificado: estructura, backend, frontend, `docker-compose.yml`,
`.env.example`, scripts, CI, Swagger/OpenAPI y evidencias. Pasaron lint, typecheck,
pruebas unitarias, pruebas e2e, build y `prisma validate` en ambos proyectos;
`GET /api/v1/health` respondió 200; MySQL 8.4.13 arrancó en Docker con
`health=healthy` y la conexión se validó con `prisma db execute`.

Nota de entorno: el puerto 3306 estaba ocupado por un MySQL local, así que el
contenedor se publicó en 3307 mediante `MYSQL_PORT`. Evidencia completa en
`docs/evidencias/fase-0.md`.

### Pruebas

- Smoke test de health.
- Build de backend y frontend.
- Test trivial de configuración.
- Validación de que `.env` no está versionado.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Versiones incompatibles (Node/Angular/Nest/Prisma) | Verificar matriz de compatibilidad al crear; fijar versiones; CI. |
| Entorno Windows/Linux distinto | Scripts documentados; CI en Linux; no depender de rutas absolutas. |
| Fuga de secretos | `.gitignore`; `.env.example`; revisión antes del commit. |
| CI sin MySQL | Servicio MySQL 8 en CI o testcontainers. |

### Verificación

```bash
# Backend
npm run lint && npm run typecheck && npm run test && npm run build
# Frontend
npm run lint && npm run typecheck && npm run test && npm run build
# Salud
curl http://localhost:3000/api/v1/health
```

> Aún no ejecutado; se ejecutará al crear el proyecto.

---

## 4. Fase 1 — Modelo de datos y migración inicial

### Objetivo

Materializar el ERD aprobado en Prisma/MySQL, con restricciones, índices y datos de desarrollo reproducibles.

### Dependencias

- Fase 0.
- D-01 (single/multi-tenant), D-02 (ubicaciones, aprobada), D-14 (dispositivos y captura offline, aprobada), D-15 (zona horaria), D-22 (índices por volumen), D-25 (sin tablas de lote), D-26 (enum de condición, aprobada), D-29 (costos opcionales), D-31 (taller interno).

### Alcance

- `schema.prisma` con todas las entidades del MVP: usuarios, roles, permisos, refresh tokens, idempotencia, dispositivos, ubicaciones, tipos, proveedores, extintores, movimientos, órdenes, servicios, inspecciones, fechas objetivo, umbrales, auditoría, contadores.
- Cambios aprobados a incluir: `LocationType` del MVP reducido a `SEDE`, `ALMACEN`, `AREA` y `TALLER`; dos niveles con nombre único por sede (D-02); `movements.entry_source`, `maintenance_orders.provider_id` nullable + `workshop_location_id` con `CHECK` de exclusividad (D-31); `maintenance_services.cost`/`currency` opcionales con `CHECK` de coherencia (D-29); `devices` y campos `client_uuid`, `capture_mode`, `device_id`, `synced_at` (D-14); sin tablas de lote (D-25).
- Enums y relaciones.
- Migración inicial.
- SQL manual para `CHECK`, columna generada `active_key` y índices especiales.
- Seed de desarrollo: usuarios ficticios, ubicaciones, tipos, proveedores, extintores de ejemplo; sin umbrales ni fechas inventadas.
- Documento `docs/modelo-entidad-relacion.md` actualizado si la migración revela ajustes.

### Archivos esperados

```text
backend/prisma/schema.prisma
backend/prisma/migrations/0001_init/migration.sql
backend/prisma/seed.ts
backend/src/prisma/prisma.module.ts
backend/src/prisma/prisma.service.ts
backend/test/jest-integration.json
backend/test/integration/global-setup.ts
backend/test/integration/constraints.integration-spec.ts
docs/modelo-entidad-relacion.md
```

### Criterios de aceptación

- `prisma validate` sin errores.
- `prisma migrate deploy` desde base vacía crea todas las tablas, enums, FKs e índices.
- Restricciones C-01 a C-19 verificadas con pruebas de integración.
- Seed ejecutable dos veces sin duplicar (idempotente) o con reset controlado.
- ERD y migración coinciden.
- No se siembran periodos ni fechas técnicas inventadas.

### Pruebas

- T-MIG-01, T-MIG-02, T-MIG-03, T-MIG-04, T-MIG-07.
- Integración: duplicado de `asset_code`, placement inconsistente, orden activa duplicada, `days_before` negativo.
- Verificación de que `movements`, `inspections`, `maintenance_services` y `audit_logs` no tienen `updated_at` ni endpoints de borrado.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| `CHECK`/columna generada no soportada por Prisma | SQL manual en migración; prueba desde cero. |
| FKs circulares movimientos/órdenes | Orden de inserción documentado; transacción; pruebas. |
| Enums rígidos | `TechnicalCondition` es fijo (D-26); documentar migración y pruebas si se agrega un valor. |
| Zona horaria | Guardar UTC; pruebas de borde. |

### Verificación

```bash
npx prisma validate
npx prisma migrate deploy
npx prisma db seed
npm run test:integration -- --runInBand
```

### Estado de ejecución (2026-11-16)

Implementado:

- `backend/prisma/schema.prisma`: 20 modelos, 16 enums, `@@map`/`@map`, índices y `onDelete: Restrict`.
- `backend/prisma/migrations/0001_init/migration.sql`: DDL generado por Prisma + SQL manual para 14 `CHECK`, columna generada `active_key` y su índice único.
- `backend/prisma/seed.ts`: semilla idempotente (26 permisos, 4 roles y su matriz, administrador, 4 ubicaciones, 2 tipos, 1 proveedor, 3 extintores con movimiento de ingreso, 5 umbrales con `days_before = NULL`, 2 contadores).
- `backend/src/prisma/prisma.module.ts` y `prisma.service.ts`, registrados en `app.module.ts`.
- `backend/test/jest-integration.json`, `test/integration/global-setup.ts` y `constraints.integration-spec.ts`.

Resultados reales de la verificación:

| Comando | Resultado |
|---|---|
| `npx prisma validate` | Esquema válido. |
| `npx prisma migrate deploy` sobre `site` vacía | 21 tablas (20 modelos + `_prisma_migrations`), 14 `CHECK`, 44 FK, `active_key` `STORED GENERATED`. |
| `npx prisma db seed` dos veces | Mismos conteos: 1 usuario, 4 roles, 26 permisos, 65 role_permissions, 4 ubicaciones, 3 extintores, 3 movimientos, 5 umbrales con `days_before` nulo y 0 filas en `due_dates`. |
| `npm run test:integration` | 33 pruebas, 33 correctas (C-01..C-15, C-17, C-18, C-19). |
| `npm run lint` | Sin errores. |
| `npm run typecheck` | Sin errores. |
| `npm test` | 6 pruebas, 6 correctas. |
| `npm run test:e2e` | 2 pruebas, 2 correctas. |
| `npm run build` | Compila. |

Desviaciones y notas:

- No se creó `backend/prisma/seed-data/`: una sola semilla `prisma/seed.ts` cubre el alcance.
- Se añadió `bcryptjs` (coste 12) para que el administrador sembrado tenga un hash real, conforme a D-06b. La contraseña se toma de `SEED_ADMIN_PASSWORD` o se genera y muestra una sola vez.
- C-16 y la validación de nombres de sede de C-17 son reglas de servicio: se prueban en la fase que implemente esos servicios. El `UNIQUE(parent_id, name)` de las hijas sí queda cubierto.
- C-02 usa `REGEXP_LIKE(..., 'c')` porque la colación *case-insensitive* aceptaría códigos en minúsculas (ver `modelo-entidad-relacion.md` §9.1).
- `active_key` no se declara en `schema.prisma`; la diferencia que reporta `prisma migrate diff` es esperada y no debe aplicarse.

---

## 5. Fase 2 — Autenticación, RBAC y auditoría base

### Objetivo

Permitir acceso seguro y sentar la base de autorización y trazabilidad que usarán todos los módulos.

### Dependencias

- Fase 1.
- D-06 (auth, aprobada: local con `AuthProvider` desacoplado), D-06b (política de contraseñas, aprobada: 12–128, sin caducidad ni MFA), D-07 (roles, aprobada), D-27 (condición, aprobada: `SEGURIDAD` y `ADMIN`).

### Alcance

- Login, refresh rotativo, logout, `/me`, cambio de contraseña.
- Interfaz `AuthProvider` con implementación `LOCAL`; sin endpoints de SSO en el MVP.
- Validador de contraseñas: 12–128 caracteres, sin composición obligatoria, rechazo de contraseñas comunes.
- Hash Argon2id o bcrypt costo ≥12.
- Usuarios, roles, permisos y asignación.
- Guards de autenticación y permisos.
- Rate limit de login/refresh.
- Auditoría base (acción, actor, entidad, antes/después, request ID).
- Usuario administrador inicial por script seguro, no por contraseña hardcodeada.

### Archivos esperados

```text
backend/src/modules/auth/
backend/src/modules/users/
backend/src/common/guards/
backend/src/common/decorators/
backend/src/common/interceptors/
backend/src/modules/audit/
backend/test/auth.e2e-spec.ts
backend/test/rbac.e2e-spec.ts
```

### Criterios de aceptación

- Login válido devuelve access token y cookie refresh.
- Refresh rota y revoca el anterior; reutilización revoca la familia.
- Logout revoca.
- Usuario inactivo no accede.
- 401 sin token; 403 sin permiso.
- Contraseña nunca en texto plano ni en logs/auditoría.
- Rate limit de login funciona.
- Auditoría de login, cambios de usuario/rol y permisos.
- La sesión y los permisos no dependen del proveedor de identidad; sustituirlo por un doble en pruebas no cambia el resultado.
- La política de contraseñas de D-06b se aplica en el backend, no solo en el formulario.

### Pruebas

- T-AUT-01 a T-AUT-18.
- T-SEC-01, T-SEC-02, T-SEC-06, T-SEC-07, T-SEC-11, T-SEC-12, T-SEC-13.
- Unitarias de permisos y hash.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Refresh token mal almacenado | Cookie `HttpOnly`/`Secure`/`SameSite`; hash en DB; rotación. |
| Bucles de refresh en frontend | Fase 8: refresh single-flight y logout ante 401. |
| Permisos inconsistentes | Matriz aprobada; pruebas 403 por endpoint. |
| Bloqueo de cuentas | Rate limit temporal, no bloqueo permanente por defecto. |

### Verificación

```bash
npm run test -- auth
npm run test:e2e -- auth
npm run lint && npm run typecheck && npm run build
```

### Estado de ejecución (2026-11-16)

Implementado:

- `backend/src/modules/auth/`: `AuthProvider` + `LocalAuthProvider`, login, refresh rotativo, logout, `/me`, cambio de contraseña, política de contraseñas, rate limit y emisión de tokens.
- `backend/src/modules/users/`: CRUD de usuarios (sin borrado físico), roles, catálogo de permisos y reemplazo de la matriz de permisos.
- `backend/src/modules/audit/`: registro append-only y consulta paginada en `GET /audit-logs`.
- `backend/src/common/`: guards (`JwtAuthGuard`, `PasswordChangeGuard`, `PermissionsGuard`), decoradores, contrato de error, `requestId` y filtro global.
- `backend/src/app.module.ts` y `backend/src/main.ts`: `JwtModule` global, guards globales, filtro global, middleware de `requestId`, `cookie-parser`, CORS con credenciales y `ValidationPipe` con 422.
- `backend/test/auth.e2e-spec.ts`, `rbac.e2e-spec.ts`, `e2e-fixtures.ts`, `e2e-app.ts`, `e2e-env.ts`, `jest-e2e.json` y `src/modules/auth/password-policy.spec.ts`.

Resultados reales de la verificación:

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores. |
| `npm run typecheck` | Sin errores. |
| `npm test` | 16 pruebas, 16 correctas (entorno + política de contraseñas). |
| `npm run test:e2e` | 26 pruebas, 26 correctas (auth, RBAC y auditoría). |
| `npm run test:integration` | 33 pruebas, 33 correctas (sin regresiones). |
| `npm run build` | Compila. |

Cobertura de pruebas:

- T-AUT-01, 02, 03, 04, 05, 06, 08, 09, 10, 11, 12, 13, 17 y 18.
- T-AUT-15 y T-AUT-16 como pruebas unitarias de la política de contraseñas.
- T-SEC-01, 02, 06, 07, 09, 11, 12 y 13.
- Validación de DTO con 422 y formato `{ error: { code, message, details?, requestId } }`.

Desviaciones y notas:

- **Refresh token opaco, no JWT.** Se guarda solo su hash SHA-256 en `refresh_tokens`; la rotación revoca el anterior y la reutilización revoca la familia completa.
- **Access token ligado a la sesión.** El JWT incluye `sub` y `sid` (familia de refresh). En cada solicitud se recargan usuario, estado y permisos desde la base; un usuario desactivado o una sesión revocada pierden acceso de inmediato.
- **Rate limit de login en memoria.** Es un contador por IP y por correo con ventana deslizante. El MVP corre en una sola instancia; con varias instancias debe moverse a un almacén compartido. El login exitoso limpia solo el contador del correo, no el de la IP.
- **Auditoría de fallo best-effort.** Si no se puede escribir el registro de un login fallido, la respuesta sigue siendo 401 y el problema se registra en el log del servidor.
- **Origen en refresh/logout.** Además de `SameSite=Strict`, se valida la cabecera `Origin` contra `CORS_ORIGINS` cuando el navegador la envía.
- **T-AUT-07 y T-AUT-14 se difieren.** Requieren endpoints de movimientos y de cambio de condición, que pertenecen a fases posteriores. En esta fase se cubre el equivalente 403 sobre `/users` y `/roles/:id/permissions`, verificando que no hay efectos en la base.
- **T-SEC-08 se prueba a nivel de servidor.** El navegador aplica CORS, pero `security.e2e-spec.ts` verifica que el backend no devuelve `Access-Control-Allow-Origin` a un origen no listado y sí lo devuelve al permitido, con credenciales.
- **Base de pruebas dedicada.** Los e2e usan `site_test` mediante `test/integration/global-setup.ts` y `test/e2e-env.ts`; nunca tocan la base de desarrollo.
- **Sin recuperación de contraseña por correo ni MFA.** D-06b lo excluye del MVP; el reset lo hace un administrador y obliga el cambio en el siguiente inicio de sesión.

---

## 6. Fase 3 — Ubicaciones y catálogos

### Objetivo

Permitir configurar la estructura física y los catálogos que usan los activos y movimientos.

### Dependencias

- Fase 2.
- D-02 (estructura real, aprobada).

### Alcance

- CRUD de ubicaciones con jerarquía de dos niveles, tipos, activación y validación de profundidad y del tipo del padre.
- CRUD de tipos de extintor.
- CRUD de contrapartes externas.
- Listados paginados/filtrados.
- Auditoría de cambios.
- Permisos `locations.*`, `catalogs.*`.

### Archivos esperados

```text
backend/src/modules/locations/
backend/src/modules/catalogs/extinguisher-types/
backend/src/modules/catalogs/external-parties/
backend/test/locations.e2e-spec.ts
backend/test/catalogs.e2e-spec.ts
```

### Criterios de aceptación

- Se crea la jerarquía de prueba completa.
- Código duplicado → 409.
- Ciclo → 422.
- Ubicación con activos no se desactiva de forma que rompa la integridad.
- Ubicación/proveedor inactivo no se usa en movimientos nuevos.
- Listados paginados y filtrados en servidor.

### Pruebas

- T-UBI-01 a T-UBI-07.
- Unitarias de detección de ciclos.
- Integración de desactivación y referencias.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Jerarquía real distinta a la supuesta | D-02 antes de la fase; datos configurables. |
| Borrado accidental | Desactivación lógica; FK `RESTRICT`. |
| Ubicación “almacén” con nombre engañoso | Validar por `type`, no por nombre. |

### Verificación

```bash
npm run test -- locations catalogs
npm run test:e2e -- locations
npm run lint && npm run typecheck && npm run build
```

### Estado de ejecución (2026-11-16)

Implementado:

- `backend/src/modules/locations/`: CRUD de ubicaciones, jerarquía de dos niveles, árbol, validación de padre activo, bloqueo de ciclos, generación de código y desactivación con validación de dependencias.
- `backend/src/modules/catalogs/extinguisher-types/`: CRUD de tipos, validación de vida útil y recálculo transaccional de fechas `EQUIPO`.
- `backend/src/modules/catalogs/external-parties/`: CRUD de contrapartes externas con desactivación lógica.
- `backend/src/common/codes/code-counter.service.ts`: contador `UBI-` con `SELECT ... FOR UPDATE` dentro de la transacción.
- `backend/src/common/errors/error-codes.ts`: `LOCATION_CYCLE`, `LOCATION_DEPTH`, `LOCATION_PARENT_TYPE`, `LOCATION_NAME_DUPLICATE` y `USEFUL_LIFE_INVALID`.
- `backend/src/app.module.ts`: módulos de ubicaciones y catálogos conectados.
- `backend/test/locations.e2e-spec.ts`, `backend/test/catalogs.e2e-spec.ts`, `backend/src/common/codes/code-counter.service.spec.ts` y `backend/src/modules/catalogs/extinguisher-types/equipment-due-dates.service.spec.ts`.

Resultados reales de la verificación:

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores. |
| `npm run typecheck` | Sin errores. |
| `npm test` | 25 pruebas, 25 correctas (16 previas + 3 del contador + 6 de fechas). |
| `npm run test:e2e` | 53 pruebas, 53 correctas (26 previas + 17 de ubicaciones + 10 de catálogos). |
| `npm run test:integration` | 33 pruebas, 33 correctas (sin regresiones). |
| `npm run build` | Compila. |
| `npm run prisma:validate` | Esquema válido. |

Cobertura de pruebas:

- T-UBI-01, 02, 03, 04, 06, 08, 09, 10, 11 y 12.
- Reglas adicionales: desactivación de taller con orden abierta, cambio de padre sin historial, rechazo de padre inactivo o inexistente, paginación, árbol, inventario por sede, 404 y 403.
- Recalculo de `EQUIPO` con fecha calculada, fecha documentada más temprana y limpieza al quitar la vida útil.
- Pruebas unitarias del formato de código y de la suma de años con ajuste de 29 de febrero.

Desviaciones y notas:

- **T-UBI-05, T-UBI-07 y T-UBI-13 se difieren.** Requieren movimientos o asignación de extintores, que pertenecen a la fase 4.
- **Código enviado por el cliente.** Gracias a `forbidNonWhitelisted`, cualquier intento de enviar `code` en el alta o la edición responde `422 VALIDATION_ERROR`; el código solo lo genera el servidor.
- **Desactivación.** Responde `409 CONFLICT` si hay extintores actuales, hijos activos u órdenes de mantenimiento abiertas en un taller. Es idempotente: una ubicación ya inactiva responde `204`.
- **Jerarquía.** La API solo permite dos niveles; `LOCATION_CYCLE` queda como defensa para datos antiguos o cambios futuros y no es alcanzable con el contrato actual.
- **Vida útil.** El DTO valida que sea entero; el servicio valida el rango 1–65535 y devuelve `USEFUL_LIFE_INVALID`. Un valor no entero responde `VALIDATION_ERROR`.
- **Fechas `EQUIPO`.** Se recalculan en la misma transacción del cambio de tipo. Si el 29 de febrero cae en un año no bisiesto, se usa el 28 de febrero para no desplazar el vencimiento al mes siguiente.
- **Sin borrado físico.** No hay `DELETE` de ubicaciones, tipos ni contrapartes; se desactivan con `active = false` y las referencias históricas se conservan.
- **Contador sin reintento ante creación concurrente.** La semilla crea los contadores; si faltara la fila, la primera transacción la crea. El bloqueo `FOR UPDATE` evita códigos duplicados en el uso normal.

---

## 7. Fase 4 — Extintores, código, QR y alta inicial

### Objetivo

Entregar el primer flujo vertical completo: crear un activo individual, generar su código y QR, registrar su ingreso y consultarlo.

### Dependencias

- Fase 3.
- D-03 (ubicación inicial), D-04 (código), D-05 (QR), D-12 (vencimiento del equipo), D-16 (serie), D-26b (efecto de la condición).

### Alcance

- Servicio de contador de códigos con bloqueo.
- Alta transaccional: ficha + `INGRESO` + `due_dates` + auditoría.
- Rechazo de alta en área con condición `NO_OPERATIVO` (D-26b).
- Registro de idempotencia para el alta (`POST /extinguishers`), reutilizable por los flujos posteriores.
- Ficha, listado, búsqueda y filtros.
- Edición de campos descriptivos/técnicos con `rowVersion`; rechazo de ubicación/estado.
- Actualización de `due_dates` al editar la fecha documentada del equipo o la vida útil de su tipo (D-12).
- Cambio de condición técnica auditado.
- Generación de QR (PNG/SVG) y etiqueta HTML.
- Resolución por código.
- Importación controlada (si D-24 lo requiere) o script separado.

### Archivos esperados

```text
backend/src/modules/extinguishers/
backend/src/modules/extinguishers/dto/
backend/src/modules/extinguishers/qr.service.ts
backend/src/modules/extinguishers/code-counter.service.ts
backend/src/modules/movements/ (movimiento inicial)
backend/test/extinguishers.e2e-spec.ts
backend/test/qr.e2e-spec.ts
```

### Criterios de aceptación

- Alta en almacén → `EN_ALMACEN`; alta en área → `ASIGNADO` (según D-03).
- Código `EXT-000001` generado, único y no editable.
- Dos altas concurrentes no colisionan.
- Un reintento con la misma `Idempotency-Key` devuelve la misma ficha y no duplica el `INGRESO`; con payload distinto devuelve 409.
- `INGRESO` con secuencia 1 y snapshots.
- QR con solo el código/URL aprobada; sin PII.
- Etiqueta legible con código textual.
- PATCH con ubicación/estado → 422.
- Edición y condición auditadas.
- Búsqueda por código/QR funciona; inexistente → 404.

### Pruebas

- T-EXT-01 a T-EXT-12.
- T-QR-01 a T-QR-05, T-QR-09.
- T-CON-03.
- T-MOV-16/17 para el alta (rollback).

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Colisión de códigos | Contador con `FOR UPDATE`; unique; prueba concurrente. |
| QR con datos cambiantes | Servicio de QR con payload fijo; prueba de contenido. |
| Impresión ilegible | Prueba de tamaño/contraste; código textual. |
| Importación con datos sucios | Dry-run, reporte, validación y corrección manual. |

### Verificación

```bash
npm run test -- extinguishers qr
npm run test:e2e -- extinguishers
npm run lint && npm run typecheck && npm run build
```

### Estado de ejecución (2026-11-16)

Implementado en la fase 4A:

- `backend/src/modules/extinguishers/`: alta transaccional, listado, ficha, resolución por código, edición con `rowVersion`, cambio de condición, QR y etiqueta.
- `backend/src/common/codes/code-counter.service.ts`: contador `EXT-` (`EXTINGUISHER`) y módulo global `CodeCounterModule`.
- `backend/src/common/rate-limit/sliding-window-rate-limiter.ts`: ventana deslizante reutilizable; `QrRateLimiter` aplica límites por usuario y por IP.
- `backend/src/modules/catalogs/extinguisher-types/equipment-due-dates.service.ts`: fecha `EQUIPO` reutilizada por el alta y por el `PATCH`.
- `backend/src/config/env.ts` y `.env.example`: `RATE_LIMIT_QR_USER`, `RATE_LIMIT_QR_IP`, `RATE_LIMIT_QR_WINDOW_SECONDS`.
- `backend/src/common/errors/error-codes.ts`: `ASSET_NOT_FOUND`, `ASSET_RETIRED`, `ASSET_CODE_DUPLICATE`, `DESTINATION_INVALID`, `CONDITION_NOT_ASSIGNABLE`, `CONCURRENCY_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `DATE_IN_FUTURE`, `DATE_BEFORE_EVENT`.
- `backend/test/extinguishers.e2e-spec.ts`, `backend/test/extinguishers-rollback.e2e-spec.ts`, `backend/src/modules/extinguishers/extinguisher-dates.spec.ts`, `extinguisher-qr.service.spec.ts` y `qr-rate-limiter.spec.ts`.
- `backend/test/e2e-fixtures.ts`: rol y usuario `SEGURIDAD`, permisos de extintores y conteo de usuarios actualizado.

Resultados reales de la verificación:

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores. |
| `npm run typecheck` | Sin errores. |
| `npm test` | 40 pruebas, 40 correctas. |
| `npm run test:e2e` | 79 pruebas, 79 correctas (53 previas + 25 de extintores + 1 de rollback). |
| `npm run test:integration` | 33 pruebas, 33 correctas (sin regresiones). |
| `npm run build` | Compila. |
| `npm run prisma:validate` | Esquema válido. |

Cobertura de pruebas:

- T-EXT-01 a T-EXT-08, T-EXT-10, T-EXT-12 a T-EXT-17.
- T-QR-01 a T-QR-05 y T-QR-09.
- T-CON-03 (dos altas simultáneas con códigos distintos).
- T-MOV-16/T-MOV-17: fallo simulado después de insertar el movimiento y la fecha objetivo; rollback completo sin extintor, movimiento, fecha ni registro de idempotencia.
- Reglas adicionales: reintento idempotente, conflicto de payload, clave obligatoria, fechas futuras o anteriores, destinos inválidos, tipo inactivo, ausencia de fecha `EQUIPO` inventada, QR PNG/SVG, etiqueta HTML y permisos por rol.

Desviaciones y notas:

- **Importación D-24 en fase 4B.** El alta ya es estable; la conciliación con dry-run merece su propio diseño y pruebas.
- **Filtros de alertas y línea de tiempo diferidos.** `alertEventType`, `alertStatus` y `GET /extinguishers/:id/timeline` dependen del motor de alertas y de inspecciones/servicios; se implementarán en fases posteriores.
- **T-EXT-18 a T-EXT-21** ya están cubiertas por las pruebas unitarias de fechas `EQUIPO` de la fase 3 y por el alta de esta fase.
- **Idempotencia de 24 h.** La misma clave con el mismo payload devuelve el recurso con `200` e `Idempotent-Replay: true`; con payload distinto responde `409 IDEMPOTENCY_CONFLICT`. Un registro en `PROCESSING` responde `409 CONCURRENCY_CONFLICT`.
- **Concurrencia.** La transacción usa aislamiento `Serializable` y reintenta hasta tres veces conflictos de escritura (`P2034`) o unicidad (`P2002`) antes de devolver un error controlado.
- **Rate limit en memoria.** Es válido para una sola instancia; con varias debe moverse a un almacén compartido.
- **Sin archivos ni PII en el QR.** La etiqueta HTML embebe el PNG y muestra solo el código; no incluye ubicación, fechas ni nombres.

### Estado de ejecución de la fase 4B (2026-11-17)

Implementado en la fase 4B (carga inicial D-24):

- `backend/src/modules/extinguishers/imports/import-file.ts`: parser CSV/JSON con límites (5 MB, 10 000 filas), BOM, delimitador `,`/`;`, comillas escapadas y saltos de línea entre comillas.
- `backend/src/modules/extinguishers/imports/import-validation.ts`: validación por fila, conciliación de tipo/sede/ubicación, reglas de fecha y condición, advertencias de serial duplicado y resumen por sede y ubicación.
- `backend/src/modules/extinguishers/imports/import-token.ts`: comprobante de dry-run firmado con HMAC derivado de `JWT_ACCESS_SECRET`, vigencia de 24 h y huella SHA-256 del archivo y de los campos comunes.
- `backend/src/modules/extinguishers/imports/imports.service.ts` e `imports.controller.ts`: endpoints `POST /extinguishers/imports/dry-run` y `POST /extinguishers/imports` (`multipart/form-data`, permiso `extinguishers.create`).
- `backend/src/modules/extinguishers/imports/dto/imports.dto.ts`: DTO de previsualización y confirmación.
- `backend/src/modules/extinguishers/extinguishers.module.ts`: registro del controlador y servicio de importación.
- `backend/src/common/errors/error-codes.ts`: `IMPORT_FILE_INVALID` e `IMPORT_DRY_RUN_INVALID`.
- `backend/src/common/errors/api-exception.filter.ts`: traducción de errores de Multer (por ejemplo, archivo mayor al límite) a `422 IMPORT_FILE_INVALID`.
- `backend/src/modules/extinguishers/imports/*.spec.ts` y `backend/test/extinguishers-import.e2e-spec.ts`.
- `docs/diseno-api.md`: endpoints, campos, columnas, reglas de CSV/JSON y semántica de la confirmación.

Resultados reales de la verificación:

| Comando | Resultado |
|---|---|
| `npm run lint` | Sin errores. |
| `npm run typecheck` | Sin errores. |
| `npm test` | 67 pruebas, 67 correctas (40 previas + 27 de importación). |
| `npm run test:e2e` | 89 pruebas, 89 correctas (79 previas + 10 de importación). |
| `npm run test:integration` | 33 pruebas, 33 correctas (sin regresiones). |
| `npm run build` | Compila. |
| `npm run prisma:validate` | Esquema válido (sin cambios de esquema en 4B). |
| `./scripts/verify.ps1` | Completa: backend y frontend (lint, typecheck, pruebas, build) sin fallos. |

Cobertura de pruebas:

- T-IMP-01 a T-IMP-13.
- El dry-run no escribe extintores ni consume códigos.
- La confirmación reutiliza el alta transaccional: ficha + `INGRESO` secuencia 1 + fecha `EQUIPO` + auditoría + idempotencia.
- Filas inválidas se omiten sin efectos parciales; los fallos de escritura se reportan por fila como `FAILED`.
- Repetir la confirmación devuelve `REPLAYED` y no duplica activos.
- Seriales duplicados en el archivo o ya registrados generan advertencias, no bloqueos (D-16).
- Comprobante ausente, vencido, alterado, de otro usuario o con archivo distinto responde `409 IMPORT_DRY_RUN_INVALID`.

Desviaciones y notas:

- **Sin tabla ni migración nuevas.** El comprobante es stateless (HMAC) y la protección contra duplicados se apoya en las claves de idempotencia por fila (`imp:<dryRunId>:<fila>`).
- **Carga síncrona.** Para volúmenes grandes se documenta dividir el archivo en lotes operativos; el límite por archivo es de 10 000 filas.
- **Advertencia de serial ya registrado dentro de la misma confirmación.** La detección se calcula antes de escribir; las filas repetidas dentro del mismo archivo se advierten entre sí.
- **Corrección de CI.** La prueba de firma alterada cambiaba el último carácter base64url, cuyos bits de relleno pueden decodificar al mismo HMAC; ahora altera el primer carácter, con bits significativos, y la detección es determinista en Linux y Windows.

---

## 8. Fase 5 — Motor de movimientos

### Objetivo

Implementar el corazón de la trazabilidad: movimientos atómicos, validación de origen, historial inmutable y control de concurrencia.

### Dependencias

- Fase 4.
- D-08 (evidencia, aprobada), D-08b (sin segunda aprobación, aprobada), D-09 (tránsito), D-17 (baja), D-25 (sin lote, aprobada), D-26b (efecto de la condición).

### Alcance

- Servicio único de movimientos con bloqueo de fila, secuencia, snapshots e idempotencia.
- `SALIDA`, `TRASLADO`, `RETORNO_ALMACEN`, `BAJA`, `AJUSTE`.
- Validación de máquina de estados y campos obligatorios.
- Rechazo de destino `AREA` para equipos `NO_OPERATIVO` y de cambio a `NO_OPERATIVO` mientras están asignados (D-26b).
- Historial por activo y global.
- `row_version` y manejo de 409.
- Auditoría transaccional.
- Endpoint de baja y ajuste; ambos se ejecutan directamente con permiso, motivo, `authorizedBy` y `documentRef`, sin flujo de aprobación (D-08b).
- Sin modelo ni endpoint de lote: la selección múltiple de la interfaz se resuelve con una petición por activo y transacciones independientes (D-25).

### Archivos esperados

```text
backend/src/modules/movements/
backend/src/modules/movements/dto/movements.dto.ts
backend/src/modules/movements/movement-policy.ts
backend/src/modules/movements/movement-policy.spec.ts
backend/src/modules/movements/movement-view.ts
backend/src/modules/movements/movements.service.ts
backend/src/modules/movements/movements.controller.ts
backend/src/modules/movements/movements.module.ts
backend/test/movements.e2e-spec.ts
```

### Criterios de aceptación

- Todas las transiciones permitidas funcionan.
- Transiciones prohibidas → 409, sin cambios.
- Origen incorrecto → 409 `ORIGIN_MISMATCH`.
- Baja → `DADO_DE_BAJA`, colocación `NONE`, historial conservado.
- Movimiento posterior a baja → 409.
- Ajuste solo `ADMIN`, con motivo/documento.
- Reintento idempotente no duplica.
- Dos movimientos concurrentes: uno 201, otro 409; secuencia única.
- Fallo simulado → rollback total.
- Historial ordenado, sin edición/borrado.

### Pruebas

- T-MOV-01 a T-MOV-24.
- T-CON-01, T-CON-02, T-CON-05, T-CON-06.
- T-SEC-03, T-SEC-04.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Deadlocks | Orden de bloqueo consistente; reintento limitado. |
| Actualización de proyección fuera de transacción | Servicio único; revisión de código; pruebas de fallo. |
| Fechas retroactivas | Validación y ajuste administrativo. |
| Doble clic | Idempotencia backend + UI. |

### Verificación

```bash
npm run test -- movement-policy
npm run test:e2e -- movements
npm run lint && npm run typecheck && npm run build
```

### Estado de ejecución de la fase 5 (2026-11-17)

Implementado:

- `backend/src/modules/movements/movement-policy.ts`: matriz de transiciones, validación de origen y destino, evidencia por tipo, reglas de `movedAt` y proyección de estado. Sin dependencias de Prisma ni del request.
- `backend/src/modules/movements/movements.service.ts`: servicio transaccional único con `SELECT ... FOR UPDATE`, secuencia `asset_sequence`, snapshots de origen/destino, `rowVersion`, idempotencia de 24 h y auditoría en la misma transacción.
- `backend/src/modules/movements/movements.controller.ts` y `movements.module.ts`: `POST /extinguishers/:id/movements`, `POST /extinguishers/:id/retire`, `POST /extinguishers/:id/adjustments`, `GET /extinguishers/:id/movements`, `GET /movements` y `GET /movements/:id`.
- `backend/src/modules/movements/movement-view.ts` y `dto/movements.dto.ts`: contrato de respuesta y validación de entrada.
- `backend/src/common/errors/error-codes.ts`: `ORIGIN_MISMATCH`, `INVALID_TRANSITION` y `MAINTENANCE_ORDER_ACTIVE`.
- `backend/test/movements.e2e-spec.ts`: 34 casos e2e (T-MOV-01 a T-MOV-42, incluidas concurrencia, idempotencia, rollback, baja, ajuste y reactivación).
- `backend/test/e2e-fixtures.ts`: permiso `movements.adjust` para la matriz de pruebas.

Supuestos documentados y aprobados para esta fase:

- `SALIDA` solo hacia `AREA`; `TRASLADO` solo almacén↔almacén o área↔área; `RETORNO_ALMACEN` solo hacia `ALMACEN`; `TALLER` se reserva para mantenimiento.
- `authorizedBy` y `documentRef` son opcionales en `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`; obligatorios en `BAJA` y `AJUSTE`.
- `AJUSTE` no cambia la condición técnica ni el estado de forma independiente: la colocación destino deriva el estado. La reactivación exige `correctsMovementId` del movimiento `BAJA`.
- `movedAt` es obligatorio, con zona horaria, se almacena en UTC y se valida contra el alta, el último movimiento y la tolerancia de 5 minutos.
- Sin migración nueva: el modelo `Movement` y los permisos ya existían.

Verificación ejecutada: `npm run test` 88/88, `npm run test:e2e` 123/123, `npm run test:integration` 33/33, lint, typecheck, build y `prisma validate` correctos; `./scripts/verify.ps1` completo sin errores.

---

## 9. Fase 6 — Mantenimiento, inspecciones y fechas objetivo

### Objetivo

Cubrir el ciclo técnico: envío/retorno de mantenimiento, servicios, inspecciones y actualización de fechas objetivo.

### Dependencias

- Fase 5.
- D-10 (condición, aprobada), D-13 (evidencia textual, aprobada: sin archivos), D-18 (documentos), D-28 (inspección/condición, aprobada: sin cambio automático), D-29 (costos opcionales, aprobada).

### Alcance

- Órdenes de mantenimiento y servicios.
- Envío y retorno transaccionales.
- Una sola orden activa por activo.
- Servicio obligatorio para retorno.
- Servicios internos.
- Inspecciones.
- Idempotencia en servicios e inspecciones.
- Proyección `due_dates` con comparación por fecha de evento.
- Resultado del servicio como evidencia; sin mapeo automático a condición (D-10/D-28).
- Costo y moneda opcionales en el servicio, sin reporte financiero (D-29).
- Endpoints de consulta.

### Archivos esperados

```text
backend/src/modules/maintenance/
backend/src/modules/maintenance/dto/
backend/src/modules/inspections/
backend/src/modules/inspections/dto/
backend/src/modules/due-dates/
backend/test/maintenance.e2e-spec.ts
backend/test/inspections.e2e-spec.ts
backend/test/due-dates.e2e-spec.ts
```

### Criterios de aceptación

- Envío crea orden + movimiento + estado externo.
- Segundo envío → 409.
- Retorno sin servicio → 422.
- Retorno cierra orden, actualiza colocación/estado y fechas.
- Servicio `RECARGA` solo actualiza recarga.
- Servicio sin próxima fecha deja `SIN_FECHA_CONFIGURADA`.
- Servicio retroactivo no pisa la fecha vigente.
- Inspección actualiza su categoría; no cambia condición.
- Condición tras retorno según D-10.
- Historial y auditoría completos.

### Pruebas

- T-MAN-01 a T-MAN-15.
- T-INS-01 a T-INS-07.
- T-ALE-02/03/06 (base de proyección).
- T-CON-02, T-CON-04.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Proyección desordenada por datos retroactivos | Comparar `source_event_at` + `created_at`; pruebas. |
| Mapeo de condición no aprobado | D-10; si no, no automatizar. |
| Documentos obligatorios | D-18; validación configurable; D-13: referencia textual sin archivos. |
| Órdenes huérfanas | Transacción; pruebas de fallo. |

### Verificación

```bash
npm run test -- maintenance inspections due-dates
npm run test:e2e -- maintenance inspections
npm run lint && npm run typecheck && npm run build
```

### Estado de ejecución (fase 6A, 2026-11-19)

Completado el bloque de mantenimiento y proyección de vencimientos; las inspecciones (6B) quedan pendientes.

- **Infraestructura común:** `common/time/calendar.ts` y `common/time/instant.ts` (instantes ISO 8601 con zona, tolerancia de 5 minutos y fechas de calendario), `common/idempotency/` (hash canónico y registro transaccional reutilizable) y `movements/movement-core.ts` (bloqueo `FOR UPDATE`, snapshot de origen, secuencia y `rowVersion` compartidos con movimientos).
- **Vencimientos:** `due-dates/due-date-projection.ts` reemplaza solo la categoría del evento y solo si la fecha de evento es posterior a la que originó la proyección vigente. `REPARACION` alimenta `MANTENIMIENTO`.
- **Mantenimiento:** `MaintenanceModule` expone `POST /extinguishers/:id/maintenance/send`, `GET /maintenance-orders`, `GET /maintenance-orders/:id`, `POST /maintenance-orders/:id/services`, `POST /extinguishers/:id/services` (servicio interno sin orden) y `POST /maintenance-orders/:id/return`, todos con DTO validado, idempotencia, auditoría y transacción `Serializable`.
- **Supuestos registrados:** la orden nace en `EN_PROVEEDOR` tanto para proveedor externo como para taller interno (`ABIERTA` se reserva para un flujo posterior); el retorno solo admite `ALMACEN`/`AREA` activos; el proveedor del servicio debe coincidir con el de la orden; el servicio sin orden exige `performedByUserId`, prohíbe `providerId` y no cambia colocación ni estado; `performedAt` no puede ser anterior al alta ni a la apertura de la orden; `nextDueDate` debe ser posterior a la fecha local del hecho; costo y moneda son ambos nulos o ambos informados, sin moneda por defecto; servicios e inspecciones no incrementan `rowVersion`; `checklist`, correcciones y cancelación de órdenes quedan diferidos.
- **Incidente corregido:** `parseInstant` confundía la fracción de segundo con los segundos y rechazaba instantes válidos cuando el segundo era `59` con milisegundos (por ejemplo `14:35:59.120Z`). Se corrigió el parseo y se añadió `instant.spec.ts` como regresión. Las pruebas e2e anclan sus fechas al mayor valor entre `movedAt` del alta y `createdAt` para no depender de la latencia de la inserción.
- **Limitación conocida:** un `AJUSTE` de fase 5 hacia `TALLER` o `EXTERNAL_PARTY` deja el extintor en `EN_MANTENIMIENTO` sin orden asociada; solo se corrige con otro `AJUSTE`. Se documentará en la ficha y se evaluará al cerrar la fase 6.
- **Verificación:** `./scripts/verify.ps1` en verde (backend: 122 unitarias, 141 e2e, 33 de integración, lint, typecheck, build y `prisma validate`; frontend: lint, typecheck, 2 pruebas y build).

### Estado de ejecución (fase 6B, 2026-11-19)

Completado el módulo de inspecciones y las extensiones de ficha.

- **Reglas compartidas:** `common/time/event-dates.ts` concentra el parseo de instantes, la fecha local (`calendarDateOf`), la próxima fecha y la validación del hecho; `maintenance-policy.ts` lo reexporta para no duplicar reglas.
- **Inspecciones:** `InspectionsModule` expone `POST /extinguishers/:id/inspections`, `GET /inspections` y `GET /inspections/:id`. La escritura usa DTO validado, `Idempotency-Key`, bloqueo `FOR UPDATE` del extintor, auditoría `INSPECTION_CREATED` y proyección `INSPECCION` en la misma transacción `Serializable`.
- **Checklist:** objeto JSON libre de hasta 20 KB (`inspection-policy.ts`); no se impone un catálogo reglamentario. El resultado es evidencia y no cambia la condición técnica (D-28).
- **Ficha:** `GET /extinguishers/:id` añade `lastInspection` y `openMaintenanceOrder`.
- **Diferido:** correcciones de inspección (`POST /inspections/:id/corrections`, T-INS-07).
- **Verificación:** `./scripts/verify.ps1` en verde (backend: 127 unitarias, 151 e2e, 33 de integración, lint, typecheck, build y `prisma validate`; frontend: lint, typecheck, 2 pruebas y build).

---

## 10. Fase 7 — Alertas, dashboard y reportes

### Objetivo

Convertir las fechas documentadas en información operativa, sin inventar periodos ni duplicar alertas.

### Dependencias

- Fase 6.
- D-11 (umbrales, aprobada: solo fecha indicada y sin umbral inicial), D-12 (vencimiento del equipo, aprobada: documentada + vida útil por tipo), D-19 (formatos, aprobada: JSON + CSV en el MVP), D-20 (notificaciones, aprobada: solo alertas en la aplicación).

### Alcance

- Cálculo de alertas por categoría/estado; para `EQUIPO`, la fecha más temprana entre documentada y calculada (D-12).
- Configuración de umbrales, sin seed ni valores por defecto (D-11).
- Verificación de que las categorías de inspección/servicio no calculan intervalos (D-11).
- Resumen por categoría/estado.
- Dashboard.
- Reportes de inventario, movimientos, mantenimiento, inspecciones y bajas.
- Exportación CSV de cada reporte con `reports.export`; PDF/Excel quedan para fase 2 (D-19).
- Alertas solo en la aplicación: sin SMTP, cola de envío ni canales externos (D-20).
- Filtros y paginación.

### Archivos esperados

```text
backend/src/modules/alerts/
backend/src/modules/dashboard/
backend/src/modules/reports/
backend/src/modules/reports/export/
backend/test/alerts.e2e-spec.ts
backend/test/reports.e2e-spec.ts
```

### Criterios de aceptación

- `VENCIDO`, `POR_VENCER`, `VIGENTE`, `SIN_FECHA_CONFIGURADA` correctos.
- Sin umbral configurado no se inventa “por vencer”.
- Zona horaria correcta en bordes.
- Activos dados de baja excluidos por defecto.
- Repetir consulta no duplica alertas.
- Dashboard y reportes consistentes.
- CSV respeta permisos y columnas mínimas.
- Performance aceptable con volumen de prueba.

### Pruebas

- T-ALE-01 a T-ALE-12.
- T-DASH-01, T-REP-01 a T-REP-03.
- T-PER-01 a T-PER-06.
- T-SEC-14.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Umbrales no aprobados | No sembrar valores; configuración explícita. |
| Consultas costosas | Índices `due_dates`; paginación; `EXPLAIN`. |
| Reportes con datos de más | Autorización y columnas mínimas. |
| Fechas ambiguas | `DATE` para calendario; UTC para eventos. |

### Verificación

```bash
npm run test -- alerts dashboard reports
npm run test:e2e -- alerts reports
./scripts/perf.ps1   # T-PER-01..06 (fase 12C)
npm run lint && npm run typecheck && npm run build
```

### Implementación 7A (alertas y umbrales)

- **Reglas puras:** `alert-policy.ts` clasifica cada fecha con `VENCIDO` (`daysRemaining < 0`), `POR_VENCER` (solo con umbral configurado), `VIGENTE` y `SIN_FECHA_CONFIGURADA`; `EQUIPO` lee la proyección `due_dates`, que ya resuelve la fecha documentada/calculada más temprana.
- **API:** `AlertsModule` expone `GET /alerts`, `GET /alerts/summary`, `GET /alert-settings` (`alerts.read`) y `PUT /alert-settings/:eventType` (`alerts.settings`). Los umbrales sin fila se devuelven habilitados y con `daysBefore = null`; nunca se siembran valores.
- **Cálculo y volumen:** las filas se ensamblan en memoria sobre el volumen D-22 (10k activos × 5 fechas documentadas, más las órdenes abiertas con retorno previsto) y se ordenan/paginan en el servidor; no se persisten alertas. La fase 12C separó la carga de fechas de la de activos (`loadDueDates`) e hidrata ubicación y tercero solo para la página, para cumplir T-PER-04 sin cambiar el contrato.
- **Bajas y categorías deshabilitadas:** las bajas se excluyen por defecto (`includeRetired=true` las incluye) y una categoría deshabilitada desaparece de listado y resumen.
- **Auditoría:** cada cambio de umbral registra `ALERT_SETTING_UPDATED` con el estado anterior y posterior en la misma transacción.
- **Verificación:** 137 unitarias y 13 e2e nuevas de alertas en verde; lint, typecheck y build sin errores.

### Implementación 7B (dashboard)

- **API:** `DashboardModule` expone `GET /dashboard/summary` con permiso `dashboard.read`.
- **Activos:** `operationalTotal` excluye `DADO_DE_BAJA`; las bajas se informan en `retiredTotal` y `byLogisticsStatus.DADO_DE_BAJA`. Se incluyen conteos por condición técnica, colocación y ubicación (`byLocation`) más `withoutLocation`.
- **Mantenimiento:** `openOrders` suma `ABIERTA` y `EN_PROVEEDOR`; `overdueReturns` cuenta órdenes abiertas con retorno previsto anterior al día calendario en `America/Lima`.
- **Alertas:** el bloque `alerts` reutiliza `/alerts/summary`, de modo que respeta umbrales, categorías deshabilitadas y la exclusión de bajas.
- **Pruebas:** T-DASH-01 valida los conteos contra datos reales y T-DASH-02 cubre autenticación y permiso.

### Implementación 7C (reportes y CSV)

- **API:** `ReportsModule` expone `GET /reports/inventory`, `/reports/movements`, `/reports/maintenance`, `/reports/inspections`, `/reports/retired` (`reports.read`) y `GET /reports/:type/export` (`reports.export`).
- **Reutilización:** inventario, movimientos e inspecciones usan los servicios y filtros ya probados de sus módulos; mantenimiento devuelve órdenes con `services` y costo por servicio, sin totales financieros (D-29); bajas devuelve `BAJA` y `AJUSTE` con su motivo.
- **CSV:** UTF-8 con BOM, coma, CRLF, comillas y protección contra inyección de fórmulas; mismos filtros que el JSON, sin archivos persistentes y con límite de 100 000 filas.
- **Formatos:** solo CSV; `format` distinto de `csv`, tipos desconocidos y rutas PDF/Excel responden `404` (D-19).
- **Pruebas:** T-REP-01 a T-REP-08 cubren inventario, movimientos, ambos permisos de CSV, formatos no soportados, mantenimiento con costos, inspecciones y bajas/ajustes.

---

## 11. Fase 8 — Frontend: base, login y shell

### Objetivo

Crear la aplicación Angular real, segura y accesible, conectada a la API de autenticación.

### Dependencias

- Fase 2 y API estable de auth.
- Fase 7 para el dashboard inicial (puede desarrollarse en paralelo con contrato).

### Alcance

- Angular standalone, rutas lazy, layout responsive.
- Login, refresh, logout, cambio de contraseña.
- `AuthService` con token en memoria y refresh single-flight.
- Interceptores de auth/error/request ID.
- Guards de autenticación y permisos.
- Directiva `hasPermission`.
- Componentes compartidos: tabla, paginación, chips de estado, confirmación, vacío, errores.
- Accesibilidad base.
- Localización base: un solo idioma `es-PE`, textos en claves de traducción y pipes de fecha/número/moneda (D-30).
- Entorno de API por configuración.

### Archivos esperados

```text
frontend/src/app/core/auth/
frontend/src/app/core/api/
frontend/src/app/core/permissions/
frontend/src/app/shared/components/
frontend/src/app/shared/i18n/
frontend/src/app/layout/
frontend/src/app/features/auth/
frontend/src/app/app.routes.ts
frontend/src/app/app.config.ts
frontend/e2e/auth.spec.ts
```

### Criterios de aceptación

- Login/logout/refresh funcionan contra API real.
- 401 redirige a login sin bucles.
- 403 muestra mensaje y no rompe la app.
- Menú y acciones se ocultan según permiso (sin reemplazar backend).
- Layout usable en 360 px.
- Navegación por teclado y foco visible.
- Sin token en `localStorage`.

### Pruebas

- Unitarias de AuthService/guards.
- E2E de login, logout, refresh, 403.
- Accesibilidad base con axe.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Refresh loop | Single-flight; logout ante fallo; pruebas. |
| CORS/cookies | Configuración por entorno; HTTPS en producción. |
| Permisos solo en UI | Guards + pruebas de API 403. |
| Diseño no responsive | Pruebas a 360/768/1280. |

### Verificación

```bash
npm run lint && npm run typecheck && npm run test && npm run build
npm run e2e -- auth
```

### Estado de ejecución (2026-11-20)

Implementado en 8A:

- Entornos de API con `apiBaseUrl = /api/v1` y proxy de desarrollo para que la
  cookie de refresh sea del mismo origen.
- `ApiClient`, normalización de errores (`ApiClientError`), `requestId` y
  interceptores de sesión/renovación *single-flight*.
- `AuthService` con token en memoria, `restoreSession`, cambio de contraseña y
  detección de sesión caducada.
- `PermissionService`, directiva `hasPermission`, diccionario `es-PE`, pipes de
  fecha/número/moneda y configuración de la aplicación.

Implementado en 8B:

- Guards de autenticación, anónimo, permisos y cambio de contraseña pendiente.
- Armazón responsive con menú por permisos, enlace de salto, foco al contenido
  y cierre de sesión confirmado.
- Pantallas de login, cambio de contraseña, bienvenida, 403 y 404.
- Componentes compartidos: tabla, paginación, chips, vacío y confirmación.
- Rutas lazy y títulos resueltos por clave de traducción.
- 54 pruebas unitarias; lint, typecheck y build verificados.

Suposición registrada: `/app/inicio` es una bienvenida sin llamadas a la API;
los indicadores del tablero llegan en la fase 10.

Implementado en 8C:

- Suite Playwright con `@axe-core/playwright` contra la API real: protección de
  rutas, credenciales inválidas, cambio obligatorio de contraseña, renovación de
  sesión, cierre de sesión, 403 sin permiso, menú oculto, uso a 360 px y
  navegación por teclado con foco visible.
- axe valida WCAG 2.1/2.2 AA sin violaciones en las pantallas cubiertas.
- Trabajo `e2e` dedicado en CI con MySQL 8.4 desechable, migración, semilla,
  compilación del backend, Chromium y publicación del reporte al fallar.
- La semilla asigna el rol `ADMIN` al administrador; sin ese rol, el flujo E2E
  recibía 403 al consultar `/roles`.
- Verificación: 4 pruebas E2E en 18,9 s; lint, typecheck, 54 pruebas unitarias y
  build del frontend en verde.

---

## 12. Fase 9 — Frontend: inventario, QR y etiquetas

### Objetivo

Permitir operar el inventario desde la interfaz: listar, buscar, crear, consultar, escanear e imprimir.

### Dependencias

- Fase 8 + Fase 4.
- D-05 (QR) confirmado.

### Alcance

- Lista de extintores con filtros y paginación.
- Ficha con ubicación, estado, condición, alertas e historial.
- Formulario de alta y edición.
- Cambio de condición.
- Escáner QR: cámara, USB 2D, manual.
- Servicio de escaneo desacoplado.
- Etiqueta imprimible.
- Manejo de cámara denegada/no disponible.
- Búsqueda por código.

### Archivos esperados

```text
frontend/src/app/features/extinguishers/
frontend/src/app/features/scan/
frontend/src/app/core/qr/
frontend/src/app/features/extinguishers/label/
frontend/e2e/extinguishers.spec.ts
```

### Criterios de aceptación

- Alta desde UI contra API real; código/QR visibles.
- Ficha muestra datos correctos y no permite editar ubicación/estado.
- Escaneo con cámara (si hay permiso) y fallback manual/USB.
- Código inexistente informa sin crear.
- Etiqueta sin PII, legible, imprimible.
- Búsqueda/filtros funcionan con servidor.
- Accesibilidad de formularios.

### Pruebas

- T-QR-01 a T-QR-10 (E2E con mocks de cámara cuando haga falta).
- T-EXT-01 a T-EXT-12 (UI/API).
- Prueba manual con hardware real (cámara y lector USB) documentada.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Permisos de cámara/HTTPS | HTTPS/localhost; mensajes claros; fallback. |
| Lector USB no enfoca campo | Autofocus, campo dedicado, debounce. |
| Etiqueta ilegible | Prueba de impresión; tamaño/contraste. |
| UI lenta con muchos datos | Paginación servidor; no cargar todo. |

### Verificación

```bash
npm run lint && npm run typecheck && npm run test && npm run build
npm run e2e -- extinguishers scan
```

### Estado de ejecución (2026-11-23)

Implementado en 9A:

- Contrato tipado del listado (`ExtinguisherSummary`, filtros, paginación y
  catálogos de tipos y ubicaciones).
- `ExtinguishersApi` para listar activos, consultar tipos activos y el árbol de
  ubicaciones; todos los filtros y la paginación se aplican en el servidor.
- Pantalla `/app/extintores` con búsqueda por código, serial, marca o modelo;
  filtros por tipo, ubicación, estado logístico, condición técnica, inclusión de
  dados de baja y orden. El estado vive en query params para compartir o recargar.
- Paginación de 20 elementos, estados de carga, error con reintento, vacío y
  resumen de resultados; tabla con código, tipo, ubicación, estados, serial y
  actualización.
- Ruta lazy protegida con `extinguishers.read` y entrada de menú condicionada por
  permiso; el backend sigue siendo la autoridad.

Implementado en 9B:

- Contrato de ficha (`ExtinguisherDetail` con `dueDates`, `movementCount`,
  `lastInspection` y `openMaintenanceOrder`), payloads de alta, edición y cambio
  de condición, y mapas de etiquetas para los enums del backend.
- `ExtinguishersApi` amplía `get`, `create` (con `Idempotency-Key`), `update` y
  `changeCondition`.
- Ficha `/app/extintores/:id` con identificación, ubicación y estado, fechas y
  vencimientos por categoría, última inspección, orden de mantenimiento abierta,
  conteo de movimientos y notas. Las acciones de edición y condición solo se
  muestran con permiso; los avisos de alta/edición/condición se limpian de la URL.
- Formulario compartido `/app/extintores/nuevo` y `/app/extintores/:id/editar`.
  El tipo completa capacidad y unidad; se validan el orden de fechas y los
  límites del backend. En el alta se reutiliza la clave de idempotencia mientras
  los datos no cambien y se renueva si cambian. En edición se envían solo los
  campos técnicos con `rowVersion`, los campos de ingreso quedan deshabilitados y
  un 409 ofrece recargar.
- Cambio de condición `/app/extintores/:id/condicion` con motivo obligatorio,
  referencia opcional y `rowVersion`. La regla D-26b (`NO_OPERATIVO` no permitido
  en un activo `ASIGNADO`) se bloquea en la interfaz y se vuelve a validar en el
  backend.
- La lista enlaza cada código con su ficha y publica “Nuevo extintor” solo con
  `extinguishers.create`. Rutas lazy con permisos `all`: alta
  (`create` + `catalogs.read` + `locations.read`), edición (`update` + `read` +
  `catalogs.read`) y condición (`condition` + `read`).
- Pruebas: 20 unitarias nuevas (7 de API, 4 de ficha, 7 de formulario, 4 de
  condición y 1 de enlaces del listado) y E2E de navegación desde la lista, alta
  desde la interfaz, edición y cambio de condición. Total: 80 unitarias y 9 E2E en
  verde.

Implementado en 9C:

- Puerto de escaneo `QrScannerPort` con token `QR_SCANNER_PORT` y errores
  normalizados (`denied`, `unavailable`, `error`). El adaptador
  `ZxingQrScannerService` carga `@zxing/browser` de forma diferida, detiene la
  cámara al primer resultado y al destruir la pantalla.
- `ApiClient.getBlob` y `ExtinguishersApi.getByCode`/`qrImage` completan el
  consumo de los endpoints de resolución por código y del PNG del QR.
- Pantalla `/app/escanear` con cámara bajo gesto del usuario, estados de permiso y
  disponibilidad, campo manual/lector USB siempre visible y mensajes traducidos.
  El código se recorta y se pasa a mayúsculas; un código inexistente muestra el
  valor buscado y “Escanear otro”. La resolución navega a la ficha real.
- Etiqueta `/app/extintores/:id/etiqueta` con código, tipo y QR descargado como
  `Blob` autenticado, impresión con `window.print()` y reglas `@media print` que
  ocultan el armazón. No incluye ubicación, fechas, responsables ni PII.
- Entrada “Escanear” en el menú y enlace “Ver etiqueta” en la ficha, ambos
  condicionados por `extinguishers.read`. Rutas lazy protegidas.
- Pruebas: 12 unitarias nuevas (2 de API, 5 de escaneo y 5 de etiqueta) y 2 E2E
  nuevas (resolución manual/USB con código inexistente y etiqueta imprimible).
  Total: 92 unitarias y 11 E2E en verde. Verificación ejecutada: lint, typecheck,
  `test:ci`, build del frontend y `npm run e2e` con 11 pruebas aprobadas.


---

## 13. Fase 10 — Frontend: operaciones y administración

### Objetivo

Completar los flujos operativos y de administración del MVP.

### Dependencias

- Fase 9 + Fases 5–7.

### Alcance

- Wizard de movimientos: salida, traslado, retorno, baja, ajuste.
- Selección múltiple de activos para movimientos y resultado por equipo, con una petición por activo (D-25).
- Envío/retorno de mantenimiento y servicios.
- Inspecciones.
- Alertas y configuración de umbrales.
- Dashboard.
- Reportes y exportación CSV.
- Administración de usuarios, roles, ubicaciones, catálogos y auditoría.
- Confirmaciones, estados de carga, errores y prevención de doble envío.

### Archivos esperados

```text
frontend/src/app/features/movements/
frontend/src/app/features/maintenance/
frontend/src/app/features/inspections/
frontend/src/app/features/alerts/
frontend/src/app/features/dashboard/
frontend/src/app/features/reports/
frontend/src/app/features/admin/
frontend/e2e/movements.spec.ts
frontend/e2e/maintenance.spec.ts
frontend/e2e/alerts.spec.ts
```

### Criterios de aceptación

- Todos los flujos del MVP funcionan desde UI contra API real.
- Acciones no permitidas no se muestran y el backend las rechaza.
- No hay botones sin implementación.
- Doble clic no duplica movimientos.
- Formularios móviles usables.
- Errores claros y sin datos internos.
- Dashboard y reportes coinciden con la API.

### Pruebas

- E2E-01, E2E-02, E2E-03.
- T-MOV, T-MAN, T-INS, T-ALE en UI.
- Accesibilidad de formularios críticos.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Formularios complejos | Wizard por pasos; validación; pruebas. |
| Permisos inconsistentes | Guards + pruebas 403; matriz aprobada. |
| Doble envío | Idempotencia + botón deshabilitado. |
| Alcance creciente | Congelar MVP; backlog fase 2. |

### Verificación

```bash
npm run lint && npm run typecheck && npm run test && npm run build
npm run e2e
```

### Implementación 10A (dashboard)

- **Pantalla:** `/app/inicio` deja de ser una bienvenida estática y carga
  `DashboardPage`, que consume `GET /dashboard/summary` con el permiso
  `dashboard.read`. No recalcula estados ni alertas en el cliente.
- **Contenido:** tarjetas de activos operativos, bajas, órdenes abiertas y
  retornos vencidos; paneles de estado logístico, condición técnica, colocación,
  mantenimiento y alertas por estado; tablas de extintores por ubicación (con
  `withoutLocation`) y de alertas por categoría.
- **Estados:** carga, error traducido con reintento, estado vacío cuando no hay
  activos y acciones de inventario/alta condicionadas por permisos.
- **Contratos y etiquetas:** `dashboard.models.ts` replica el contrato del
  servidor; las etiquetas de estado de alerta y tipo de ubicación se resuelven
  con mapas tipados (`alerts.status.*`, `locationType.*`).
- **Accesibilidad:** la tabla compartida permite enfocar su contenedor con
  desplazamiento horizontal (`tabindex="0"`), requisito detectado por axe a
  360 px.
- **Pruebas:** 6 unitarias nuevas (API y pantalla) y la suite E2E completa en
  verde (11/11), incluida la comprobación WCAG AA a 360 px.

### Implementación 10B (movimientos)

- **Alcance:** historial global con filtros, detalle inmutable y asistente de
  una sola pantalla para `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`. Baja, ajuste
  y selección múltiple quedan para 10C; mantenimiento, inspecciones, alertas,
  reportes y administración para las subfases siguientes.
- **Rutas:** `/app/movimientos` (`movements.read`), `/app/movimientos/:id`
  (`movements.read`) y `/app/extintores/:id/movimiento/:tipo`
  (`movements.create` + `extinguishers.read` + `locations.read`).
- **Historial:** filtros y página viven en la URL (`assetCode`, `type`,
  `locationId`, `from`, `to`, `sort`, `page`); el servidor aplica filtros,
  orden y paginación. El filtro de ubicación solo se muestra con
  `locations.read`.
- **Detalle:** muestra origen, destino, responsables, motivo, evidencia,
  auditoría y el movimiento corregido; no ofrece edición ni borrado. Un alta
  exitosa llega con `?created=true`, muestra la confirmación y limpia la URL.
- **Asistente:** el origen se toma del activo y no se edita; los destinos se
  filtran por tipo (`ALMACEN`/`AREA`) y se excluye el origen. Las acciones de la
  ficha solo aparecen cuando `movementAvailability` confirma que el backend
  aceptará la transición, de modo que no se ofrecen operaciones inválidas.
- **Fechas:** el valor por defecto de `movedAt` es la hora local más un segundo
  e incluye segundos (`step="1"`), porque el servidor rechaza un instante
  anterior al último movimiento del activo (el `INGRESO` del alta).
- **Doble envío:** cada intento genera su propia `Idempotency-Key` y el botón se
  deshabilita mientras `submitting` está activo. Un `CONCURRENCY_CONFLICT`
  ofrece recargar los datos del activo.
- **Pruebas:** 4 unitarias de API, 4 de historial, 4 de detalle y 4 del asistente
  (115/115 en total), más un flujo E2E que registra la salida, verifica origen,
  destino y confirmación, y consulta el historial filtrado por código (12/12).

### Implementación 10C-1 (baja)

- **Ruta y permiso:** `/app/extintores/:id/baja` exige `extinguishers.retire` y
  `extinguishers.read`. La ficha muestra el enlace solo si
  `retirementAvailability` confirma que el backend aceptará la baja.
- **Formulario:** fecha del movimiento, autorizado por, motivo, referencia
  documental y observaciones opcionales. No permite editar ubicación ni estado.
- **Confirmación:** antes de enviar se abre `ConfirmDialogComponent`; el envío
  usa la `rowVersion` del activo y una `Idempotency-Key` por intento.
- **Resultado:** el backend registra un movimiento `BAJA` y deja el activo en
  `DADO_DE_BAJA`. El frontend navega al detalle del movimiento con
  `?created=true`. La ficha conserva el activo y su historial.
- **Reglas espejo:** no se ofrece la baja de un activo ya retirado, con una orden
  de mantenimiento activa o fuera de una ubicación interna.
- **Pruebas:** 6 unitarias de la pantalla y un flujo E2E que da de baja el
  extintor y comprueba el estado retirado en la ficha.

### Implementación 10C-2 (ajuste de colocación)

- **Ruta y permiso:** `/app/extintores/:id/ajuste` exige `movements.adjust`,
  `movements.read`, `extinguishers.read`, `locations.read` y `catalogs.read`. El
  enlace de la ficha se muestra solo con `movements.adjust`.
- **Alcance:** corrección excepcional de la colocación mediante un movimiento
  `AJUSTE`; no edita la ficha ni borra el historial.
- **Destinos:** ubicación interna (almacén o área) o entidad externa activa. Se
  excluye la colocación actual y la sede; un extintor `NO_OPERATIVO` no puede
  apuntar a un área. La contraparte externa se consulta con `catalogs.read`.
- **Reactivación:** si el activo está `DADO_DE_BAJA`, el ajuste exige indicar la
  baja corregida (`correctsMovementId`); se preselecciona cuando existe una sola.
- **Confirmación y doble envío:** misma pauta que la baja (diálogo, `rowVersion`
  e idempotencia). Un `CONCURRENCY_CONFLICT` ofrece recargar.
- **Pruebas:** 6 unitarias de la pantalla y un flujo E2E que reactiva el activo
  retirado ajustándolo a un almacén y verifica el movimiento `AJUSTE`.

### Implementación 10C-3 (movimiento para varios extintores)

- **Entrada:** el listado de inventario añade una columna de selección y una
  barra con el conteo, «Seleccionar página», «Limpiar selección» y «Registrar
  movimiento». Solo aparece con `movements.create` y `locations.read`. La
  selección se reinicia al recargar la página o aplicar filtros.
- **Ruta y permiso:** `/app/movimientos/masivo?ids=...` exige `movements.create`,
  `extinguishers.read` y `locations.read`.
- **Sin lote en el backend:** se envía una solicitud `POST
  /extinguishers/:id/movements` por activo, con el origen actual de cada uno, su
  `rowVersion` y una `Idempotency-Key` propia. El cliente nunca inventa el origen
  ni reutiliza la versión de otro activo.
- **Tipos disponibles:** un tipo solo se ofrece si todos los activos lo admiten.
  El traslado exige además orígenes del mismo tipo (todos almacenes o todas
  áreas). Los tipos no disponibles muestran el motivo y el activo que bloquea.
- **Destino:** se deriva del tipo y del origen (área para salida, almacén para
  retorno y el mismo tipo de origen para traslado) y se excluyen las ubicaciones
  actuales de todos los seleccionados.
- **Resultados:** cada activo se confirma o falla por separado. La pantalla
  muestra el resultado por extintor, enlaza los movimientos creados y permite
  reintentar solo los pendientes sin reenviar los que ya se registraron.
- **Pruebas:** 7 unitarias de la pantalla, 7 de los cálculos de disponibilidad y
  destino, 2 de selección en el listado y un flujo E2E que selecciona un activo y
  registra su salida en lote.

### Implementación 10D (mantenimiento)

- **Listado y detalle:** `/app/mantenimiento` (`maintenance.read`) consulta
  `GET /maintenance-orders` con filtros por estado, activo, proveedor, taller y
  orden, y pagina en servidor. `/app/mantenimiento/:id` muestra el resumen, los
  movimientos asociados y los servicios; las acciones de servicio y retorno solo
  aparecen con `maintenance.manage`, orden activa y, para el retorno, al menos un
  servicio registrado.
- **Envío:** `/app/extintores/:id/mantenimiento` exige `maintenance.manage`,
  `extinguishers.read`, `locations.read` y `catalogs.read`. El destino es
  exactamente un proveedor externo activo (`PROVEEDOR_MANTENIMIENTO`/`TALLER`) o
  un taller interno activo. Un proveedor externo exige referencia documental; un
  taller interno no. El origen y la `rowVersion` los valida el servidor. Si no
  hay proveedores pero sí talleres, el formulario arranca en taller interno.
- **Servicios:** `/app/mantenimiento/:id/servicios/nuevo` registra
  `MANTENIMIENTO`, `RECARGA`, `REPARACION` o `PRUEBA_HIDROSTATICA` con resultado,
  fechas y certificado opcionales. En una orden externa el proveedor se toma de la
  orden; en una interna el responsable es el usuario autenticado (suposición
  documentada: `maintenance.manage` no incluye `users.read`). El costo y la moneda
  se informan juntos o quedan ambos vacíos, sin moneda por defecto (D-29).
- **Retorno:** `/app/mantenimiento/:id/retorno` exige un destino `ALMACEN`/`AREA`
  activo, al menos un servicio, `receivedBy`, motivo, `rowVersion` y, si la orden
  es externa, referencia documental. La fecha por defecto es posterior al envío,
  al último servicio y al instante actual. El servidor cierra la orden
  (`CERRADA`), registra `RETORNO_MANTENIMIENTO` y actualiza la colocación en una
  transacción.
- **Doble envío y errores:** envío, servicio y retorno generan una
  `Idempotency-Key` por intento y bloquean el botón mientras `submitting` está
  activo. Envío y retorno confirman con `ConfirmDialogComponent`; un
  `CONCURRENCY_CONFLICT` ofrece recargar la orden.
- **Corrección reactiva:** el selector de destino del envío usa una señal
  actualizada con `valueChanges`; así el formulario cambia entre proveedor y
  taller sin depender de una lectura no reactiva del formulario.
- **Pruebas:** 5 unitarias del listado, 7 del detalle, 7 del envío, 6 de servicios
  y 8 del retorno (179/179 en total), más un flujo E2E que envía a un taller
  interno, registra un servicio, cierra la orden con el retorno y verifica que ya
  no admite acciones (16/16 E2E).

### Implementación 10E (inspecciones)

- **Listado y detalle:** `/app/inspecciones` (`inspections.read`) consulta
  `GET /inspections` con filtros por código de activo, resultado y rango de fecha
  de inspección, y ordena por fecha de inspección o de registro; los filtros y la
  página viven en la URL y el servidor filtra y pagina. `/app/inspecciones/:id`
  muestra el resumen, la auditoría, el checklist y las observaciones. Ninguna de
  las dos pantallas ofrece edición ni borrado: la corrección de una inspección
  sigue diferida a `POST /inspections/:id/corrections`.
- **Registro:** `/app/extintores/:id/inspeccion` exige `inspections.create` y
  `extinguishers.read` (ADMIN y SEGURIDAD). La ficha del activo muestra el acceso
  solo si el extintor no está retirado y el usuario tiene el permiso.
- **Checklist libre:** el formulario no impone un catálogo reglamentario; el
  usuario agrega pares punto/resultado y el cliente rechaza nombres vacíos,
  duplicados (sin distinguir mayúsculas) y payloads mayores a 20 KB, que es el
  límite del servidor. Así no se inventan periodos ni criterios.
- **Datos del hecho:** la fecha y hora por defecto es el instante local; el
  inspector se precarga con el usuario autenticado porque `inspections.create` no
  implica `users.read`. La próxima fecha es opcional, debe ser posterior a la
  fecha de la inspección (`PRESCRIPTION_INVALID`) y se toma del certificado o del
  responsable autorizado.
- **Sin efectos laterales:** la inspección no cambia la condición técnica, la
  ubicación ni `rowVersion`; solo actualiza la proyección `INSPECCION` cuando el
  hecho es más reciente que la fecha vigente.
- **Doble envío y errores:** cada intento usa una `Idempotency-Key` nueva y el
  botón se bloquea mientras `submitting` está activo. Tras el alta se navega al
  detalle con `?created=true`, que muestra el aviso una sola vez.
- **Fechas estables en pruebas:** `T-INS-06` fijaba `nextDueDate=2026-12-01`; al
  llegar esa fecha la validación la rechazaba por no ser posterior al hecho. Ahora
  la calcula a partir del alta, así que no caduca con el calendario.
- **Pruebas:** 4 unitarias de la API, 5 del listado, 4 del detalle y 7 del alta
  (201/201 en total), 2 nuevas de la ficha del activo, y un flujo E2E que registra
  una inspección con checklist, verifica la próxima fecha y vuelve a la ficha
  (17/17 E2E).

### Implementación 10F (alertas y umbrales)

- **Listado:** `/app/alertas` (`alerts.read`) consulta `GET /alerts` con filtros
  por categoría, estado, ubicación, código de activo y bajas incluidas, y ordena
  por fecha objetivo, días restantes, código o estado. Los filtros y la página
  viven en la URL y el servidor filtra, ordena y pagina; el cliente no
  reclasifica ninguna fecha. La tabla muestra ubicación o entidad externa, fecha
  objetivo, días restantes, estado y umbral aplicado, y enlaza a la ficha solo con
  `extinguishers.read`.
- **Resumen:** se alimenta de `GET /alerts/summary` con los mismos filtros menos
  `status`, de modo que los cuatro contadores muestran la distribución completa y
  no un único estado. La pantalla explica esa decisión.
- **Configuración:** `/app/alertas/configuracion` (`alerts.settings`) lista las
  seis categorías con `enabled` y `daysBefore`. Dejar los días vacíos envía
  `null` y desactiva "por vencer" para esa categoría; no se siembran periodos
  (D-11). Cada fila se guarda por separado y muestra la última actualización y su
  autor; el botón queda deshabilitado hasta que la fila cambia y un guardado
  simultáneo en otra fila espera su turno.
- **Campo numérico:** `<input type="number">` entrega un número, no una cadena;
  el primer intento llamaba `trim()` sobre él y el guardado se detenía sin error
  visible. Ahora el control admite `string | number`, normaliza ambos y una prueba
  unitaria cubre el caso.
- **Pruebas:** 5 unitarias de la API, 6 del listado y 6 de la configuración
  (218/218 en total), más dos flujos E2E que consultan el resumen y guardan un
  umbral que persiste al recargar (19/19 E2E, con axe).

### Implementación 10G (reportes y CSV)

- **Rutas:** `/app/reportes` redirige a `/app/reportes/inventario`; las pestañas
  `movimientos`, `mantenimiento`, `inspecciones` y `bajas` son rutas propias
  (`reports.read`) para que los filtros vivan en la URL y se puedan compartir.
  Cada pestaña conserva su encabezado, filtros, tabla y paginación.
- **Contrato:** no se agregó API nueva. Las páginas consumen
  `GET /reports/{inventory,movements,maintenance,inspections,retired}` con los
  mismos modelos de filtros del listado operativo; mantenimiento añade el rango
  de retorno previsto y bajas usa tipo `BAJA`/`AJUSTE`, motivo, autorización y
  movimiento corregido.
- **Exportación:** el botón solo aparece con `reports.export` y llama
  `GET /reports/:type/export?format=csv` con los filtros activos. El nombre del
  archivo se lee de `Content-Disposition`; si falta, se usa
  `reporte-<tipo>.csv`. El CSV no se pagina y el servidor limita a 100 000
  filas; la pantalla lo advierte.
- **Descarga:** `ApiClient.getBlobResponse` conserva las cabeceras y
  `shared/utils/download.ts` libera el object URL después de iniciar la
  descarga. Un doble clic no repite la petición porque el botón se deshabilita
  mientras exporta.
- **Pruebas:** 7 unitarias de la API y del nombre del CSV, 22 casos de páginas
  y 2 de configuración de rutas (251/251 en total), más 3 flujos E2E que
  recorren las pestañas, aplican un filtro de servidor y descargan el CSV real
  (22/22 E2E, con axe).

### Implementación 10H-1 (administración de usuarios y roles)

- **Alcance:** alta y edición de usuarios, asignación de roles, desactivación,
  restablecimiento de contraseña y matriz de permisos por rol. Ubicaciones,
  catálogos y auditoría quedan para los bloques 10H-2, 10H-3 y 10H-4.
- **Contrato:** no se agregó API nueva. La interfaz usa `GET/POST /users`,
  `PATCH /users/:id`, `POST /users/:id/deactivate`,
  `POST /users/:id/reset-password`, `GET /roles`, `GET /permissions` y
  `PUT /roles/:id/permissions`. El servidor sigue validando roles, contraseña y
  permisos; el cliente solo decide qué mostrar.
- **Rutas:** `/app/admin` redirige a `/app/admin/usuarios`. El listado exige
  `users.read`; el alta y la edición exigen `users.manage` + `users.read`; la
  matriz de roles se consulta con `users.read` y solo se guarda con
  `roles.manage`. Las rutas del formulario se declaran antes que el listado para
  que `nuevo` y `:id` no se confundan.
- **Listado:** filtros de estado y rol en la URL, paginación de servidor y
  acciones por fila. La fila del propio usuario no ofrece desactivación y el
  restablecimiento pide confirmación. La contraseña temporal se muestra una sola
  vez y no se vuelve a solicitar.
- **Alta y edición:** el correo es inmutable al editar; la contraseña es
  opcional al crear (vacía genera una temporal) y se valida entre 12 y 128
  caracteres. Un usuario no puede modificar sus propios roles desde la interfaz.
- **Autobloqueo:** el backend rechaza con `409 SELF_ADMIN_LOCKOUT` la
  desactivación propia, el cambio de los propios roles y la edición de un rol
  asignado al actor cuando la proyección de permisos le quitaría
  `users.manage` o `roles.manage`. La matriz marca la advertencia y deshabilita
  el guardado en ese caso. Desactivar a otro administrador sigue permitido.
- **Roles:** código y nombre son inmutables en el MVP. Cada rol se guarda por
  separado con el conjunto completo de permisos y el cambio queda auditado; los
  permisos se agrupan por recurso y se traducen en la interfaz.
- **Pruebas:** 13/13 casos E2E de RBAC en el backend, incluidos 5 de
  autoprotección; 137/137 unitarias del backend. En el frontend, 278/278 pruebas
  unitarias en 54 archivos, lint, typecheck y build de producción sin avisos. La
  suite E2E completa pasa 24/24 con axe, incorporando los dos flujos
  administrativos.

### Implementación 10H-2 (administración de ubicaciones)

- **Alcance:** listado de sedes, almacenes, áreas y talleres con filtros y
  paginación de servidor, alta con sede padre, edición de nombre y dirección, y
  desactivación. Catálogos y auditoría quedan para los bloques 10H-3 y 10H-4.
- **Contrato:** no se agregó API nueva. La interfaz usa `GET /locations`
  (listado y árbol), `GET /locations/:id`, `POST /locations`,
  `PATCH /locations/:id` y `POST /locations/:id/deactivate`. El servidor sigue
  validando la jerarquía (solo una sede activa puede ser padre y una sede no
  tiene padre), la unicidad del nombre por padre, los conflictos de
  desactivación y la auditoría.
- **Rutas:** `/app/admin/ubicaciones` exige `locations.read`; el alta y la
  edición exigen `locations.manage` + `locations.read`. Las rutas del formulario
  se declaran antes que el listado para que `nueva` y `:id` no se confundan.
- **Navegación:** se agrega un componente compartido `AdminNavComponent` con las
  pestañas Usuarios, Roles y permisos y Ubicaciones, filtradas por
  `users.read`/`locations.read`. Las pantallas de 10H-1 lo reutilizan; no hay
  enlaces muertos.
- **Listado:** filtros de búsqueda, tipo y estado en la URL, paginación de
  servidor y contadores de extintores y sububicaciones. La fila enlaza a la
  edición solo con permiso de administración.
- **Alta y edición:** el código lo genera el servidor. Al crear, el tipo decide si
  se exige sede padre; al cambiar a sede se limpia el padre. Al editar solo se
  envían nombre y dirección porque el tipo y el padre son inmutables en el MVP y
  el servidor no ofrece esa transición.
- **Desactivación:** solo se habilita sin extintores en la ubicación; una
  sububicación activa o una orden de mantenimiento abierta se rechazan con el
  mensaje del servidor. El historial y la auditoría se conservan y no existe
  reactivación ni borrado en esta fase.
- **Pruebas:** 298/298 unitarias del frontend en 58 archivos, lint, typecheck y
  build de producción sin avisos; backend sin cambios (137/137). La suite E2E
  completa pasa 25/25 con axe e incorpora el flujo de alta, búsqueda, edición y
  desactivación de una sede.

### Implementación 10H-3 (administración de catálogos)

- **Alcance:** listado con filtros y paginación de servidor, alta, edición y
  activación/desactivación de tipos de extintor y contrapartes externas. La
  auditoría queda para el bloque 10H-4.
- **Contrato:** se agrega `GET /extinguisher-types/:id` con `catalogs.read`
  porque el formulario de edición necesitaba el detalle completo (el listado no
  expone todos los campos). El resto usa `GET/POST/PATCH /extinguisher-types` y
  `GET/POST/PATCH /external-parties`. El servidor valida los DTO, la unicidad de
  códigos, la inmutabilidad del código, la vida útil entera entre 1 y 65535 y
  recalcula las fechas `EQUIPO` cuando cambia la vida útil.
- **Rutas:** `/app/admin/catalogos` redirige a tipos; los listados exigen
  `catalogs.read` y el alta/edición `catalogs.manage` + `catalogs.read`. Las
  rutas `nuevo`/`nueva` se declaran antes que `:id` para no confundirlas.
- **Navegación:** `AdminNavComponent` incorpora Catálogos filtrado por
  `catalogs.read`. Un `CatalogsNavComponent` separa Tipos de extintor y
  Contrapartes externas; ambas pestañas están implementadas.
- **Listado:** búsqueda, estado y, en contrapartes, tipo, todos en la URL y con
  paginación de servidor. Se muestran los extintores y órdenes que referencian
  cada contraparte y el número de extintores por tipo. La fila enlaza a la
  edición solo con permiso de administración y permite desactivar o reactivar.
- **Alta y edición:** el código solo se define al crear y el formulario de
  edición lo muestra como dato bloqueado. Los campos opcionales vacíos se envían
  como `null`. Al desactivar, los extintores y órdenes existentes conservan la
  referencia y el catálogo deja de ofrecerse en operaciones nuevas; la interfaz
  lo explica antes de confirmar.
- **Pruebas:** 331/331 unitarias del frontend en 64 archivos, lint, typecheck y
  build de producción sin avisos; backend 137/137 y `catalogs.e2e-spec.ts`
  10/10. La suite E2E completa pasa 27/27 con axe e incorpora los flujos de
  tipos de extintor (alta, edición, desactivación y reactivación) y de
  contrapartes externas (alta, edición y desactivación).

### Implementación 10H-4 (administración de auditoría)

- **Alcance:** consulta de solo lectura de la auditoría con filtros de servidor
  por tipo de entidad, acción exacta, UUID del actor y rango de fechas, más
  paginación y un detalle en línea con los datos anteriores/posteriores y los
  metadatos de la solicitud (IP, agente de usuario e identificador). No existe
  ninguna acción para editar, borrar ni archivar registros.
- **Contrato:** no se agregó API nueva. La pantalla usa `GET /audit-logs` con
  `audit.read`; el servidor valida el DTO (UUID del actor, fechas ISO 8601,
  paginación entre 1 y 100). El frontend convierte cada fecha de calendario a un
  instante inclusivo con desplazamiento `-05:00` para que el día filtrado
  coincida con el que ve el usuario en `America/Lima`.
- **Portada de administración:** `/app/admin` ahora carga `AdminHomePage`, que
  redirige con `replaceUrl` a la primera sección legible en el orden
  `users.read` → `locations.read` → `catalogs.read` → `audit.read` y, si no hay
  ninguna, a `sin-permiso`. Así los roles que solo pueden ver catálogos o
  auditoría no caen en una pantalla prohibida al abrir «Administración».
- **Rutas y navegación:** `/app/admin/auditoria` exige `audit.read`.
  `AdminNavComponent` incorpora la pestaña Auditoría filtrada por ese permiso y
  el enlace «Administración» del armazón se muestra con cualquiera de
  `users.read`, `locations.read`, `catalogs.read` o `audit.read`.
- **Interfaz:** los filtros viven en la URL y se aplican en el servidor; el
  detalle se abre y cierra en la misma página. Se valida el UUID del actor y el
  orden del rango de fechas antes de consultar. La lista distingue el vacío con
  filtros del vacío sin registros y ofrece reintento ante errores.
- **Pruebas:** 349/349 unitarias del frontend en 67 archivos, lint, typecheck y
  build de producción sin avisos; backend sin cambios (137/137). La suite E2E
  completa pasa 28/28 con axe e incorpora la consulta de auditoría (filtro por
  `AUTH` y `AUTH_LOGIN_SUCCEEDED`, apertura y cierre del detalle) y la
  redirección de la portada de administración.

---

## 14. Fase 11 — Operación sin conexión (PWA)

### Objetivo

Permitir consultar y preparar movimientos e inspecciones sin red, sin comprometer la regla de validar el origen contra el estado vigente en el servidor.

### Dependencias

- Fase 10.
- D-14 (offline aprobado: PWA con lectura en caché y borradores confirmados al sincronizar; ventana de 7 días).

### Alcance

- Service worker y caché del shell y de los datos del alcance asignado.
- IndexedDB cifrada, limitada al usuario y a sus sedes/áreas.
- Registro de dispositivos y permiso `devices.manage`.
- Cola de borradores con `clientUuid` y estados pendiente/conflicto.
- Endpoints `/sync/scope`, `/sync/drafts` y `/sync/status`.
- Confirmación en servidor con validación de origen, permisos y reglas; rechazo completo sin cambios parciales.
- Bloqueo de `BAJA`, `AJUSTE`, cambio de condición y administración sin conexión.
- Ventana máxima de 7 días sin sincronizar, aplicada en cliente y servidor.
- UI de sincronización: pendientes, conflictos y última sincronización.
- Pruebas T-OFF-01..12.

### Archivos esperados

```text
backend/src/sync/
frontend/src/app/offline/
frontend/src/app/core/offline/
frontend/ngsw-config.json
prisma/migrations/*_devices_and_capture_fields/
docs/offline.md
```

### Criterios de aceptación

- Un borrador nunca altera ubicación, estado, condición ni fechas antes de confirmarse.
- Un conflicto de origen se rechaza completo y se muestra para corrección.
- El reenvío del mismo `clientUuid` no duplica el registro.
- Las operaciones sensibles se bloquean sin conexión en UI y API.
- La ventana de 7 días se aplica en cliente y servidor.
- Los datos locales están cifrados y se eliminan al cerrar sesión con advertencia si hay pendientes.
- T-OFF-01..12 ejecutadas y reportadas.

### Pruebas

- T-OFF-01..12.
- T-MOV-01..03 y T-INS-01..06 repetidas en modo offline.
- T-SEC-02/03 para permisos al sincronizar.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Conflictos de origen frecuentes | Mostrar la ubicación vigente y permitir corregir; no aplicar cambios parciales. |
| Pérdida de borradores | Cifrado local, aviso al cerrar sesión y sincronización temprana. |
| Usuario revocado que sigue operando | Ventana de 7 días y revalidación de permisos en cada sincronización. |
| Complejidad de la cola | Librería simple, pruebas de idempotencia y límites de alcance claros. |

### Verificación

```bash
npm run test
npm run e2e -- --grep offline
npm run lint
npm run typecheck
npm run build
```

### Implementación 11A (dispositivos y alcance de sincronización)

- **Alcance:** registro y administración de dispositivos offline, descarga del
  alcance de lectura y estado de la ventana de sincronización. La cola de
  borradores y la confirmación de movimientos quedan para 11B.
- **Contrato de dispositivos:** `POST /devices` recibe `label` y
  `assignedUserId`; el código `DIS-000001` lo genera el servidor con un contador
  transaccional. `GET /devices` y `PATCH /devices/:id` exigen
  `devices.manage`; `GET /devices/mine` lista solo los dispositivos del usuario
  autenticado. El alta y los cambios quedan en auditoría como `DEVICE_CREATED` y
  `DEVICE_UPDATED`.
- **Contrato de sincronización:** `GET /sync/scope?deviceId=...` exige
  `extinguishers.read` y `locations.read`, valida que el dispositivo esté activo
  y dentro de la ventana de 7 días, y actualiza `lastSyncAt`. Devuelve hora del
  servidor, usuario y permisos, dispositivo, ventana, ubicaciones, tipos,
  contrapartes activas y fichas resumidas; los catálogos se incluyen solo con
  `catalogs.read`. `GET /sync/status?deviceId=...` no renueva la ventana y
  devuelve `canSync`.
- **Seguridad:** un usuario sin `devices.manage` solo puede operar con sus
  propios dispositivos; para no revelar dispositivos ajenos se responde 404. Un
  dispositivo inactivo devuelve `DEVICE_INACTIVE` y una ventana vencida
  `SYNC_WINDOW_EXPIRED`, ambos con 409 en `scope`.
- **Ventana:** se ancla en `lastSyncAt` y, si no existe, en `createdAt`; son siete
  días móviles exactos. El estado sigue siendo legible aunque la ventana esté
  vencida, pero `canSync` queda en `false`.
- **Esquema:** no se requirió migración; `devices`, `Device` y el permiso
  `devices.manage` ya existían desde la fase 1 y la semilla.
- **Pruebas:** backend 141/141 unitarias (17 archivos), lint y typecheck sin
  errores; `devices-sync.e2e-spec.ts` 10/10 con `T-SYNC-01..10` (alta, permisos,
  asignación inactiva, dispositivos propios/ajenos, alcance, estado, ventana,
  dispositivo inactivo, administración de terceros y filtros).

### Implementación 11B (confirmación de borradores offline)

- **Alcance:** `POST /sync/drafts` confirma un lote de hasta 50 borradores de
  movimiento, inspección, envío a mantenimiento y retorno de mantenimiento. Cada
  ítem se procesa en su propia transacción; un rechazo no revierte los demás.
- **Captura:** cada hecho confirmado guarda `captureMode = OFFLINE`, `deviceId`,
  `syncedAt` (hora del servidor), `clientUuid` y, en auditoría, el reloj declarado
  por el dispositivo, el desfase en segundos y una advertencia cuando supera la
  tolerancia. La hora del hecho sigue siendo la enviada en el payload.
- **Idempotencia:** la clave interna es `sync:<clientUuid>`. Un `clientUuid` ya
  confirmado devuelve `DUPLICATE` y no duplica el hecho; si el registro
  idempotente demuestra que el payload cambió, responde `RULE_VIOLATION`.
- **Permisos y reglas:** movimiento exige `movements.create`, inspección exige
  `inspections.create` y mantenimiento exige `maintenance.manage`. El origen y el
  `rowVersion` se validan igual que en línea; un origen ya modificado devuelve
  `ORIGIN_MISMATCH` y un permiso revocado `PERMISSION_REVOKED`.
- **Operaciones sensibles:** `BAJA`, `AJUSTE`, cambio de condición y los kinds
  `RETIRE`, `ADJUSTMENT`, `CONDITION_CHANGE` se rechazan completos antes de
  escribir con `422 OFFLINE_NOT_ALLOWED`.
- **Dispositivo y ventana:** un dispositivo inactivo rechaza todos los ítems con
  `DEVICE_INACTIVE` y una ventana vencida con `SYNC_WINDOW_EXPIRED` (respuesta
  200 con el detalle por ítem). Tras un lote dentro de la ventana se actualiza
  `lastSyncAt`.
- **Mantenimiento:** el envío y el retorno reutilizan `MaintenanceService` y sus
  reglas; el movimiento generado conserva los metadatos de captura y la orden se
  crea o cierra dentro de la misma transacción.
- **Pruebas:** `sync-drafts.e2e-spec.ts` 12/12 (`T-OFF-03..09`, `T-OFF-12`,
  confirmación de inspección, envío/retorno de mantenimiento, independencia por
  ítem y `S-11-6`); backend 141/141 unitarias y 201/201 e2e.

### Implementación 11C (PWA y lectura cifrada)

- **Alcance:** pantalla `/app/sincronizacion` con selección de dispositivo
  (`GET /devices/mine`), estado de la ventana (`GET /sync/status`), descarga del
  alcance (`GET /sync/scope`) y consulta de solo lectura de la copia local
  cifrada cuando la red falla o la ventana sigue vigente. Las operaciones
  offline y su confirmación quedan para 11B/11D.
- **Cifrado local:** el alcance se guarda en IndexedDB como sobre AES-GCM de 256
  bits (`EncryptedEnvelope`) con clave no extraíble por usuario. La metadata
  legible se limita a dispositivo, fechas, tipo y estado del borrador; el
  contenido y la ficha completa nunca se guardan en texto plano.
- **Ventana y modo offline:** el cliente solo muestra fichas de la copia local
  mientras `expiresAt` siga vigente. Al vencer, oculta la lectura, muestra el
  aviso de sincronización y deshabilita la descarga; el servidor vuelve a validar
  la ventana en cada sincronización. Un fallo de red activa el aviso de modo
  offline y la copia local; un error de regla no se presenta como falta de red.
- **PWA:** service worker generado por `@angular/service-worker` con
  `ngsw-config.json`, manifiesto `manifest.webmanifest`, iconos PNG 192/512 y
  maskable (más SVG de respaldo), y registro `registerWhenStable:30000` solo
  cuando no es desarrollo. El service worker cachea únicamente el shell y los
  recursos estáticos; no hay `dataGroups` de API para no conservar respuestas sin
  cifrar.
- **Pruebas:** 7/7 unitarias de `sync-page.spec.ts` (selección y estado,
  descarga y persistencia, fallback offline, copia vencida, búsqueda, sin
  dispositivos y descarga bloqueada). Frontend: 381/381 en 72 archivos, lint,
  typecheck y build de producción correctos; el build genera `ngsw-worker.js`,
  `ngsw.json`, manifiesto e iconos.

### Implementación 11D (captura de borradores y conflictos)

- **Alcance:** captura explícita de borradores cifrados desde los formularios
  operativos, cola de sincronización con estados y conflictos, y advertencia más
  limpieza de datos locales al cerrar sesión. Las operaciones sensibles (`BAJA`,
  `AJUSTE`, cambio de condición y administración) siguen siendo solo en línea
  (D-14).
- **Captura explícita:** movimiento, inspección, envío y retorno de mantenimiento
  muestran la acción **Guardar borrador sin conexión**. El guardado valida copia
  local vigente, `expiresAt`, dispositivo activo y permiso; luego crea un
  `clientUuid` y persiste el sobre cifrado con el `deviceId` del alcance. Un envío
  en línea fallido no se convierte automáticamente en borrador.
- **Lectura offline:** si la consulta de la ficha falla por red (`status 0` o
  `NETWORK_ERROR`) y la copia local sigue vigente, los formularios cargan los
  datos desde `offline-scope.mapper`. El usuario ve el aviso de modo offline; un
  error de regla nunca se presenta como falta de red. El retorno de mantenimiento
  no se carga desde la copia porque la orden no forma parte de `SyncScopeView`.
- **Cola y conflictos:** `DraftQueueService` agrupa por dispositivo, marca
  `SYNCING`, elimina los `CONFIRMED` y `DUPLICATE`, deja `CONFLICT` con código y
  mensaje, y restaura `PENDING` si falla la red. La pantalla permite sincronizar
  todo, reintentar un conflicto o descartarlo con confirmación.
- **Cierre de sesión:** `AppShell` consulta los borradores pendientes y advierte
  con su cantidad; al confirmar intenta eliminar alcance, borradores y clave del
  usuario y navega a `/login`, sin bloquearse si falla la API o el almacenamiento
  local.
- **Esquema y seguridad:** sin migración; se reutiliza el sobre AES-GCM con clave
  no extraíble por usuario. La metadata legible se limita a dispositivo, tipo,
  estado y fechas. El servidor sigue siendo la única fuente de verdad y valida de
  nuevo cada borrador (ventana, dispositivo, permisos y reglas).
- **Pruebas:** `offline-draft.service.spec.ts` 7/7, `offline-scope.mapper.spec.ts`
  4/4, `draft-queue.service.spec.ts` 6/6, `sync-page.spec.ts` 12/12 y
  `app-shell.spec.ts` 5/5; los formularios cubren guardado de borrador y carga
  offline. Frontend: 413/413 en 76 archivos, lint, typecheck y build de producción
  correctos.

### Implementación 11E (documentación, evidencia y CI)

- **Guía operativa:** `docs/offline.md` documenta el alta de dispositivos, la
  descarga y vigencia del alcance, el cifrado local, los cuatro tipos de borrador,
  los estados de la cola, los códigos de conflicto, el cierre de sesión, la
  instalación de la PWA y las limitaciones conocidas.
- **Evidencia:** `docs/evidencias/fase-11.md` registra los comandos ejecutados y
  sus resultados reales: backend 141/141 unitarias y 201/201 e2e; frontend 413/413
  en 76 archivos; lint, typecheck, build y `check:pwa` correctos; MySQL 8.4.13.
- **CI:** se agregó `frontend/scripts/check-pwa.mjs` y el script
  `npm run check:pwa`, invocado después del build en `.github/workflows/ci.yml` y
  en `scripts/verify.ps1` / `scripts/verify.sh`. Falla si el build no contiene
  `ngsw-worker.js`, `ngsw.json`, el manifiesto o los iconos, o si el manifiesto no
  declara modo `standalone`, `start_url` e iconos.
- **Documentación de proyecto:** `README.md` enlaza la guía offline y la evidencia
  de la fase 11; `docs/plan-de-pruebas.md` (§4.11d) conserva la matriz de casos de
  captura y conflictos.

---

## 15. Fase 12 — E2E, seguridad, rendimiento y despliegue

### Objetivo

Pasar de “funciona en desarrollo” a “operable con seguridad y respaldo”.

### Dependencias

- Fase 11.
- D-21 (retención, aprobada: conservación indefinida en el MVP), D-22 (volumen, aprobado: 10 000 activos y 100 000 movimientos), D-23 (despliegue y respaldo, aprobado: híbrido con RPO 24 h / RTO 4 h).

### Alcance

- Suite E2E completa y estable.
- Pruebas de seguridad y autorización.
- Pruebas de rendimiento con volumen sintético.
- Revisión de accesibilidad.
- Migración desde cero y desde versión anterior.
- Backup/restauración probada.
- Despliegue híbrido: app en nube con HTTPS y MySQL on-premise por red privada o túnel cifrado (D-23).
- Respaldo diario cifrado y restauración cronometrada dentro de RPO 24 h / RTO 4 h (D-23).
- Verificación de conservación indefinida: sin jobs de purga, archivo ni anonimización (D-21).
- Verificación de la operación offline en el entorno real: ventana de 7 días, conflictos y datos locales cifrados (D-14).
- Configuración de producción (HTTPS, CORS, secrets, logs, health).
- Runbook de operación, respaldo, restauración e incidentes.
- Manual de usuario breve.
- Capacitación/demostración.

### Archivos esperados

```text
docs/operacion.md
docs/respaldo-y-restauracion.md
docs/manual-usuario.md
docs/seguridad.md
docs/rendimiento.md
scripts/backup.sh
scripts/restore.sh
.github/workflows/ci.yml
frontend/e2e/
backend/test/
```

### Criterios de aceptación

- E2E-01/02/03 aprobados.
- Sin vulnerabilidades críticas/altas abiertas o excepción documentada.
- Performance dentro de objetivos o limitaciones documentadas.
- Migración y restauración probadas.
- HTTPS y CORS configurados.
- Backups automáticos y restauración verificada.
- Runbook y manual listos.
- No hay secretos en el repositorio.

### Pruebas

- T-MIG-01 a T-MIG-10.
- T-SEC-01 a T-SEC-17.
- T-OFF-01 a T-OFF-12.
- T-PER-01 a T-PER-06.
- Accesibilidad.
- Simulacro de restauración.

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Diferencias entre desarrollo y producción | Misma versión MySQL/Node; configuración por entorno. |
| Backup no restaurable | Simulacro obligatorio. |
| Cámara solo en HTTPS | Certificado y prueba en dominio real. |
| Adopción operativa | Manual, capacitación y datos de ejemplo. |

### Verificación

```bash
npm run verify
npm run e2e
./scripts/perf.ps1
# Restauración en base limpia
./scripts/restore.sh <backup>
```

### Implementación 12A (E2E de aceptación)

- **Alcance:** convertir E2E-01, E2E-02 y E2E-03 del plan de pruebas en suites
  ejecutables contra la API real, con usuarios de rol creados por API y una base
  desechable. No se modifica código de producción.
- **Usuarios de rol:** `ensureRoleUser` crea el usuario, cambia la contraseña
  temporal por una definitiva y comprueba el login final. Así `ALMACEN`,
  `SEGURIDAD`, `CONSULTA` y `ADMIN` actúan con sus permisos reales, sin reutilizar
  sesiones ni mutar la matriz de roles.
- **E2E-01 (`frontend/e2e/acceptance.spec.ts`):** ciclo serial de 11 pruebas con
  `ALMACEN` para alta, etiqueta, escaneo manual, salida e historial, envío a taller
  y retorno; `SEGURIDAD` para inspección, servicio y baja; `ADMIN` para umbral de
  30 días, alerta `POR_VENCER` y auditoría; `CONSULTA` recibe 403 en la API y la
  interfaz redirige a sin permiso.
- **E2E-02 (`frontend/e2e/resilience.spec.ts`):** cámara denegada con alternativa
  manual, código inexistente sin alta, `ORIGIN_MISMATCH` por API y conflicto de
  origen en la interfaz sin confirmar, doble clic que produce un solo movimiento,
  pérdida de red simulada sin éxito falso y refresh inválido que vuelve al login
  sin bucle.
- **E2E-03 (`frontend/e2e/permissions.spec.ts`):** `CONSULTA` solo lectura;
  `ALMACEN` sin baja, ajuste ni cambio de condición; `SEGURIDAD` con inspección,
  condición y baja pero sin administración de usuarios; `ADMIN` con acceso a
  usuarios y roles; usuario inactivo con 401 genérico.
- **Pruebas:** `npm run e2e` ejecutó 8 archivos y 51 pruebas aprobadas en 3.0 min;
  `typecheck` y `lint` del frontend sin errores. La evidencia está en
  `docs/evidencias/fase-12.md`.
- **Limitación registrada:** la pérdida de sesión se simula interceptando un 401
  y un refresh 401, porque revocar la cookie `HttpOnly` desde fuera del navegador
  no invalida el access token en memoria. La rotación y reutilización reales de
  refresh se cubren en `backend/test/auth.e2e-spec.ts` (T-AUT-04/05/07).

### Implementación 12B (seguridad)

- **Configuración centralizada:** `backend/src/app-setup.ts` aplica Helmet,
  CORS, cookies, validación y HTTPS tanto en `main.ts` como en `createTestApp`.
  Evita que las pruebas E2E validen una configuración distinta de producción.
- **Cabeceras:** Helmet añade `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`,
  CSP restrictiva en producción y oculta `X-Powered-By`. La CSP permite estilos
  y scripts inline solo para Swagger UI y la etiqueta imprimible.
- **HTTPS:** en producción se activa por defecto HSTS (180 días,
  `includeSubDomains`) y la redirección 308 de HTTP a HTTPS. `TRUST_PROXY_HOPS`
  permite reconocer el TLS terminado en el proxy; `PUBLIC_ORIGIN` fija el destino
  canónico y es obligatorio en producción cuando la redirección está activa.
- **Validación de entorno:** en producción se exige `COOKIE_SECURE=true`,
  `DATABASE_URL`, `JWT_ACCESS_SECRET` de al menos 32 caracteres y se validan
  `TRUST_PROXY_HOPS` y `PUBLIC_ORIGIN` (solo HTTPS, sin ruta).
- **CORS:** se mantiene la lista exacta de `CORS_ORIGINS`; un origen no listado no
  recibe `Access-Control-Allow-Origin`. La cookie de refresh conserva
  `HttpOnly`, `Secure` en producción y `SameSite=Strict`.
- **Pruebas añadidas:** `app-setup.spec.ts` (redirección, HSTS, CSP y cabeceras),
  `security.e2e-spec.ts` (CORS), `extinguishers.e2e-spec.ts` T-SEC-03 (campos no
  permitidos) y T-SEC-04 (inyección SQL como texto), y
  `extinguisher-detail-page.spec.ts` T-SEC-05 (escape de HTML).
- **Dependencias:** `npm audit --omit=dev` deja 0 críticas y 0 altas en frontend;
  el backend conserva 4 altas de `@prisma/config` (CLI, fuera del camino HTTP)
  documentadas como excepción en `docs/seguridad.md`. `npm audit fix` eliminó la
  crítica de `cross-spawn` en dependencias de desarrollo.
- **Documentación:** `docs/seguridad.md` contiene la configuración de producción,
  la matriz T-SEC-01..17, las limitaciones y la excepción de dependencias.
- **Infraestructura:** `docker-compose.yml` publica MySQL solo en `127.0.0.1`;
  D-23 exige red privada o túnel cifrado en producción.

### Implementación 12C (rendimiento)

- **Datos sintéticos:** `backend/prisma/perf-seed.ts` genera un escenario
  determinista (PRNG con semilla) de 10 000 extintores, 100 000 movimientos y
  10 000 fechas `EQUIPO` sobre una base desechable `site_perf`. Solo se ejecuta
  si el nombre de la base coincide con `site_perf` (o `PERF_ALLOW_DB`), conserva
  los 3 extintores de demostración y no crea umbrales (`days_before` nulo) para
  no inventar periodos.
- **Medición:** `backend/scripts/perf-measure.mjs` mide por HTTP T-PER-01..06 con
  calentamiento, 20 iteraciones (5 para el CSV), p50/p95/máximo y validación de la
  respuesta; falla con código distinto de cero si un p95 supera el objetivo.
  `backend/scripts/perf-explain.mjs` imprime los planes `EXPLAIN` principales y
  `scripts/perf.ps1` orquesta recreación, migración, semilla, build, API en el
  puerto 3100, medición y limpieza.
- **Ajuste de alertas y dashboard:** en `AlertsService` se sustituyó la carga
  anidada de Prisma por dos consultas (activos y fechas objetivo), la ubicación y
  el tercero se hidratan solo para la página devuelta y las fechas se resuelven
  con un `Map`. T-PER-04 pasó de 913 ms a 317 ms de p95 y T-PER-03 de 907 ms a
  352 ms. No cambian reglas, umbrales ni el contrato de la API.
- **Resultados (2026-12-06):** T-PER-01 30.3 ms, T-PER-02 24.3 ms, T-PER-03
  351.6 ms, T-PER-04 317.1 ms, T-PER-05 135.3 ms y T-PER-06 1 250.7 ms de p95;
  los seis cumplen. `EXPLAIN` confirma los índices existentes sin añadir nuevos.
- **Limitaciones:** medición secuencial en un solo equipo con MySQL local y datos
  recién sembrados; no sustituye una prueba de concurrencia. Detalle en
  `docs/rendimiento.md`.

### Implementación 12D (migración, respaldo y restauración)

- **Migraciones reproducibles:** `backend/scripts/verify-migrations.mjs` (script
  `db:verify-migrations`) crea una base desechable `site_mig_test`, migra desde
  cero, valida el esquema, ejecuta la semilla y comprueba que no se crean
  umbrales. Después copia `backend/prisma` a un directorio temporal, añade la
  migración de prueba `20991231235959_probe` y confirma que `migrate deploy` la
  aplica sin perder datos ni reaplicar migraciones en un segundo intento.
- **Seguridad del script:** solo acepta `site_mig_test` (o `MIGRATION_ALLOW_DB`) y
  rechaza `site`, `site_test`, `site_e2e` y `site_perf`; `MIGRATION_KEEP_DB=1`
  conserva la base para inspección. Se añadió el paso equivalente a CI con
  `MIGRATION_TEST_URL`.
- **Respaldo:** `scripts/backup.sh` usa `mysqldump --single-transaction --quick
  --triggers --no-tablespaces --hex-blob --set-gtid-purged=OFF` y cifra en la
  tubería con OpenSSL AES-256-CBC + PBKDF2-SHA256 (200 000 iteraciones). Nunca
  escribe texto plano: el archivo se crea como `.partial`, se valida la cabecera
  `Salted__`, se calcula SHA-256 y se renombra. Aplica `umask 077` y permisos
  `0600`.
- **Clave y alertas:** la clave se lee de `BACKUP_ENCRYPTION_KEY_FILE` (0600,
  recomendado) o `BACKUP_ENCRYPTION_KEY` (mínimo 32 caracteres). Ante fallo se
  descarta el parcial, se registra el error, se evalúa `BACKUP_FAILURE_HOOK` en un
  subshell y se sale con código distinto de cero (S-12D-3). La retención
  automática está desactivada por defecto (S-12D-1).
- **Restauración:** `scripts/restore.sh` exige `--yes`, valida la base destino
  contra `RESTORE_ALLOW_DB` (por defecto `site_restore`), bloquea bases protegidas
  salvo `RESTORE_ALLOW_PROTECTED=1`, verifica el checksum antes de descifrar y
  descifra en flujo hacia `mysql`. Puede eliminar la base destino
  (`RESTORE_DROP_EXISTING=1`) y otorgar permisos al usuario de la aplicación
  (`RESTORE_GRANT_USER`).
- **Utilidades compartidas:** `scripts/lib/db-common.sh` centraliza la lectura de
  `DATABASE_URL`/`MYSQL_*`, el uso de `MYSQL_PWD` (nunca `-p`), el soporte de
  `MYSQL_CONTAINER` y el checksum.
- **Simulacro (2026-12-07):** respaldo de `site_perf` (10 003 extintores, 100 003
  movimientos, 10 000 fechas) en 2 s y restauración en `site_restore` limpia en
  13 s en total (12 s de descifrado e importación). Las 21 tablas coincidieron
  sin diferencias; `prisma migrate status`
  informó «up to date»; la API en `NODE_ENV=production` respondió `/health`,
  permitió el login y devolvió `meta.total=10003`. La clave equivocada fue
  rechazada. Muy por debajo del RTO de 4 h; el RPO de 24 h lo cubre el respaldo
  diario.
- **Documentación:** `docs/respaldo-y-restauracion.md` describe variables,
  generación y custodia de la clave, programación con cron/systemd, copia externa,
  recuperación de producción y limitaciones. La evidencia está en
  `docs/evidencias/fase-12.md`.
- **Limitación:** solo existe `0001_init`, por lo que la migración incremental se
  ensaya con la migración de prueba en una copia temporal del esquema. No hay
  PITR/binlogs ni copia externa automática.

### Implementación 12E (producción, runbook y manual)

- **Arranque de producción corregido:** `backend/package.json` definía
  `start:prod` como `node dist/main`, pero `nest build` genera `dist/src/main.js`.
  Se corrigió a `node dist/src/main` y se verificó con
  `NODE_ENV=production` contra la base restaurada: `/health` respondió `ok`,
  el login funcionó y el listado devolvió `meta.total=10003`. Con un secreto
  corto el proceso sale con código 1 y un mensaje claro.
- **Plantilla de entorno:** `.env.production.example` reúne las variables
  obligatorias de producción (base, secreto JWT, cookies, CORS, proxy, HTTPS y
  límites) con marcadores ficticios; `.gitignore` la exceptúa de `.env.*`.
- **Runbook:** `docs/operacion.md` describe topología híbrida, requisitos,
  usuarios de MySQL por función, build y publicación, unidad systemd, proxy nginx
  de referencia, verificación posterior al arranque, logs y monitoreo, tareas
  periódicas, actualización/reversión, incidentes y seguridad operativa.
- **Manual:** `docs/manual-usuario.md` explica por roles el inventario, alta, QR y
  etiqueta, movimientos, mantenimiento, inspecciones, alertas, dashboard,
  reportes, operación offline, administración y mensajes frecuentes.
- **Contrato OpenAPI versionado:** `npm run openapi:export` (backend) regenera
  `docs/api/openapi.yaml` desde `buildOpenApiDocument` (`src/swagger.ts`), la
  misma función que sirve `/api/docs`, y sustituye el stub de fase 0. El documento
  (OpenAPI 3.0.0) contiene 61 rutas y 26 esquemas; la exportación es determinista.
  `backend/test/openapi.e2e-spec.ts` (T-API-CONTRACT-01) verifica que el contrato
  generado coincide con el YAML versionado.
- **Verificación (2026-12-07):** `scripts/verify.ps1` ejecutó backend y frontend
  completos sin fallos: 18 suites/150 pruebas unitarias, 17 suites/205 E2E de API,
  1 suite/33 de integración, `prisma validate`, build, y en frontend 76
  archivos/414 pruebas, build de producción y `check:pwa`.
- **H9:** la evidencia y la lista de criterios están en
  `docs/evidencias/fase-12.md`. La puerta queda preparada; la aprobación formal,
  los responsables operativos y la capacitación corresponden al propietario
  (S-12E-3).

---

## 16. Hitos y puertas de aprobación

| Hito | Fase | Qué debe aprobar el propietario |
|---|---|---|
| H0 | 0 | Documentos, decisiones bloqueantes, stack y alcance del MVP. |
| H1 | 1 | Modelo de datos, restricciones y estrategia de códigos/fechas. |
| H2 | 2 | Roles/permisos y política de autenticación. |
| H3 | 4 | Flujo de alta, QR y etiqueta. |
| H4 | 5 | Reglas de movimientos y manejo de correcciones. |
| H5 | 6 | Política de mantenimiento/inspección y condición técnica. |
| H6 | 7 | Umbrales y reportes. |
| H7 | 10 | Aceptación funcional del MVP. |
| H8 | 11 | Aceptación de la operación sin conexión y sus conflictos. |
| H9 | 12 | Autorización de producción. |

Cada puerta requiere evidencia de pruebas y revisión de los documentos actualizados.

---

## 17. Riesgos transversales

| Riesgo | Probabilidad | Impacto | Mitigación | Responsable |
|---|---|---|---|---|
| Reglas técnicas no confirmadas | Baja | Medio | D-10/D-11/D-12/D-19 aprobadas; no inventar; configuración explícita. | Propietario/seguridad |
| Datos existentes de baja calidad | Media | Alto | D-24; dry-run; reporte de errores. | Almacén/administración |
| Permisos ambiguos | Media | Alto | D-07; matriz; pruebas 403. | Propietario |
| Concurrencia/doble envío | Media | Alto | Bloqueo, versión, idempotencia, pruebas. | Desarrollo |
| Cámara/HTTPS/hardware | Media | Medio | Fallback manual; pruebas reales. | Operaciones |
| Zona horaria/fechas | Media | Medio | UTC + `DATE`; pruebas de borde. | Desarrollo |
| Crecimiento de datos | Baja/Media | Medio | Índices, paginación, archivo. | Desarrollo/operaciones |
| Pérdida de datos | Baja | Muy alto | Backups, restauración probada. | Operaciones |
| Conflictos al sincronizar offline | Media | Medio | Rechazo completo, UI de conflicto y pruebas T-OFF. | Desarrollo/operaciones |
| Scope creep | Alta | Medio | Congelar MVP; backlog fase 2. | Propietario |
| Adopción del personal | Media | Alto | UX simple, capacitación, manual. | Operaciones |

---

## 18. Backlog de segunda fase (no MVP)

- Adjuntos, fotos y firmas (los adjuntos de servicios, inspecciones y movimientos se entregaron en las fases 3 y 4; firma electrónica y fotos capturadas desde cámara siguen pendientes).
- Exportación PDF/Excel.
- Notificaciones por correo (resumen diario entregado en la fase 5; correo inmediato, WhatsApp/SMS y suscripciones individuales siguen fuera).
- Importación masiva y conciliación (interfaz entregada en la fase 2E).
- Cabecera de lote con documento único (la selección múltiple ya está en el MVP con movimientos individuales, D-25).
- Catálogo administrable de condiciones.
- Corrección de inspecciones/servicios desde UI.
- Alertas de retornos pendientes (entregado en la fase 2C).
- Reportes de costos.
- Multi-tenant.
- SSO.
- Integraciones.

Cada elemento requiere su propio análisis de alcance, seguridad y pruebas; no se implementa “de paso”.

---

## 19. Primer paso propuesto tras la aprobación

1. Responder las decisiones bloqueantes (empezando por D-03, D-04, D-05 y D-07).
2. Aprobar este plan y el alcance del MVP.
3. Autorizar **solo la fase 0**.
4. Al cerrar la fase 0 con evidencia, autorizar la **fase 1**.
5. No se escribe código de módulos funcionales hasta cerrar las puertas H0/H1.

**Lo que no se hará en esta sesión:** implementar backend/frontend, crear migraciones, generar datos de producción o declarar pruebas aprobadas. El repositorio sigue sin código de aplicación.

---

## 20. Segunda fase - exportación PDF y Excel de reportes (2A y 2B)

### Objetivo

Permitir la descarga de los cinco reportes existentes en PDF y Excel con los
mismos filtros del listado y del CSV, sin persistir archivos ni duplicar
consultas. D-19 aprueba PDF/Excel para fase 2; la subfase 2A entrega PDF y la
2B entrega Excel.

### Decisiones aplicadas

- **Plantilla operativa aprobada (2026-12-09):** A4 horizontal, título, filtros
  aplicados, fecha de generación, cabecera de tabla repetida y numeración. Sin
  logo, firmas ni datos de sede; no se inventan campos ni reglas.
- **Límite de seguridad:** 5 000 filas por PDF. Por encima se responde
  `422 VALIDATION_ERROR` con `{ rows, limit }` y se sugiere CSV (100 000 filas).
- **Formato por defecto:** `csv`; `format=pdf` es opcional y no altera el
  contrato existente.
- **Sin persistencia:** el PDF se construye en memoria con `pdfkit` y se envía
  como `application/pdf`; no hay archivos temporales.

### Implementación 2A - PDF

- **Renderizador:** `backend/src/modules/reports/pdf.ts` genera el documento,
  calcula anchos, repite cabecera, corta filas entre páginas y numera al pie.
  Las fechas calendario (`YYYY-MM-DD`) no se desplazan; los instantes ISO se
  convierten a la zona configurada.
- **Servicio:** `ReportsService.export` despacha `csv|pdf`, reutiliza
  `buildExport()` (mismos filtros y columnas) y devuelve `contentType` y nombre
  con la extensión correcta. `describeFilters()` imprime los filtros legibles y
  resume los filtros por UUID.
- **Controlador:** `GET /reports/:type/export` envía el `Content-Type` del
  formato y mantiene `reports.export` y `X-Content-Type-Options: nosniff`.
- **DTO:** `format` se normaliza a minúsculas y se valida con `csv|pdf`; un
  valor distinto responde `422 VALIDATION_ERROR`.
- **Frontend:** cada página de reporte muestra dos acciones, «Exportar CSV» y
  «Exportar PDF», con el mismo permiso. `ReportsApi` acepta el formato y usa el
  nombre del servidor o un respaldo con la extensión correcta.
- **Dependencia:** `pdfkit` (MIT, sin binarios nativos) y `@types/pdfkit`.

### Archivos 2A

| Archivo | Cambio |
|---|---|
| `backend/src/modules/reports/pdf.ts` | Renderizador PDF y límite de filas. |
| `backend/src/modules/reports/pdf.spec.ts` | 8 pruebas unitarias: fechas, acentos, PDF vacío, multipágina y límite. |
| `backend/src/modules/reports/reports.service.ts` | Despacho por formato, filtros y error de límite. |
| `backend/src/modules/reports/reports.controller.ts` | `Content-Type` y resumen de la operación. |
| `backend/src/modules/reports/dto/reports.dto.ts` | Validación `csv|pdf`. |
| `backend/test/reports.e2e-spec.ts` | T-REP-05 actualizada y PDF verificado. |
| `frontend/src/app/features/reports/reports.api.ts` | `ReportDownload`, formato y nombre de respaldo. |
| `frontend/src/app/features/reports/reports.models.ts` | `ReportExportFormat`. |
| Páginas de reportes (HTML/TS/spec) | Acciones CSV/PDF y pruebas. |
| `frontend/src/app/core/i18n/es-PE.ts` | Claves de exportación CSV/PDF. |

### Implementación 2B - Excel

- **Renderizador:** `backend/src/modules/reports/xlsx.ts` crea el libro en
  memoria con una hoja «Reporte»: título, filtros, fecha de generación, cabecera
  fija con autofiltro, panel inmovilizado y anchos de columna calculados.
- **Tipos:** cada reporte declara el tipo de sus columnas. Las fechas calendario
  y los instantes se escriben como celdas de fecha (`yyyy-mm-dd` y
  `yyyy-mm-dd hh:mm` en la zona configurada); capacidad, secuencia y costo se
  escriben como números. Los textos que parecen fórmulas se conservan como texto.
- **Servicio:** despacha `xlsx` con `buildExport()` y `describeFilters()`,
  devuelve el `Content-Type` de Excel y comprueba el límite de 100 000 filas
  antes de generar el libro.
- **DTO:** `format` se valida con `csv|pdf|xlsx`; `docx` u otro valor responde
  `422 VALIDATION_ERROR`.
- **Frontend:** cada página de reporte muestra una tercera acción, «Exportar
  Excel», con el mismo permiso; `ReportsApi` usa el nombre del servidor o un
  respaldo con extensión `.xlsx`.
- **Dependencia:** `exceljs`, con overrides de `unzipper` y `uuid` para excluir
  las vulnerabilidades altas de sus dependencias transitivas. La escritura usa
  `jszip`; `archiver` solo interviene en el modo de streaming, que no se emplea.

### Archivos 2B

| Archivo | Cambio |
|---|---|
| `backend/src/modules/reports/xlsx.ts` | Libro XLSX, tipos de columna y límite de filas. |
| `backend/src/modules/reports/xlsx.spec.ts` | 8 pruebas: fechas, tipos, acentos, fórmulas, límite y libro vacío. |
| `backend/src/modules/reports/reports.service.ts` | Mapa de tipos por reporte y despacho `xlsx`. |
| `backend/src/modules/reports/dto/reports.dto.ts` | Validación `csv|pdf|xlsx`. |
| `backend/test/reports.e2e-spec.ts` | T-REP-05 ampliada con Excel y formato no soportado. |
| `frontend/src/app/features/reports/*` | Acción Excel, formato y nombres de respaldo. |
| `frontend/src/app/core/i18n/es-PE.ts` | Clave «Exportar Excel» y nota de límites. |

### Pruebas 2A y 2B

- Unitarias de PDF: formato de fecha calendario e instante, acentos, PDF válido
  con y sin filas, varias páginas y borde del límite.
- Unitarias de Excel: fechas de calendario e instante, tipos de celda, acentos,
  fórmulas como texto, libro sin filas y borde de 100 000 filas.
- E2E de reportes: PDF 200 con `application/pdf` y `%PDF-`; Excel 200 con el
  `Content-Type` de hoja de cálculo, archivo `PK`, hoja con cabecera, autofiltro
  y fechas tipadas para los cinco reportes; `docx` → 422; tipos desconocidos →
  404; CSV sigue funcionando.
- Frontend: API con formatos `csv|pdf|xlsx`, nombre de respaldo por extensión y
  una prueba por página para cada formato.

### Verificación

`scripts/verify.ps1` ejecuta backend y frontend completos. El contrato OpenAPI
se regenera con `npm run openapi:export` después de cambiar el DTO.

### Pendiente

- No se añaden logo, firmas ni plantilla oficial sin una decisión del propietario.

---

## 21. Segunda fase - alertas de retornos pendientes (2C)

### Objetivo

Incorporar al motor de alertas las órdenes de mantenimiento abiertas cuya fecha
prevista de retorno ya pasó o está por llegar, reutilizando `expectedReturnDate`
y los umbrales configurables. No se añade una regla reglamentaria ni se persiste
una fecha nueva.

### Decisiones aplicadas

- **Fuente:** la categoría `RETORNO_MANTENIMIENTO` se calcula desde la orden de
  mantenimiento, no desde `due_dates`. `sourceType` es `MAINTENANCE_ORDER` y
  `sourceId` es el identificador de la orden.
- **Alcance:** solo órdenes en estado `ABIERTA` o `EN_PROVEEDOR` con
  `expectedReturnDate`.
- **Sin fecha prevista:** la orden no genera fila. No se inventa un
  `SIN_FECHA_CONFIGURADA` para cada activo sin orden ni para órdenes sin fecha.
- **Estados:** se reutiliza `classifyAlert`: `VENCIDO` si la fecha prevista es
  anterior a hoy, `POR_VENCER` solo con umbral configurado y `VIGENTE` en el
  resto. Sin umbral no existe `POR_VENCER` (D-11).
- **Filtros:** `eventType`, `status`, `locationId`, `assetCode` e
  `includeRetired` se aplican con la misma condición que a los activos.
- **Sin cambios de mantenimiento:** no se altera el envío, el retorno ni la
  regla de una sola orden activa por activo.

### Implementación

- **Esquema y migración:** `DueDateEventType` incorpora
  `RETORNO_MANTENIMIENTO`; la migración `0002_retorno_mantenimiento_alert`
  amplía los enums de `due_dates` y `alert_settings`. `due_dates` conserva solo
  las cinco fechas documentadas.
- **Política:** `ALERT_EVENT_TYPES` incluye las seis categorías configurables;
  `DUE_DATE_EVENT_TYPES` mantiene las cinco respaldadas por `due_dates`.
  `effectiveAlertSettings` completa las categorías sin fila con `enabled = true`
  y `daysBefore = null`.
- **Servicio:** `AlertsService.buildRows` separa las categorías de fecha de la
  categoría de retorno. Carga las órdenes abiertas con fecha prevista en una
  consulta filtrada por activo y agrega una fila por orden. Las órdenes sin
  fecha o cerradas no producen filas.
- **Resumen y dashboard:** `GET /alerts/summary` y `/dashboard/summary`
  incorporan la categoría solo cuando existe al menos una orden abierta con
  fecha prevista; `overdueReturns` sigue siendo el contador específico de
  mantenimiento.
- **Frontend:** `ALERT_EVENT_TYPES`, `ALERT_EVENT_LABEL_KEYS` y el tipo
  `AlertEventType` separan las categorías de alerta del tipo de fecha objetivo.
  La lista, los filtros y la configuración muestran la nueva categoría; la ficha
  del extintor conserva solo las cinco fechas documentadas.

### Archivos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma` | Valor `RETORNO_MANTENIMIENTO` en `DueDateEventType`. |
| `backend/prisma/migrations/0002_retorno_mantenimiento_alert/migration.sql` | Amplía los enums de `due_dates` y `alert_settings`. |
| `backend/src/modules/alerts/alert-policy.ts` | Categorías configurables y helper de fechas documentadas. |
| `backend/src/modules/alerts/alerts.service.ts` | Carga de órdenes abiertas y filas de retorno. |
| `backend/src/modules/alerts/alert-policy.spec.ts` | Pruebas de las seis categorías y del helper. |
| `backend/test/alerts.e2e-spec.ts` | T-ALE-21 a T-ALE-24 y ajuste de configuración. |
| `backend/test/dashboard.e2e-spec.ts` | Conteo de alertas con retorno pendiente. |
| `frontend/src/app/features/extinguishers/extinguisher.models.ts` | `AlertEventType` y etiquetas de alerta. |
| `frontend/src/app/features/alerts/*` | Modelos, API, lista y configuración con la nueva categoría. |
| `frontend/src/app/features/dashboard/*` | Tipos y etiqueta de la nueva categoría. |
| `frontend/src/app/core/i18n/es-PE.ts` | «Retorno de mantenimiento pendiente». |

### Pruebas

- **Unitarias:** `alert-policy.spec.ts` verifica que existen seis categorías
  configurables, que el retorno se completa habilitado y sin umbral, y que no se
  trata como fecha documentada.
- **E2E:** una orden vencida genera `VENCIDO` con la fecha y el identificador de
  la orden; el umbral reclasifica a `POR_VENCER` y la categoría deshabilitada
  desaparece; las órdenes sin fecha o cerradas no generan filas; la
  configuración se expone con los valores predeterminados.
- **Dashboard:** el resumen incluye la categoría y el total de alertas cuando
  existe una orden con retorno previsto.

### Verificación

`./scripts/verify.ps1` ejecutado el 2026-12-09:

| Comando | Resultado |
|---|---|
| `npm run lint` (backend) | Sin errores. |
| `npm run typecheck` (backend) | Sin errores. |
| `npm test` (backend) | 20 suites, 167 pruebas aprobadas. |
| `npm run test:e2e` (backend) | 18 suites, 214 pruebas aprobadas. |
| `npm run test:integration` (backend) | 1 suite, 33 pruebas aprobadas. |
| `npm run build` (backend) | `nest build` sin errores. |
| `npm run prisma:validate` (backend) | Esquema válido. |
| `npm run lint` (frontend) | «All files pass linting». |
| `npm run typecheck` (frontend) | Sin errores. |
| `npm run test:ci` (frontend) | 76 archivos, 428 pruebas aprobadas. |
| `npm run build` (frontend) | Producción generada (405.18 kB inicial). |
| `npm run check:pwa` (frontend) | Service worker, manifiesto e iconos presentes. |

### Pendiente

- No se añade notificación por correo ni otro canal externo: las alertas siguen
  consultándose solo en la aplicación (D-20).

---

## 22. Segunda fase - corrección de inspecciones y servicios (2D)

### Objetivo

Permitir corregir una inspección o un servicio de mantenimiento desde la
interfaz sin editar ni borrar el registro original. Cada corrección es un hecho
nuevo enlazado con `corrects_id`, con motivo obligatorio conservado en la
auditoría.

### Decisiones aplicadas

- **Inmutabilidad:** el original nunca se actualiza ni se elimina; la corrección
  es una fila nueva con `corrects_id`. Una corrección no puede corregirse a su
  vez (BR-085A, BR-105A).
- **Una sola corrección:** si el original ya tiene una corrección, un nuevo
  intento responde `409 CORRECTION_ALREADY_EXISTS`. Un reintento con la misma
  `Idempotency-Key` y el mismo payload devuelve `200` con la corrección creada.
- **Motivo:** `reason` es obligatorio (5–500 caracteres) y se guarda solo en la
  auditoría (`INSPECTION_CORRECTED` / `MAINTENANCE_SERVICE_CORRECTED`); no añade
  una columna nueva.
- **Servicios:** se conservan `maintenanceOrderId`, `providerId` y
  `performedByUserId` del original. El DTO no los admite y
  `forbidNonWhitelisted` rechaza cualquier intento de cambiarlos. Se permite
  corregir aunque la orden esté cerrada; solo se exige que el activo no esté
  dado de baja.
- **Proyección de fechas:** después de corregir se recalcula la categoría
  afectada desde el último hecho **no corregido** (`corrections: { none: {} }`).
  Si cambia `serviceType`, se recalculan la categoría anterior y la nueva, de
  modo que una corrección retroactiva o un cambio de tipo no dejan fechas
  obsoletas.
- **Sin reglas nuevas:** la corrección reutiliza las validaciones de fecha,
  checklist, inspector, costo y moneda ya aprobadas.

### Implementación

- **Backend:** `CorrectInspectionDto` extiende el alta y añade `reason`;
  `InspectionsService.correct` bloquea el activo, valida el original y crea la
  fila en la misma transacción `Serializable` que la proyección y la auditoría.
  `CorrectServiceDto` y `MaintenanceService.correctService` replican el patrón
  conservando orden, proveedor y ejecutor. Los helpers
  `serviceTypesForEventType` y `replaceProjectionFromLatest` centralizan el
  recálculo.
- **Contrato:** `POST /inspections/:id/corrections` y
  `POST /maintenance-services/:id/corrections`, ambos con `Idempotency-Key`.
  Las vistas exponen `correctsId` y `correctionId` para que la interfaz muestre
  la corrección vigente.
- **Frontend:** páginas `inspections/correct` y
  `maintenance/service-correction`, rutas
  `inspecciones/:id/correccion` y
  `mantenimiento/:id/servicios/:serviceId/correccion`, acciones «Corregir» en
  ambos detalles y avisos de «ya corregido» / «es una corrección». Todo el texto
  usa claves `es-PE`.

### Archivos

| Archivo | Cambio |
|---|---|
| `backend/src/common/errors/error-codes.ts` | `MAINTENANCE_SERVICE_NOT_FOUND`, `CORRECTION_ALREADY_EXISTS`. |
| `backend/src/modules/due-dates/due-date-projection.ts` | `serviceTypesForEventType` y `replaceProjectionFromLatest`. |
| `backend/src/modules/due-dates/due-date-projection.spec.ts` | Pruebas de tipos por categoría y reemplazo/borrado. |
| `backend/src/modules/inspections/dto/inspection.dto.ts` | `CorrectInspectionDto` con `reason`. |
| `backend/src/modules/inspections/inspection-view.ts` | `correctionId`. |
| `backend/src/modules/inspections/inspections.service.ts` | `correct`, hash de corrección y recálculo de `INSPECCION`. |
| `backend/src/modules/inspections/inspections.controller.ts` | `POST /inspections/:id/corrections`. |
| `backend/src/modules/maintenance/dto/maintenance.dto.ts` | `CorrectServiceDto` sin orden, proveedor ni ejecutor. |
| `backend/src/modules/maintenance/maintenance.service.ts` | `correctService`, `refreshServiceProjection` y auditoría. |
| `backend/src/modules/maintenance/maintenance.controller.ts` | `POST /maintenance-services/:id/corrections`. |
| `backend/src/modules/maintenance/maintenance-view.ts` | `correctionId` en la vista de servicios. |
| `backend/test/inspections.e2e-spec.ts` | T-INS-07 y T-INS-10 a T-INS-13. |
| `backend/test/maintenance.e2e-spec.ts` | T-MAN-21 a T-MAN-25. |
| `docs/api/openapi.yaml` | Regenerado (63 rutas). |
| `frontend/src/app/features/inspections/correct/*` | Página de corrección de inspección. |
| `frontend/src/app/features/maintenance/service-correction/*` | Página de corrección de servicio. |
| `frontend/src/app/features/inspections/detail/*` | Acción y avisos de corrección. |
| `frontend/src/app/features/maintenance/detail/*` | Columna de acciones por servicio. |
| `frontend/src/app/app.routes.ts` | Rutas de corrección. |
| `frontend/src/app/core/i18n/es-PE.ts` | Textos y códigos nuevos. |

### Pruebas

- **Unitarias:** `due-date-projection.spec.ts` verifica los tipos que alimentan
  cada categoría y el reemplazo/borrado de la proyección.
- **E2E:** la corrección crea una fila nueva y conserva el original; el reintento
  idéntico responde `200` y la segunda corrección `409`; el motivo inválido
  responde `422`; una corrección retroactiva no pisa la fecha vigente; un
  servicio inexistente responde `404`; cambiar el tipo recalcula ambas
  categorías; se corrige un servicio de una orden cerrada.
- **Frontend:** las páginas envían el motivo, bloquean registros ya corregidos o
  correcciones y la página de servicio no envía orden, proveedor ni ejecutor.

### Verificación

`./scripts/verify.ps1` ejecutado el 2026-12-11 (salida completa en
`docs/evidencias/fase-2d.md`):

| Comando | Resultado |
|---|---|
| `npm run lint` (backend) | Sin errores. |
| `npm run typecheck` (backend) | Sin errores. |
| `npm test` (backend) | 20 suites, 172 pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json test/inspections.e2e-spec.ts test/maintenance.e2e-spec.ts test/openapi.e2e-spec.ts` | 3 suites, 43 pruebas aprobadas. |
| `npm run test:e2e` (backend) | 18 suites, 224 pruebas aprobadas. |
| `npm run test:integration` (backend) | 1 suite, 33 pruebas aprobadas. |
| `npm run build` (backend) | `nest build` sin errores. |
| `npm run prisma:validate` (backend) | Esquema válido. |
| `npm run openapi:export` (backend) | OpenAPI regenerado (63 rutas). |
| `npm run lint` (frontend) | «All files pass linting». |
| `npm run typecheck` (frontend) | Sin errores. |
| `npm run test:ci` (frontend) | 78 archivos, 436 pruebas aprobadas. |
| `npm run build` (frontend) | Producción generada (409.12 kB inicial). |
| `npm run check:pwa` (frontend) | Service worker, manifiesto e iconos presentes. |

### Pendiente

- No se añade adjunto de archivos; la evidencia sigue siendo textual
  (`documentRef`) en el MVP.
- No se corrige desde la lista; la corrección se inicia desde el detalle y
  requiere permiso de creación/gestión.

## 23. Segunda fase - interfaz de carga inicial (2E)

### Objetivo

Incorporar desde la interfaz la carga inicial de extintores (D-24), reutilizando
los endpoints de dry-run y confirmación implementados en la fase 4B. La pantalla
permite descargar la plantilla, previsualizar un archivo CSV o JSON, revisar el
reporte por fila y confirmar la carga con el comprobante del dry-run.

### Decisiones aplicadas

- **Sin reglas nuevas:** columnas, límites, conciliación de tipo/sede/ubicación,
  fechas y condición siguen validándose en el backend. La interfaz solo presenta
  el reporte y no reinterpreta filas.
- **Dry-run como requisito:** la previsualización no escribe datos; la
  confirmación exige el `dryRunToken` devuelto y vence a las 24 h.
- **Snapshot exacto:** la confirmación reutiliza el mismo `File` y los mismos
  campos enviados al dry-run. Cambiar el archivo o cualquier campo del formulario
  invalida el reporte y obliga a previsualizar de nuevo.
- **Límite local de archivo:** se rechazan archivos de más de 5 MB antes de la
  llamada; el backend conserva el mismo límite de 5 MB y 10 000 filas.
- **Reporte acotado:** la página dibuja hasta 200 filas de cada reporte
  (`IMPORT_VISIBLE_ROWS`) y avisa cuántas quedan en el reporte completo.
- **Plantilla estable:** se descarga un CSV con las columnas camelCase de
  `IMPORT_COLUMNS`; una cabecera desconocida la rechaza el servidor.
- **Permiso:** ruta y botón usan `extinguishers.create` (`ADMIN` o `ALMACEN`).
  Sin permiso no se muestra el formulario.

### Implementación

- **Modelos:** `import.models.ts` define formatos, columnas, límites, tipos del
  dry-run y la confirmación, y las claves de etiqueta.
- **API:** `ExtinguishersApi.importDryRun` y `confirmImport` envían
  `multipart/form-data`; los campos comunes se añaden siempre y `dryRunToken`
  solo al confirmar.
- **Página:** `ExtinguisherImportPage` usa formulario reactivo, valida el archivo
  antes de llamar a la API, conserva un snapshot del archivo y la petición,
  invalida la previsualización ante cambios y genera la plantilla. El resultado
  muestra importadas, ya existentes, omitidas, fallidas y advertencias, con enlace
  a la ficha de cada activo importado.
- **Navegación:** ruta `extintores/importar` con `permissionGuard`; botón
  «Importar carga inicial» en el encabezado del inventario.
- **Textos:** claves `imports.*` en `es-PE`, título de página y códigos
  `IMPORT_FILE_INVALID` e `IMPORT_DRY_RUN_INVALID`.

### Archivos

| Archivo | Cambio |
|---|---|
| `frontend/src/app/features/extinguishers/imports/import.models.ts` | Tipos, límites y claves. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.ts` | Lógica de la página. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.html` | Plantilla. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.scss` | Estilos. |
| `frontend/src/app/features/extinguishers/imports/extinguisher-import-page.spec.ts` | Pruebas de la página. |
| `frontend/src/app/features/extinguishers/extinguishers.api.ts` | Dry-run y confirmación multipart. |
| `frontend/src/app/features/extinguishers/extinguishers.api.spec.ts` | Pruebas de `FormData`. |
| `frontend/src/app/features/extinguishers/list/*` | Botón y prueba del enlace de importación. |
| `frontend/src/app/app.routes.ts` | Ruta de la carga inicial. |
| `frontend/src/app/core/i18n/es-PE.ts` | Textos y códigos de error. |
| `frontend/e2e/imports.spec.ts` | Flujo de carga inicial contra la API real y rechazo de cabecera inválida. |

### Pruebas

- **Página:** previsualiza y confirma con el mismo archivo y comprobante; exige
  archivo; rechaza más de 5 MB; invalida el reporte al cambiar datos; oculta el
  formulario sin permiso; genera la plantilla con las columnas estables.
- **API:** el dry-run envía archivo, formato, receptor, referencia y motivo sin
  `dryRunToken`; la confirmación añade el token.
- **E2E de navegador:** `frontend/e2e/imports.spec.ts` descarga la plantilla,
  comprueba que el dry-run no crea activos, invalida la previsualización al
  cambiar un campo, confirma la carga y verifica el activo creado por su serial;
  además, rechaza una cabecera desconocida sin escribir datos.
- **Backend:** sin cambios; se conservan T-IMP-01 a T-IMP-13 de la fase 4B.

### Verificación

`./scripts/verify.ps1` ejecutado el 2026-12-13 (UTC; salida completa en
`docs/evidencias/verify-2e.log.txt` y resumen en
`docs/evidencias/fase-2e.md`):

| Comando | Resultado |
|---|---|
| `npm run lint` (backend) | Sin errores. |
| `npm run typecheck` (backend) | Sin errores. |
| `npm test` (backend) | 20 suites, 172 pruebas aprobadas. |
| `npm run test:e2e` (backend) | 18 suites, 224 pruebas aprobadas. |
| `npm run test:integration` (backend) | 1 suite, 33 pruebas aprobadas. |
| `npm run build` (backend) | `nest build` sin errores. |
| `npm run prisma:validate` (backend) | Esquema válido. |
| `npm run lint` (frontend) | «All files pass linting». |
| `npm run typecheck` (frontend) | Sin errores. |
| `npm run test:ci` (frontend) | 79 archivos, 444 pruebas aprobadas. |
| `npm run build` (frontend) | Producción generada (413.50 kB inicial). |
| `npm run check:pwa` (frontend) | Service worker, manifiesto e iconos presentes. |

Ejecución dirigida previa: 3 archivos y 23 pruebas de frontend
(`extinguisher-import-page.spec.ts`, `extinguishers.api.spec.ts` y
`extinguisher-list-page.spec.ts`).

E2E de navegador: `npx playwright test e2e/imports.spec.ts` el 2026-12-13,
2 pruebas aprobadas contra la API real (salida en
`docs/evidencias/playwright-imports-2e.log.txt`).

### Pendiente

- No hay arrastrar y soltar ni previsualización local del contenido: el reporte
  autoritativo es el del servidor.
- La plantilla es CSV; no se añade una plantilla Excel.
- La carga es una operación en línea y no forma parte de la cola offline.

---

## 24. Segunda fase - endurecimiento E2E de correcciones (2F)

**Objetivo:** cubrir en un navegador real los dos flujos de corrección de la fase
2D, sin añadir reglas de negocio ni cambiar la API. La prueba comprueba el
contrato visible: la corrección crea un registro nuevo, el original se conserva,
la ficha enlaza ambos registros y una segunda corrección se bloquea.

### Implementación

- **Datos de partida:** `frontend/e2e/corrections.spec.ts` prepara los escenarios
  por API con la sesión de administrador: tipo de extintor, almacén y taller
  internos, alta de dos activos, inspección aprobada y orden de mantenimiento con
  un servicio aprobado. Así la prueba de interfaz se concentra en el flujo de
  corrección y no repite el alta completa.
- **Inspección:** abre el detalle, entra a «Corregir inspección», comprueba que
  el formulario llega precargado, exige el motivo, cambia el resultado y las
  observaciones, y confirma. Verifica el aviso de éxito, que el nuevo registro se
  identifica como corrección, que el original muestra el aviso de corrección y
  que no se ofrece una segunda corrección.
- **Servicio:** abre la orden, entra a «Corregir», exige el motivo, cambia el
  resultado y el certificado, y confirma. Verifica el aviso de éxito, la fila
  nueva marcada como «Corrección», la fila original como «Corregido» y la
  ausencia del enlace «Corregir».
- **Contrato de API:** tras cada flujo consulta `GET /inspections/:id` y
  `GET /maintenance-orders/:id` para confirmar que el original mantiene sus
  valores, que `correctionId`/`correctsId` se enlazan y que el proveedor y el
  ejecutor del servicio se conservan.
- **Accesibilidad:** cada página de corrección se analiza con axe (WCAG 2.1/2.2
  AA) antes de confirmar.

### Archivos

| Archivo | Cambio |
|---|---|
| `frontend/e2e/corrections.spec.ts` | 2 pruebas de navegador contra la API real para inspecciones y servicios. |
| `README.md`, `docs/plan-de-pruebas.md`, `docs/plan-implementacion.md` | Descripción de la suite, cobertura y fase. |
| `docs/evidencias/fase-2f.md`, `playwright-corrections-2f.log.txt`, `playwright-full-2f.log.txt`, `verify-2f-backend-*.txt` y `verify-2f-frontend-*.txt` | Evidencia, ejecución dirigida, suite completa y verificación por pasos. |

### Pruebas

- **Inspección:** precarga, motivo obligatorio, cambio de resultado y
  observaciones, aviso de éxito, enlace al original, bloqueo de una segunda
  corrección y conservación de los datos originales por API.
- **Servicio:** precarga, motivo obligatorio, cambio de resultado y certificado,
  aviso de éxito, filas original y de corrección, bloqueo de una segunda
  corrección y conservación de proveedor/ejecutor por API.
- **Estabilidad:** la prueba se ejecutó dos veces seguidas; ambas terminaron con
  2 pruebas aprobadas.

### Verificación

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run typecheck` | `frontend/` | Sin errores. |
| `npm run lint` | `frontend/` | «All files pass linting». |
| `npm run test:ci` | `frontend/` | 79 archivos, 444 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (413.50 kB inicial). |
| `npx playwright test e2e/corrections.spec.ts` | `frontend/` | 2 pruebas aprobadas (log en `docs/evidencias/playwright-corrections-2f.log.txt`). |
| `npm run e2e` | `frontend/` | Suite completa: **55/55** pruebas aprobadas en 3.1 min (log en `docs/evidencias/playwright-full-2f.log.txt`). |
| `npm run lint` / `typecheck` / `build` / `check:pwa` | `frontend/` | Sin errores; PWA presente (logs `docs/evidencias/verify-2f-frontend-*.txt`). |
| `npm run lint` / `typecheck` / `build` / `prisma:validate` | `backend/` | Sin errores; esquema válido (logs `docs/evidencias/verify-2f-backend-*.txt`). |
| `npm test` / `npm run test:integration` | `backend/` | 172 unitarias y 33 de integración aprobadas. |
| `npm run test:e2e` | `backend/` | 18 suites, 224 pruebas aprobadas en 691.0 s (log en `docs/evidencias/verify-2f-backend-e2e.txt`). |

La verificación se ejecutó por pasos porque `./scripts/verify.ps1` superó el
tiempo máximo de la herramienta durante la suite E2E del backend. Todos los pasos
se ejecutaron por separado con log persistente y terminaron en verde, incluida la
suite completa de Playwright y el backend E2E completo. El backend no cambió en
esta fase; las pruebas de las fases 2D y 2E siguen siendo la referencia para las
reglas de corrección y de importación.

### Pendiente

- La cobertura de navegador se limita a los dos flujos de corrección; el resto de
  módulos conserva su cobertura E2E existente.
- No se añaden reglas nuevas ni se modifican las páginas: la fase es únicamente
  de verificación.

## 25. Tercera fase - adjuntos de mantenimiento e inspecciones (3A y 3B)

**Objetivo:** añadir evidencia binaria opcional a los servicios de mantenimiento y
a las inspecciones, sin alterar las reglas de movimientos, correcciones ni
proyecciones. Se implementó en dos entregas: backend (3A) y frontend (3B).

### Decisiones aplicadas

- **D-13 ampliada (2026-12-12), opción B acotada:** adjuntos solo para
  `MAINTENANCE_SERVICE` e `INSPECTION`; las bajas quedan fuera. `document_ref`
  continúa siendo la referencia textual.
- **Supuestos explícitos S-3A-1..4 y S-3B-1..2** (ver `docs/evidencias/fase-3.md`):
  PDF/JPEG/PNG por firma binaria, 5 MB por archivo, 5 adjuntos activos por
  registro, disco local con `UPLOADS_DIR` y sin purga física.
- **Sin borrado físico:** anular exige motivo (5–500 caracteres), cambia el estado
  a `VOIDED`, conserva el archivo y registra auditoría `ATTACHMENT_VOIDED`; la
  carga registra `ATTACHMENT_ADDED`.
- **Permisos por módulo:** subir y anular con `maintenance.manage` o
  `inspections.create`; listar y descargar con `maintenance.read` o
  `inspections.read`. La descarga exige sesión y no hay URL pública.

### Implementación 3A - backend

- **Modelo y migración:** enums `AttachmentEntityType` y `AttachmentStatus`,
  modelo `Attachment` y relaciones en `User`; migración
  `backend/prisma/migrations/0003_attachments/migration.sql` aplicada con
  `prisma migrate deploy` (el usuario `site` no puede crear la base shadow). El
  SQL se escribió a mano porque el `diff` proponía eliminar
  `maintenance_orders.active_key`, una columna generada definida en `0001_init`.
- **Política de archivos:** `attachment-policy.ts` decide el tipo por firma
  binaria, aplica el límite de tamaño, sanea el nombre, decodifica latin1→UTF-8 y
  neutraliza `.`/`..`.
- **Almacenamiento:** `attachment-storage.service.ts` escribe en un temporal y
  renombra de forma atómica, genera claves opacas con fecha y bloquea la salida de
  la raíz.
- **Servicio y rutas:** `attachments.service.ts` y su controlador implementan
  listar, subir, anular y descargar por streaming; validan límite, duplicado por
  checksum SHA-256, entidad existente y estado del adjunto; registran auditoría y
  limpian el archivo si falla la escritura en base.
- **Errores:** `api-exception.filter.ts` traduce el `413` de Multer/Nest a
  `422 ATTACHMENT_TOO_LARGE`; el catálogo incluye los códigos `ATTACHMENT_*`.

### Implementación 3B - frontend

- **Cliente:** `core/attachments/attachment.models.ts` y `attachments.api.ts`
  encapsulan las rutas por módulo, el multipart, la anulación y la descarga.
- **Panel reutilizable:** `shared/components/attachment-panel/` muestra el
  listado, sube archivos, descarga, anula con motivo, aplica los límites locales,
  respeta el modo solo lectura y presenta errores con reintento.
- **Integración:** el detalle de inspección incluye el panel; el detalle de la
  orden enlaza «Adjuntos» por servicio hacia la página
  `/app/mantenimiento/:id/servicios/:serviceId/adjuntos`, que valida que el
  servicio pertenezca a la orden y exige `maintenance.read`.
- **i18n y utilidades:** claves de adjuntos en `es-PE.ts` y
  `filenameFromContentDisposition` en `shared/utils/download.ts` (reutilizada por
  los reportes).

### Archivos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/0003_attachments/migration.sql` | Modelo `Attachment`, enums y migración. |
| `backend/src/modules/attachments/*` | Política, almacenamiento, servicio, controlador, módulo y pruebas. |
| `backend/src/common/errors/*`, `backend/src/config/env.ts` | Códigos `ATTACHMENT_*`, `413 → 422` y `UPLOADS_DIR`. |
| `backend/test/attachments.e2e-spec.ts`, `backend/test/e2e-env.ts` | 11 pruebas E2E y directorio de adjuntos aislado. |
| `frontend/src/app/core/attachments/*` | Modelos y cliente HTTP. |
| `frontend/src/app/shared/components/attachment-panel/*` | Panel reutilizable con pruebas. |
| `frontend/src/app/features/inspections/detail/*` | Integración del panel en la inspección. |
| `frontend/src/app/features/maintenance/detail/*`, `features/maintenance/service-attachments/*` | Enlace y página de adjuntos por servicio. |
| `frontend/src/app/shared/utils/download.ts`, `features/reports/reports.api.ts` | Helper de nombre de descarga compartido. |
| `frontend/src/app/core/i18n/es-PE.ts`, `frontend/src/app/app.routes.ts` | Claves y ruta de la página. |
| `frontend/e2e/attachments.spec.ts` | Flujo de navegador de subida, descarga y anulación. |
| `docs/decisiones-pendientes.md`, `docs/03-modelo-de-datos.md`, `docs/diseno-api.md`, `docs/plan-de-pruebas.md`, `docs/respaldo-y-restauracion.md`, `README.md`, `.env.example`, `.gitignore` | Decisiones, modelo, API, pruebas, respaldo y operación. |
| `docs/evidencias/fase-3.md` y logs `verify-3-*` y `playwright-*-3.log.txt` | Evidencia y resultados de la fase. |

### Pruebas

- **Backend unitarias:** `attachment-policy.spec.ts` (firma, tamaño, saneado y
  UTF-8) y `attachment-storage.service.spec.ts` (claves, escritura atómica y
  protección de ruta).
- **Backend E2E:** `attachments.e2e-spec.ts` cubre T-ATT-01..11: carga y listado,
  descarga autenticada, permisos cruzados y aislamiento entre módulos, tipo
  inválido, archivo vacío, tamaño, duplicado, límite y liberación de cupo,
  anulación con motivo, doble anulación y 404.
- **Frontend unitarias:** `attachments.api.spec.ts`, `attachment-panel.spec.ts` y
  `maintenance-service-attachments-page.spec.ts` (T-ATT-14), además del ajuste
  del stub en `inspection-detail-page.spec.ts`. El panel envía el formulario por
  el evento `submit` del DOM para cubrir la integración con `FormsModule`.
- **Navegador:** `frontend/e2e/attachments.spec.ts` sube un PDF, descarga,
  anula con motivo, recarga y confirma el estado persistido por API; analiza la
  página con axe (WCAG 2.1/2.2 AA).

### Verificación

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm test` | `backend/` | 22 suites, 197 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json test/attachments.e2e-spec.ts` | `backend/` | 11 pruebas aprobadas. |
| `npm run test:e2e` | `backend/` | 19 suites, **235** pruebas aprobadas en 825.2 s (log en `docs/evidencias/verify-3-backend-e2e.txt`). |
| `npm run build` / `npm run openapi:export` | `backend/` | Compilación correcta; `docs/api/openapi.yaml` con 69 rutas. |
| `npm run lint` / `typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 82 archivos, 463 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (416.84 kB inicial). |
| `npm run e2e` | `frontend/` | Suite completa: **56/56** pruebas aprobadas en 3.5 min (log en `docs/evidencias/playwright-full-3.log.txt`). |

### Pendiente

- Antivirus y almacenamiento de objetos quedan fuera de la fase.
- La purga física de adjuntos requiere política aprobada y procedimiento externo
  registrado.
- El respaldo de `UPLOADS_DIR` debe ejecutarse junto con el de MySQL; está
  documentado en `docs/respaldo-y-restauracion.md`.

---

## 26. Cuarta fase - adjuntos de movimientos y bajas (4A, 4B y 4C)

**Objetivo:** extender la infraestructura de adjuntos de la fase 3 a todos los
movimientos, incluida la baja, sin modificar las reglas de movimientos,
idempotencia, proyecciones ni inmutabilidad. Se implementó en tres entregas:
backend (4A), frontend (4B) y cierre documental/E2E (4C).

### Decisiones aplicadas

- **D-13 ampliada (2026-12-13), opción B ampliada:** `AttachmentEntityType`
  incorpora `MOVEMENT` y cubre `INGRESO`, `SALIDA`, `TRASLADO`,
  `RETORNO_ALMACEN`, `ENVIO_MANTENIMIENTO`, `RETORNO_MANTENIMIENTO`, `BAJA` y
  `AJUSTE`. La baja es un movimiento, no una entidad aparte.
- **Permisos:** subir y anular con `movements.create`; listar y descargar con
  `movements.read`. `SEGURIDAD` puede adjuntar a movimientos que no creó; la acción
  queda auditada con autor y fecha.
- **Supuestos S-4-1..S-4-5:** adjunto opcional; límites 5 MB / 5 activos /
  PDF-JPEG-PNG por firma; sin ventana temporal; ajustes y reversas no copian
  adjuntos; retención indefinida y respaldo de `UPLOADS_DIR`.
- **Sin borrado físico:** anular exige motivo (5–500), cambia a `VOIDED`, conserva
  archivo y fila, y registra `ATTACHMENT_VOIDED`; la carga registra
  `ATTACHMENT_ADDED`.

### Implementación 4A - backend

- **Modelo y migración:** valor `MOVEMENT` en `AttachmentEntityType` y migración
  `backend/prisma/migrations/0004_movement_attachments/migration.sql`
  (`ALTER TABLE ... MODIFY entity_type ENUM(...)`). Se aplicó en `site`,
  `site_test` y `site_e2e` sin recrear la tabla ni perder filas.
- **Rutas:** cuatro rutas en `attachments.controller.ts`:
  `GET/POST /movements/:id/attachments`, `POST .../:attachmentId/void` y
  `GET .../:attachmentId/download`.
- **Validación:** `assertEntityExists` reconoce `MOVEMENT` y responde
  `404 MOVEMENT_NOT_FOUND`; el aislamiento por entidad impide alcanzar un adjunto
  de inspección o servicio desde la ruta del movimiento.
- **Almacenamiento:** clave `movement/AAAA/MM/<uuid>`; se reutilizan la política de
  firma, el límite, el checksum SHA-256, la escritura atómica y la descarga
  autenticada de la fase 3.
- **OpenAPI:** regenerado con 72 rutas, 88 operaciones y 29 esquemas.

### Implementación 4B - frontend

- **Contrato:** `AttachmentEntityType` incluye `'MOVEMENT'` y `attachments.api.ts`
  mapea la ruta `/movements/:id/attachments`.
- **Panel:** el detalle `/app/movimientos/:id` muestra el panel reutilizable de
  adjuntos; `canManageAttachments` se calcula con `movements.create`, de modo que
  `CONSULTA` ve la lista y descarga sin botones de subida ni anulación.
- **i18n y pruebas:** se reutilizan las claves de adjuntos existentes; se añadieron
  pruebas de componente con y sin permiso y la ruta de `MOVEMENT` en el cliente.

### Archivos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/0004_movement_attachments/migration.sql` | Valor `MOVEMENT` y migración del enum. |
| `backend/src/modules/attachments/attachments.controller.ts` | Cuatro rutas de adjuntos de movimiento. |
| `backend/src/modules/attachments/attachments.service.ts` | Validación de `MOVEMENT` y `MOVEMENT_NOT_FOUND`. |
| `backend/src/common/errors/error-codes.ts` | Código `MOVEMENT_NOT_FOUND`. |
| `backend/test/attachments.e2e-spec.ts` | T-ATT-15..19 (carga, descarga, permisos, duplicado/límite y baja). |
| `frontend/src/app/core/attachments/*` | Tipo `MOVEMENT` y ruta del cliente. |
| `frontend/src/app/features/movements/detail/*` | Panel de adjuntos y permiso; pruebas con/sin escritura. |
| `frontend/e2e/attachments.spec.ts` | Flujo de navegador de subida, descarga y anulación en un movimiento. |
| `docs/decisiones-pendientes.md`, `docs/00-vision-y-alcance.md`, `docs/01-requerimientos.md`, `docs/02-arquitectura.md`, `docs/03-modelo-de-datos.md`, `docs/04-flujos-y-pruebas.md`, `docs/analisis-funcional.md`, `docs/modelo-entidad-relacion.md`, `docs/diseno-api.md`, `docs/reglas-de-negocio.md`, `docs/seguridad.md`, `docs/levantamiento-procesos.md`, `docs/manual-usuario.md`, `docs/requerimientos.md`, `docs/operacion.md`, `docs/respaldo-y-restauracion.md`, `docs/plan-de-pruebas.md`, `README.md` | Alcance, modelo, API, reglas, seguridad, operación, pruebas y manual. |

### Pruebas

- **Backend E2E:** `attachments.e2e-spec.ts` cubre T-ATT-15..19: carga y listado,
  descarga sin sesión y con `CONSULTA`, permisos y aislamiento, duplicado y límite
  de cinco, y adjunto/anulación del acta de una baja.
- **Frontend unitarias:** `movement-detail-page.spec.ts` valida el panel con y sin
  `movements.create`; `attachments.api.spec.ts` valida la ruta `MOVEMENT`.
- **Navegador:** `frontend/e2e/attachments.spec.ts` sube un PDF a un movimiento real,
  descarga, anula con motivo, recarga y confirma el estado persistido por API; el
  panel se analiza con axe.

### Verificación

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores. |
| `npm run typecheck` | `backend/` | Sin errores. |
| `npm test` | `backend/` | 22 suites, 197 pruebas aprobadas. |
| `npm run test:integration` | `backend/` | 1 suite, 33 pruebas aprobadas. |
| `npx jest --config ./test/jest-e2e.json test/attachments.e2e-spec.ts` | `backend/` | 16/16 pruebas aprobadas. |
| `npx prisma migrate deploy` (base vacía) | `backend/` | 4 migraciones aplicadas en orden; enum con `MOVEMENT` (log en `docs/evidencias/verify-4-backend-migrate-fresh.txt`). |
| `npm run test:e2e` | `backend/` | 19 suites, 240 pruebas aprobadas (log en `docs/evidencias/verify-4-backend-e2e.txt`). |
| `npm run build` / `npm run openapi:export` | `backend/` | Compilación correcta; `docs/api/openapi.yaml` con 72 rutas, 88 operaciones y 29 esquemas. |
| `npm run lint` / `typecheck` | `frontend/` | Sin errores. |
| `npm run test:ci` | `frontend/` | 82 archivos, 465 pruebas aprobadas. |
| `npm run build` | `frontend/` | Producción generada (416.84 kB inicial). |
| `npm run e2e` | `frontend/` | Suite completa: 57/57 pruebas aprobadas (log en `docs/evidencias/playwright-full-4.log.txt`). |

### Pendiente

- Firma electrónica, fotos capturadas desde cámara, antivirus y almacenamiento de
  objetos siguen fuera de alcance.
- La interfaz de la fase 4 no ofrece filtro por «con/sin adjuntos»; se valorará si
  la operación lo pide.
- La retención y la purga física requieren una política aprobada (D-21); no se
  automatizan.

---

## 27. Quinta fase - resumen diario de alertas por correo (5A, 5B y 5C)

**Objetivo:** enviar un resumen diario de alertas por correo a los usuarios
autorizados, sin sustituir las alertas de la aplicación ni duplicar el cálculo
de umbrales. Se implementa en tres entregas: backend (5A), frontend (5B) y
cierre documental/E2E (5C).

### Decisiones aplicadas

- **D-20 ampliada (2026-12-14), opción B acotada:** resumen diario por correo,
  un máximo de un envío por destinatario y día; sin correo inmediato por
  movimiento.
- **D-33 aprobada (2026-12-14):** destinatarios = usuarios activos con permiso
  `alerts.read` y correo. Sin tabla de suscripciones ni lista externa.
- **Categorías:** `VENCIDO` y `POR_VENCER`, configurables; el umbral de
  `POR_VENCER` sigue viniendo de `alert-settings` (D-11).
- **Supuestos S-5-1..S-5-6:** deduplicación en base por destinatario/fecha,
  configuración inicial 07:00 desactivada, SMTP por entorno y transporte en
  memoria en desarrollo/pruebas, máximo 200 ítems detallados, sin canales
  adicionales y auditoría sin cuerpo del mensaje.
- **Privacidad:** el correo solo incluye código, categoría, fecha, estado/días
  restantes y enlace; nunca serie, documento, ubicación o tercero.

### Implementación 5A - backend

- **Modelo y migración:** `EmailNotificationSetting` (singleton), `EmailOutbox`
  (cola con clave única `digest_date + recipient_email`) y enums
  `EmailDigestStatus` / `EmailOutboxStatus`; migración
  `backend/prisma/migrations/0005_email_notifications/migration.sql`.
- **Configuración:** `MAIL_TRANSPORT` (`memory` | `smtp`), `MAIL_HOST`,
  `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`,
  `MAIL_MAX_ATTEMPTS` y `MAIL_SCHEDULER_ENABLED`. En producción se exige SMTP
  con host y remitente.
- **Servicio:** `NotificationsModule` con transporte de correo, plantilla
  texto/HTML, resolución de destinatarios, construcción del digest, outbox,
  reintentos acotados y auditoría.
- **Reutilización de alertas:** `AlertsService` expone las filas del digest; la
  clasificación y los umbrales se calculan una sola vez con `buildRows`.
- **Rutas:** `GET/PUT /notifications/email/settings`,
  `GET /notifications/email/outbox`, `POST /notifications/email/test` y
  `POST /notifications/email/run`, todas con `alerts.settings`.
- **Programador:** comprobación cada minuto de la hora local; ejecución
  idempotente por día y reintento de filas pendientes hasta el máximo. En
  pruebas se desactiva con `MAIL_SCHEDULER_ENABLED=false`.
- **Auditoría:** `EMAIL_SETTINGS_UPDATED`, `EMAIL_DIGEST_RUN` y
  `EMAIL_TEST_SENT`; se guardan contadores, estado y error acotado, nunca el
  cuerpo.

### Implementación 5B - frontend

- **Pantalla:** `/app/admin/notificaciones` con activar/desactivar,
  hora, categorías, último resultado, cola de salida y botones de guardar,
  enviar prueba y ejecutar ahora.
- **Permisos:** visible y accesible solo con `alerts.settings`; sin botones
  cuando falta el permiso.
- **i18n y accesibilidad:** claves en español (Perú), estados vacíos, errores
  traducidos, foco y etiquetas accesibles.

### Implementación 5C - cierre

- **E2E de navegador:** activar la configuración, guardar, enviar prueba y
  ejecutar el resumen contra el backend real con transporte en memoria.
- **Documentación:** decisiones, plan, pruebas, operación, seguridad y manual
  de usuario.
- **Evidencia:** `docs/evidencias/fase-5.md` con comandos y resultados reales.

### Archivos previstos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/0005_email_notifications/migration.sql` | Modelos, enums y migración. |
| `backend/src/config/env.ts` | Variables de correo y programador. |
| `backend/src/app.module.ts` | `ScheduleModule` y `NotificationsModule`. |
| `backend/src/modules/alerts/alerts.service.ts` | Filas del digest reutilizando `buildRows`. |
| `backend/src/modules/notifications/*` | Configuración, transporte, plantilla, outbox, programador, servicio, controlador y DTO. |
| `backend/src/common/errors/error-codes.ts` | Códigos de correo deshabilitado y fallo de transporte. |
| `backend/test/notifications.e2e-spec.ts` | Configuración, permisos, prueba, ejecución y deduplicación. |
| `backend/src/modules/notifications/*.spec.ts` | Plantilla, deduplicación, fechas y reintentos. |
| `frontend/src/app/features/admin/notifications/*` | Pantalla, servicio, i18n y pruebas. |
| `frontend/e2e/notifications.spec.ts` | Flujo de administración y envío. |
| `docs/*` | Decisiones, alcance, arquitectura, modelo, API, pruebas, operación y manual. |

### Criterios de aceptación

1. Con la configuración desactivada no se envía nada; con la configuración
   activada se genera como máximo un correo por destinatario y día.
2. Dos ejecuciones el mismo día no duplican filas ni correos.
3. Un usuario sin `alerts.read`, inactivo o sin correo no recibe el resumen.
4. El correo no contiene serie, documento, ubicación ni tercero.
5. El envío de prueba solo llega al correo del usuario autenticado.
6. Los errores de SMTP se registran y reintentan hasta el máximo sin borrar la
   fila ni exponer secretos.
7. Lint, typecheck, pruebas unitarias, integración, E2E y build se ejecutan y
   se registran en la evidencia de la fase.

### Pendiente

- Correo inmediato por movimiento, WhatsApp/SMS, suscripciones individuales y
  recuperación de contraseña por correo siguen fuera de la fase 5.
- El proveedor SMTP concreto y el dominio de envío los define operación; el
  código solo consume variables de entorno.
- La planta de correo masivo y la gestión de rebotes quedan para una fase
  posterior si el volumen lo exige.

### Resultado (2026-12-14)

- **Entregado:** 5A (backend, migración `0005` y 5 rutas), 5B (pantalla en
  `/app/admin/notificaciones`) y 5C (E2E, documentación y evidencia).
- **Desviación de ruta:** la pantalla se montó bajo el prefijo real del área de
  administración (`/app/admin/...`), no en `/app/administracion/...` como decía
  el borrador de este plan; las rutas existentes usan `admin`.
- **Verificación:** resultados en `docs/evidencias/fase-5.md`; pruebas
  T-MAIL-01..15 en `docs/plan-de-pruebas.md` §4.8b.

---

## 28. Sexta fase - captura de fotos desde cámara en adjuntos (6A y 6B)

**Objetivo:** permitir que la evidencia fotográfica de inspecciones, servicios de
mantenimiento y movimientos se capture con la cámara del dispositivo desde la
propia aplicación, sin abrir la galería ni depender de una app nativa. Se
implementa en dos entregas: componente y pruebas unitarias (6A) y E2E,
documentación y evidencia (6B).

### Decisiones aplicadas

- **D-13 ampliada (2026-12-15, ampliación técnica):** la cámara es un medio de
  captura del adjunto existente, no un tipo nuevo de evidencia. No se agregan
  endpoints, permisos, tablas, columnas ni reglas de negocio: se reutilizan
  `POST /{recurso}/:id/attachments`, los límites de 5 MB y 5 activos, la
  detección por firma binaria, el checksum y la anulación con motivo.
- **Supuestos S-6-1..S-6-6:** captura en el navegador con `getUserMedia`,
  re-codificación a JPEG en el cliente, nombre generado por la aplicación, sin
  anotaciones ni recortes, cámara disponible solo para imágenes y fallback
  permanente al selector de archivos.

### Implementación 6A - componente, servicio y pruebas unitarias

- **Servicio:** `CameraCaptureService` encapsula `getUserMedia` (cámara
  trasera preferida, sin audio), la detención de pistas y la codificación.
  Distingue `unsupported`, `denied`, `unavailable`, `tooLarge` y `error` para
  que la interfaz explique qué hacer.
- **Codificación:** la imagen se dibuja en un `canvas` con lado mayor máximo de
  1600 px y se codifica como JPEG con calidad descendente; si aún supera los
  5 MB se reduce la escala. El resultado es un `File` `image/jpeg` con nombre
  `foto-AAAAMMDD-HHmmss.jpg`. La re-codificación descarta los metadatos EXIF,
  incluida la geolocalización.
- **Interfaz:** el panel de adjuntos existente gana la acción **Tomar foto**
  cuando el navegador la admite. Muestra vista previa en vivo, estado
  anunciado, **Capturar foto**, **Cancelar cámara**, **Repetir foto** y la
  miniatura de la foto capturada antes de subirla. El selector de archivos
  sigue visible y operativo en todo momento.
- **Ciclo de vida:** el flujo de la cámara se detiene al capturar, cancelar,
  quitar la foto, subir o destruir el componente; no se solicita la cámara al
  cargar la página ni se conserva la vista previa en memoria.
- **Accesibilidad:** etiquetas explícitas, `aria-label` en el video, mensajes
  `role="status"`/`role="alert"`, botones deshabilitados mientras se procesa y
  foco devuelto al botón de inicio al cancelar.
- **Sin backend:** no hay migración ni cambios de API; el servidor sigue
  validando firma binaria, tamaño y permisos.

### Implementación 6B - E2E, documentación y cierre

- **E2E:** Chromium con dispositivo de cámara simulado (`--use-fake-device-for-
  media-stream`, `--use-fake-ui-for-media-stream` y permiso `camera`) captura
  una foto real del flujo, la sube y comprueba por API que quedó como
  `image/jpeg`. Una segunda prueba sin cámara verifica que el selector de
  archivos sigue disponible.
- **Documentación:** manual de usuario, requerimientos, matriz de pruebas,
  decisiones y evidencia de la fase.
- **Evidencia:** `docs/evidencias/fase-6.md` con comandos y resultados reales.

### Archivos previstos

| Archivo | Cambio |
|---|---|
| `frontend/src/app/core/camera/camera-capture.service.ts` | Acceso a cámara, codificación JPEG y errores tipados. |
| `frontend/src/app/core/camera/photo.ts` | Cálculo de escala, nombre y límites de la foto. |
| `frontend/src/app/core/camera/*.spec.ts` | Pruebas unitarias del servicio y de los ayudantes. |
| `frontend/src/app/shared/components/attachment-panel/*` | Acción de cámara, vista previa y estados. |
| `frontend/src/app/core/i18n/es-PE.ts` | Claves de cámara y errores. |
| `frontend/src/app/shared/components/attachment-panel/attachment-panel.spec.ts` | Flujo de captura, permisos y fallback. |
| `frontend/e2e/attachments.spec.ts` | Captura real con cámara simulada y subida. |
| `frontend/playwright.config.ts` | Argumentos de cámara simulada. |
| `docs/*` | Decisiones, plan, pruebas, requerimientos y manual. |

### Criterios de aceptación

1. La acción **Tomar foto** solo aparece si `getUserMedia` existe y el contexto
   es seguro; si no, el selector de archivos sigue siendo la vía de carga.
2. Una foto capturada se envía por el endpoint de adjuntos existente, respeta
   el máximo de 5 MB y 5 activos, y el servidor la registra como `image/jpeg`.
3. El permiso denegado, la ausencia de cámara y un error de codificación se
   explican en español y nunca se presentan como éxito.
4. La pista de cámara se detiene en todos los caminos y no queda activa al
   salir del panel ni después de subir.
5. La captura no modifica reglas, permisos, auditoría ni datos del extintor.
6. La pantalla conserva accesibilidad: etiquetas, estados anunciados, foco y
   contraste; la suite axe del flujo sigue sin infracciones.
7. Lint, typecheck, pruebas unitarias, E2E y build se ejecutan y se registran en
   la evidencia de la fase.

### Pendiente

- Firma electrónica, anotaciones sobre la foto, recorte/rotación manual y
  almacenamiento en la nube siguen fuera de esta fase.
- La calidad y el tamaño final dependen de la cámara y del navegador del
  dispositivo; la validación definitiva requiere una prueba manual en el
  equipo de campo.
- La captura directa desde la app no sustituye el escaneo QR ni la lectura del
  lector USB; son flujos independientes.

### Resultado (2026-12-15)

- **Entregado:** 6A (servicio de cámara, codificación JPEG, integración en el
  panel, i18n y pruebas unitarias) y 6B (E2E con cámara simulada, documentación
  y evidencia).
- **Sin backend:** no hubo migración, endpoint, permiso ni cambio de esquema; la
  foto se envía por `POST /{recurso}/:id/attachments` y el servidor sigue
  validando firma binaria, tamaño y máximo de adjuntos.
- **Ajuste detectado en pruebas:** la reducción por escala debía aplicarse al
  límite de 1600 px, no al fotograma original; se corrigió antes de cerrar la
  fase (la primera pasada de pruebas unitarias falló y la segunda pasó).
- **Robustez:** la captura se habilita cuando el video ya entrega fotogramas
  (`loadeddata`); esto evita fotos vacías en móviles y en el E2E con cámara
  simulada.
- **Verificación:** resultados en `docs/evidencias/fase-6.md`; pruebas
  T-CAM-01..09 en `docs/plan-de-pruebas.md` §4.8c.

---

## 29. Séptima fase - cabecera de lote con documento único (7A, 7B y 7C)

**Objetivo:** agrupar varios movimientos operativos bajo una cabecera con un
documento único, sin perder la validación, el historial y la auditoría de cada
activo. Se implementa en tres entregas: backend (7A), frontend (7B) y
E2E/documentación (7C).

### Decisiones aplicadas

- **D-34 (2026-12-15):** opción B acotada de D-25. Solo `SALIDA`, `TRASLADO` y
  `RETORNO_ALMACEN`; `documentRef` obligatorio; cabecera inmutable; sin cabecera
  si ningún activo se confirma.
- **D-25 vigente:** cada activo se confirma o rechaza por separado; un rechazo
  de negocio no revierte los movimientos ya confirmados.
- **Supuestos S-7-1..S-7-6:** 1–100 activos sin duplicados, datos comunes por
  lote, contador `LOTE-`, reintento idempotente sin reaplicar rechazos, sin
  adjuntos ni estados de cabecera y captura de lote solo en línea.

### Implementación 7A - modelo, API y pruebas

- **Migración `0006_movement_batches`:** tabla `movement_batches` con código
  único, tipo, fecha, documento, motivo, notas, responsables, autor y fecha de
  creación; columna `movements.batch_id` opcional con clave foránea e índice.
- **Contador:** `MOVEMENT_BATCH_COUNTER` con ámbito `MOVEMENT_BATCH`, prefijo
  `LOTE-` y seis dígitos; el código se genera con bloqueo de fila dentro de la
  transacción.
- **Servicio:** `MovementsService.createBatch` valida el lote completo, bloquea
  cada activo, aplica `validateOperationalMovement` con su origen y confirma los
  válidos en una transacción `Serializable`. La cabecera se crea junto con el
  primer movimiento confirmado; los demás se enlazan. Si no hay ningún válido,
  responde 422 con el error por activo y no escribe cabecera.
- **Idempotencia:** `POST /movement-batches` exige `Idempotency-Key`; un
  reintento idéntico devuelve la cabecera y los movimientos ya enlazados.
- **Vistas:** la cabecera expone código, tipo, fecha, documento, motivo, notas,
  responsables, autor, fecha de creación y número de activos; el movimiento
  expone `batch: { id, code } | null`.
- **Rutas:** `POST /movement-batches`, `GET /movement-batches` (paginado y
  filtrable por código, tipo y rango de fechas) y `GET /movement-batches/:id`
  (cabecera con sus movimientos). Permisos existentes: `movements.create` y
  `movements.read`.
- **Auditoría:** `MOVEMENT_BATCH_CREATED` una vez por lote, más
  `MOVEMENT_CREATED` por activo; los rechazos no generan escritura de auditoría.
- **Pruebas:** unitarias de contador/vista y E2E de lote completo, lote parcial,
  lote sin movimientos, duplicados, permisos y reintento idempotente.

### Implementación 7B - interfaz

- **API y modelos:** `MovementsApi.createBatch`, `listBatches` y `getBatch`;
  tipos de cabecera, resultado por activo, filtros y paginación.
- **Movimiento múltiple:** el asistente envía **una** solicitud de lote con el
  mismo tipo, fecha y destino y el origen y `rowVersion` de cada activo. El
  documento pasa a ser obligatorio. El resultado se muestra por activo y el
  código de lote queda visible con enlace al detalle.
- **Pantallas nuevas:** `/app/movimientos/lotes` con listado paginado y filtros,
  y `/app/movimientos/lotes/:id` con cabecera, documento y movimientos
  enlazados. Estados de carga, vacío, error y reintento; navegación accesible.
- **Movimientos existentes:** el detalle muestra el lote cuando existe y enlaza
  a su cabecera; el listado conserva sus filtros actuales.
- **i18n y pruebas:** claves `es-PE`, pruebas de servicio/API y de las páginas.

### Implementación 7C - E2E, documentación y cierre

- **E2E:** lote con dos activos válidos y uno rechazado, comprobación del código
  único, del documento y de los movimientos enlazados; lote sin ningún activo
  válido que no crea cabecera; reintento idempotente; permisos de solo lectura.
- **Documentación:** manual de usuario, requerimientos, arquitectura, modelo de
  datos, API, matriz de pruebas y evidencia de la fase.
- **Evidencia:** `docs/evidencias/fase-7.md` con comandos y resultados reales.

### Archivos previstos

| Archivo | Cambio |
|---|---|
| `backend/prisma/schema.prisma` | Modelo `MovementBatch`, relación `Movement.batchId` y contador. |
| `backend/prisma/migrations/0006_movement_batches/migration.sql` | Tabla, columna, índices y claves foráneas. |
| `backend/src/common/codes/code-counter.service.ts` | `MOVEMENT_BATCH_COUNTER`. |
| `backend/src/modules/movements/dto/movement-batches.dto.ts` | Validación de lote e ítems. |
| `backend/src/modules/movements/movement-batch-view.ts` | Selección y proyección de la cabecera. |
| `backend/src/modules/movements/movements.service.ts` | Creación, listado y detalle del lote. |
| `backend/src/modules/movements/movements.controller.ts` | Rutas `/movement-batches`. |
| `backend/src/modules/movements/movement-view.ts` | `batch` en la vista de movimiento. |
| `backend/src/modules/movements/*.spec.ts` y `backend/test/*.e2e-spec.ts` | Pruebas de reglas, transacción, permisos e idempotencia. |
| `frontend/src/app/features/movements/movements.models.ts` | Contratos de lote y `batch` en el movimiento. |
| `frontend/src/app/features/movements/movements.api.ts` | Llamadas de lote. |
| `frontend/src/app/features/movements/bulk/*` | Envío único, documento obligatorio y resultados. |
| `frontend/src/app/features/movements/batches/*` | Listado y detalle de lotes. |
| `frontend/src/app/app.routes.ts` | Rutas de lotes. |
| `frontend/src/app/core/i18n/es-PE.ts` | Claves de lote, resultados y errores. |
| `frontend/e2e/movement-batches.spec.ts` | Flujos de lote, rechazo y permisos. |
| `docs/*` | Decisiones, plan, pruebas, modelo, API y manual. |

### Criterios de aceptación

1. Un lote con al menos un activo válido crea **una** cabecera `LOTE-000001` y
   un movimiento por activo confirmado, todos con el mismo tipo, fecha y
   documento.
2. Un activo con origen distinto, versión desactualizada o estado no movible se
   rechaza sin revertir los movimientos válidos del mismo lote; la respuesta
   identifica el error por activo.
3. Si ningún activo se confirma, no existe cabecera, no se modifica ningún
   extintor y la respuesta contiene los errores por activo.
4. La cabecera y los movimientos se escriben en una transacción; un error
   técnico inesperado no deja cabeceras ni enlaces parciales.
5. El mismo `Idempotency-Key` con el mismo payload devuelve la misma cabecera y
   no duplica movimientos; con un payload distinto responde 409.
6. `movements.read` permite consultar lotes; sin `movements.create` no se puede
   crear; un intento no autorizado responde 403 y no escribe.
7. El detalle y el listado de movimientos muestran el código de lote cuando
   existe y los movimientos anteriores conservan `batch: null`.
8. La interfaz envía un solo lote, exige documento, muestra el resultado por
   activo y permite abrir la cabecera; no queda ninguna acción sin implementar.
9. Lint, typecheck, pruebas unitarias, integración, E2E y build se ejecutan y se
   registran en la evidencia de la fase.

### Pendiente

- Adjuntos, estados, edición y anulación a nivel de cabecera siguen fuera de
  alcance; la corrección de un movimiento se hace con un ajuste justificado.
- La captura sin conexión mantiene un borrador por activo y no crea cabecera.
- Los reportes no agregan todavía por lote; el filtro por documento o código de
  lote puede añadirse cuando el proceso administrativo lo requiera.
- Los lotes de `INGRESO`, `BAJA` y mantenimiento requieren una decisión posterior
  si el propietario los necesita.

### Cierre de la fase 7 (2026-12-15)

Las entregas 7A, 7B y 7C están implementadas y verificadas. Backend: lint,
typecheck, build y **206/206** unitarias; E2E de lote **8/8** y OpenAPI **5/5**.
Frontend: typecheck, lint, build y **520/520** unitarias; E2E de lote **3/3** y
suite completa de Playwright **62/62**. El detalle de comandos y resultados está
en `docs/evidencias/fase-7.md`.
