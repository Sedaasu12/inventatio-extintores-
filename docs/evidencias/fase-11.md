# Evidencia de la fase 11

**Fecha de ejecución:** 2026-12-05 (hora local `America/Lima`).
**Alcance:** operación sin conexión (PWA), alcance de lectura cifrado, captura
explícita de borradores, cola de conflictos y limpieza local al cerrar sesión.
Subfases 11A, 11B, 11C, 11D y 11E.

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| MySQL (contenedor `site-mysql`) | 8.4.13, puerto 3307 |
| Commit de código verificado | `6e6747c` (11A–11D) + cambios de 11E |

## Comandos ejecutados y resultado

### Backend

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `backend/` | Sin errores |
| `npm run typecheck` | `backend/` | Sin errores |
| `npm run test -- --runInBand` | `backend/` | 17 suites, 141 pruebas aprobadas |
| `npx jest --config ./test/jest-e2e.json --runInBand` | `backend/` | 16 suites, 201 pruebas aprobadas (546.638 s) |
| `npm run build` | `backend/` | Compilación correcta (`dist/`) |
| `npm run prisma:validate` | `backend/` | «The schema at prisma\schema.prisma is valid» |

La suite e2e se ejecutó con `DATABASE_URL=mysql://root:root@localhost:3307/site_test`.
Las dos trazas `ERROR` de la salida son fallos inyectados por
`movements.e2e-spec.ts` y `extinguishers-rollback.e2e-spec.ts` para comprobar
transacciones; las 201 pruebas terminaron aprobadas.

### Frontend

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run lint` | `frontend/` | «All files pass linting» |
| `npm run typecheck` | `frontend/` | Sin errores (`app`, `spec` y `e2e`) |
| `npm run test:ci` | `frontend/` | 76 archivos, 413 pruebas aprobadas (Vitest 4.1.12) |
| `npm run build` | `frontend/` | Compilación correcta; inicial 404.99 kB (104.85 kB transferidos) |
| `npm run check:pwa` | `frontend/` | «PWA: service worker, manifiesto e iconos presentes.» |

El build de producción generó `ngsw-worker.js`, `ngsw.json`,
`manifest.webmanifest` y los iconos 192/512/maskable. La comprobación
`check:pwa` se agregó a CI y a `scripts/verify.ps1` / `scripts/verify.sh`.

## Cobertura de casos

### Sincronización y dispositivos (11A/11B)

| Caso | Dónde se cubre | Resultado |
|---|---|---|
| T-SYNC-01..10 | `backend/test/devices-sync.e2e-spec.ts` | Aprobados |
| T-OFF-03, 04, 05, 05b, 06, 07, 08, 09, 12, 13 | `backend/test/sync-drafts.e2e-spec.ts` | Aprobados |
| T-OFF-01b, 10b | `sync-page.spec.ts` | Aprobados |
| T-OFF-02, 02b | `sync-page.spec.ts` y specs de los cuatro formularios (frontend) | Aprobados |
| T-OFF-04b, 04c, 05c | `draft-queue.service.spec.ts` | Aprobados |
| T-OFF-07c, 10d | `offline-draft.service.spec.ts` | Aprobados |
| T-OFF-10c, 11b | `offline-crypto.service.spec.ts` y `offline-store.service.spec.ts` | Aprobados |
| Carga offline del alcance | `offline-scope.mapper.spec.ts` y specs de formularios | Aprobados |
| T-OFF-11c | `app-shell.spec.ts` | Aprobado |

### PWA y almacenamiento (11C/11D)

| Caso | Dónde se cubre | Resultado |
|---|---|---|
| Descarga, estado y búsqueda del alcance | `sync-page.spec.ts` | Aprobado |
| Cifrado AES-GCM y clave no extraíble | `offline-crypto.service.spec.ts` | Aprobado |
| Alcance y borradores por usuario | `offline-store.service.spec.ts` | Aprobado |
| Guardado explícito en los cuatro formularios | specs de movimiento, inspección, envío y retorno | Aprobado |
| Advertencia y limpieza al cerrar sesión | `app-shell.spec.ts` | Aprobado |
| Artefactos PWA del build | `npm run check:pwa` | Aprobado |

## Decisiones y suposiciones aplicadas

- D-14: PWA con lectura en caché y borradores confirmados al sincronizar; ventana
  de siete días.
- S-11-1: alcance según ubicaciones legibles con `locations.read`; sin modelo
  `user_locations` en el MVP.
- S-11-2: los borradores de envío/retorno de mantenimiento reutilizan los
  endpoints y reglas de mantenimiento.
- S-11-3: un administrador con `devices.manage` registra y asigna dispositivos; no
  hay autorregistro.
- S-11-4: la ventana se ancla en `lastSyncAt` y, si no existe, en `createdAt`.
- S-11-5: clave AES-GCM no extraíble por usuario; cierre de sesión con advertencia
  y borrado.
- S-11-6: `clientUuid` repetido con el mismo payload es `DUPLICATE`; con payload
  distinto, `RULE_VIOLATION`.

## Limitaciones verificadas

- No se implementó un E2E de navegador con service worker real: Playwright corre
  contra `ng serve`, que no registra el service worker. La PWA se valida con el
  build de producción y `check:pwa`, y la lectura/borradores con pruebas unitarias
  sobre IndexedDB (`fake-indexeddb`) y jsdom.
- Las operaciones sensibles (`BAJA`, `AJUSTE`, cambio de condición y
  administración) no se capturan sin conexión por diseño.
- Tras sincronizar, la copia local no se descarga automáticamente; si estaba
  vencida, requiere una descarga manual con conexión.
