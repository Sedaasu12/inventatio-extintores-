# Evidencia de la fase 12

**Fecha de ejecución:** 2026-12-05 (hora local `America/Lima`).
**Alcance de esta entrega:** subfase 12A, E2E de aceptación E2E-01, E2E-02 y
E2E-03. Las subfases 12B (seguridad), 12C (rendimiento), 12D (migración y
respaldo) y 12E (configuración de producción y manual) quedan pendientes.

## Entorno

| Herramienta | Versión |
|---|---|
| Node.js | v22.17.1 |
| npm | 10.9.2 |
| MySQL (contenedor `site-mysql`) | 8.4.13, puerto 3307 |
| Navegador E2E | Chromium (Playwright) |
| Base E2E | `site_e2e` desechable, migrada y sembrada |

## Comandos ejecutados y resultado

### Frontend

| Comando | Directorio | Resultado |
|---|---|---|
| `npm run typecheck` | `frontend/` | Sin errores (`app`, `spec` y `e2e`) |
| `npm run lint` | `frontend/` | «All files pass linting» |
| `npm run e2e` | `frontend/` | 8 archivos, 51 pruebas aprobadas (3.0 min) |

La suite completa se ejecutó con:

```powershell
$env:E2E_SEED_ADMIN_PASSWORD='E2eAdmin#2026seed'
$env:E2E_ADMIN_PASSWORD='E2eAdmin#2026final'
npm run e2e
```

### Desglose por archivo

| Archivo | Pruebas | Resultado |
|---|---|---|
| `acceptance.spec.ts` (E2E-01) | 11 | Aprobadas |
| `resilience.spec.ts` (E2E-02) | 7 | Aprobadas |
| `permissions.spec.ts` (E2E-03) | 5 | Aprobadas |
| Suites previas (`admin`, `alerts`, `auth`, `extinguishers`, `reports`) | 28 | Aprobadas |

Total: **51/51 pruebas E2E aprobadas**.

## Cobertura de aceptación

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

## Decisiones y suposiciones aplicadas

- Los usuarios de rol se crean por API con contraseña temporal, se cambia la
  contraseña y se comprueba el login final; no se reutilizan sesiones.
- Cada prueba usa un contexto limpio de Playwright y el ciclo E2E-01 comparte
  estado por modo serial.
- El umbral de «Próxima inspección» se configura a 30 días y la inspección usa una
  fecha a 10 días; no se asume ningún periodo reglamentario.
- Los datos son ficticios y se ejecutan solo contra la base desechable `site_e2e`.

## Limitaciones registradas

- La expiración real de la cookie de refresh no se puede provocar desde fuera del
  navegador porque es `HttpOnly` y el access token vive en memoria. E2E-02.6
  simula la cadena 401 + refresh 401 con intercepción de red; la rotación y
  reutilización reales se cubren en `backend/test/auth.e2e-spec.ts`
  (T-AUT-04/05/07).
- La cámara denegada se simula reemplazando `getUserMedia`; no se dispone de una
  cámara física en el entorno de CI.
- E2E-01 usa las ubicaciones y el tipo sembrados; el alta de catálogos y
  ubicaciones se cubre en `admin.spec.ts`. No se duplica ese flujo para mantener
  el ciclo de aceptación enfocado en el activo y los roles.

## Pendiente para completar la fase 12

- 12B: T-SEC-01..17, revisión de CORS/HTTPS, cabeceras, dependencias y
  documentación de seguridad.
- 12C: T-PER-01..06 con volumen sintético (10 000 activos y 100 000
  movimientos, D-22).
- 12D: T-MIG-01..10, migración desde cero y desde versión anterior,
  `scripts/backup.sh` y `scripts/restore.sh` con simulacro cronometrado
  (RPO 24 h / RTO 4 h, D-23).
- 12E: configuración de producción, runbook, manual de usuario y evidencia final
  de la puerta H9.
