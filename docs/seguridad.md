# Seguridad de SITE

**Fecha:** 2026-12-06.
**Alcance:** subfase 12B — controles de seguridad del backend, configuración de
producción, pruebas T-SEC-01..17 y revisión de dependencias.

## 1. Controles implementados

### Autenticación y sesión

- El access token JWT vive solo en memoria del frontend; no se guarda en
  `localStorage` ni en `sessionStorage` (T-SEC-10).
- El refresh token es opaco, se almacena en la base solo como hash SHA-256 y se
  envía en una cookie `HttpOnly`, `Secure` en producción y `SameSite=Strict` con
  `Path=/api/v1/auth`.
- Cada refresh rota el token; reutilizar uno ya rotado revoca la familia completa
  de sesiones.
- `POST /auth/refresh` y `POST /auth/logout` validan la cabecera `Origin` contra
  `CORS_ORIGINS` cuando el navegador la envía.
- El login falla con un mensaje genérico, sin revelar si el correo existe, y
  aplica un límite de intentos por IP y por correo.
- Cambiar la contraseña revoca las demás sesiones y deja auditoría.

### Autorización y validación

- Los guards globales exigen autenticación y permisos efectivos en el servidor;
  las rutas no confían en el frontend.
- `ValidationPipe` usa `whitelist` y `forbidNonWhitelisted`: cualquier campo no
  declarado en el DTO (`createdBy`, `currentLocationId`, `logisticsStatus`, etc.)
  produce 422 y no se aplica (T-SEC-03).
- Las consultas usan Prisma con parámetros; no se concatenan valores de búsqueda
  ni filtros en SQL (T-SEC-04).
- El filtro global de errores devuelve un contrato genérico con `requestId`; no
  expone stack traces, SQL, nombres de tablas ni errores internos (T-SEC-09).
- Las bajas y correcciones son estados/movimientos auditables; no se borran
  físicamente.

### Cabeceras, HTTPS y CORS

`backend/src/app-setup.ts` centraliza la configuración usada por `main.ts` y por
las pruebas E2E:

- Helmet en todas las respuestas: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Cross-Origin-Resource-Policy: same-origin` y ocultación de `X-Powered-By`.
- En producción, CSP restrictiva (`default-src 'none'`, sin orígenes externos) y
  HSTS de 180 días con `includeSubDomains`.
- Redirección 308 de HTTP a HTTPS cuando `HTTPS_REDIRECT=true` (por defecto en
  producción). El destino es `PUBLIC_ORIGIN` si está configurado; si no, el
  `Host` validado por el proxy.
- CORS exacto contra `CORS_ORIGINS`, con credenciales para la cookie de refresh y
  cabeceras permitidas explícitas. Un origen no listado no recibe
  `Access-Control-Allow-Origin`. La configuración rechaza comodines, esquemas
  distintos de HTTP/HTTPS y entradas con ruta.
- `trust proxy` configurable con `TRUST_PROXY_HOPS` para que `req.secure`
  reconozca el TLS terminado en el proxy. En producción vale 1 por defecto.

La CSP permite `'unsafe-inline'` para scripts y estilos con el fin de servir
Swagger UI y la etiqueta HTML imprimible. No permite scripts de terceros,
objetos, frames ni conexiones externas. Es una excepción acotada y documentada.

### Secretos y configuración

- No hay secretos en el repositorio; `.env` está ignorado y se inyecta por el
  entorno del servidor.
- En producción `JWT_ACCESS_SECRET` es obligatorio y debe tener al menos 32
  caracteres; `DATABASE_URL` es obligatoria.
- En producción `COOKIE_SECURE=false` se rechaza al arrancar.
- Las contraseñas se guardan con bcrypt (coste 12) y nunca aparecen en logs ni en
  la auditoría.

### Datos locales y QR

- La copia offline y los borradores se cifran con AES-GCM en IndexedDB con una
  clave no extraíble (fase 11); el service worker no cachea respuestas de la API.
- El QR contiene solo el `asset_code`; escanearlo no concede acceso. Resolver un
  código exige autenticación, permiso y respeta el límite de consultas.

### Adjuntos (fases 3 y 4)

- El tipo real se decide por **firma binaria**; el `Content-Type` y la extensión
  del cliente no autorizan una subida. Se rechazan archivos vacíos y mayores de
  5 MB.
- El nombre se sanea (sin rutas ni control) y la clave de almacenamiento la genera
  el servidor; el almacenamiento rechaza cualquier ruta que salga de
  `UPLOADS_DIR`.
- La respuesta de la API nunca expone la ruta física ni el contenido en JSON; la
  descarga exige sesión, permiso del módulo y responde con `no-store`.
- Aplica a servicios de mantenimiento, inspecciones y movimientos (incluida la
  baja). Escribir exige el permiso del módulo y leer exige el permiso de lectura;
  `SEGURIDAD` puede adjuntar a movimientos que no creó y la acción queda auditada.
- No hay URL pública ni acceso por QR. Los adjuntos no se borran físicamente:
  anular cambia el estado y deja auditoría.

### Captura de fotos desde cámara (fase 6)

- La cámara solo se activa por acción explícita del usuario y solo en contexto
  seguro; no se solicita al cargar la página ni se conserva entre pantallas.
- La foto se reduce y se recodifica como JPEG en el navegador, lo que descarta
  EXIF y geolocalización. No se guardan originales ni copias locales, y el
  archivo no se persiste hasta que el usuario pulsa **Subir adjunto**.
- La captura no concede permisos: la carga sigue exigiendo el permiso del módulo
  y el servidor revalida firma binaria, tamaño y máximo de adjuntos activos.
- Si el permiso de cámara se deniega, se informa al usuario y el selector de
  archivos sigue disponible; el error de cámara no se confunde con un fallo de
  red ni con un error de la API.
- El video se detiene al capturar, cancelar, quitar la foto, subir o destruir el
  panel, y no se conservan pistas activas en segundo plano.

### Notificaciones por correo (fase 5)

- Todas las rutas `/notifications/email/*` exigen `alerts.settings`; escanear un
  QR o consultar alertas no concede acceso a la administración del correo.
- Los destinatarios se resuelven en el servidor: usuarios activos con
  `alerts.read` y correo válido. No hay listas externas ni suscripciones (D-33).
- El correo solo incluye código de activo, categoría, fecha objetivo, estado/días
  y enlace; nunca serie, documento, ubicación, tercero ni datos personales.
- El correo de prueba se envía únicamente al usuario autenticado.
- Las credenciales SMTP viven en variables de entorno y nunca se guardan en la
  base ni en la auditoría. Los errores de entrega se acotan a 500 caracteres y no
  incluyen secretos.
- La auditoría registra `EMAIL_SETTINGS_UPDATED`, `EMAIL_DIGEST_RUN` y
  `EMAIL_TEST_SENT` con contadores, estado y error acotado; no guarda el cuerpo
  del mensaje.

## 2. Configuración de producción

Variables relevantes (ver `.env.example`):

| Variable | Producción | Efecto |
|---|---|---|
| `NODE_ENV` | `production` | Activa validaciones estrictas, CSP y valores seguros por defecto. |
| `DATABASE_URL` | Obligatoria | Conexión MySQL por red privada o túnel cifrado. |
| `JWT_ACCESS_SECRET` | Obligatorio, ≥32 caracteres | Firma del access token. |
| `COOKIE_SECURE` | `true` obligatorio | Cookie de refresh solo por HTTPS. |
| `CORS_ORIGINS` | Origen real del frontend | CORS exacto; se recomienda mismo origen con proxy. |
| `TRUST_PROXY_HOPS` | `1` si hay un proxy TLS | Confianza en `X-Forwarded-Proto`. |
| `HTTPS_REDIRECT` | `true` | Redirección 308 a HTTPS y HSTS. |
| `PUBLIC_ORIGIN` | `https://dominio.example` | Origen canónico de la redirección; obligatorio si `HTTPS_REDIRECT=true`. |
| `RATE_LIMIT_LOGIN` | Según operación | Intentos de login por ventana. |
| `RATE_LIMIT_QR_*` | Según operación | Límite de resolución de QR por usuario/IP. |
| `MAIL_TRANSPORT` | `smtp` | En producción solo se admite SMTP; `memory` se rechaza. |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE` | Servidor SMTP | Host obligatorio, puerto 587 por defecto y TLS implícito opcional. |
| `MAIL_USER`, `MAIL_PASSWORD` | Credenciales SMTP | Se informan juntos o ninguno; nunca se versionan. |
| `MAIL_FROM` | Remitente verificado | Obligatorio en producción. |
| `MAIL_MAX_ATTEMPTS` | `3` | Reintentos acotados por correo. |
| `MAIL_SCHEDULER_ENABLED` | `true` | `false` en instancias que no deban ejecutar el resumen. |

Recomendaciones de despliegue (D-23):

- Terminar TLS en el proxy/load balancer y reenviar `X-Forwarded-Proto: https`.
- Mantener `TRUST_PROXY_HOPS` igual al número real de proxies; un valor mayor
  permite falsificar la IP o el protocolo.
- Servir frontend y API bajo el mismo origen siempre que sea posible; si no,
  listar solo el origen real en `CORS_ORIGINS`.
- No publicar MySQL a Internet. `docker-compose.yml` lo enlaza a `127.0.0.1`; en
  producción debe ir por red privada o túnel cifrado y con credenciales propias.
- Restringir el acceso a Swagger (`/api/docs`) en producción si no se necesita.
- Configurar el proxy para validar `Host` si no se define `PUBLIC_ORIGIN`.

La plantilla `.env.production.example` reúne las variables obligatorias sin
secretos. El procedimiento completo de despliegue, verificación, monitoreo,
actualización e incidentes está en `docs/operacion.md`; el respaldo y la
restauración, en `docs/respaldo-y-restauracion.md`.

## 3. Cobertura T-SEC

| ID | Estado | Evidencia |
|---|---|---|
| T-SEC-01 | Cubierto | `backend/test/rbac.e2e-spec.ts`: 401 con contrato de error y `requestId`. |
| T-SEC-02 | Cubierto | `rbac.e2e-spec.ts` y `permissions.spec.ts`: 403 sin efectos. |
| T-SEC-03 | Cubierto | `extinguishers.e2e-spec.ts` (`T-SEC-03`) y `catalogs.e2e-spec.ts`: 422 y nada aplicado. |
| T-SEC-04 | Cubierto | `extinguishers.e2e-spec.ts` (`T-SEC-04`): la inyección se trata como texto, sin error interno. |
| T-SEC-05 | Cubierto | `extinguisher-detail-page.spec.ts` (`T-SEC-05`): Angular escapa el HTML y no ejecuta scripts. |
| T-SEC-06 | Cubierto | `auth.e2e-spec.ts` (`T-AUT-08`): 429 con `Retry-After`; sin bloqueo permanente. |
| T-SEC-07 | Cubierto | `auth.e2e-spec.ts` (`T-AUT-04/05`): rotación y revocación de familia. |
| T-SEC-08 | Cubierto | `security.e2e-spec.ts` (`T-SEC-08`): origen no listado sin cabecera CORS. |
| T-SEC-09 | Cubierto | `movements.e2e-spec.ts` y `extinguishers-rollback.e2e-spec.ts`: `INTERNAL_ERROR` genérico sin stack ni SQL. |
| T-SEC-10 | Cubierto | `frontend/.../auth.service.spec.ts`: el token no se escribe en almacenamiento web. |
| T-SEC-11 | Cubierto | `rbac.e2e-spec.ts` y `auth.e2e-spec.ts`: la auditoría no contiene contraseñas ni hashes. |
| T-SEC-12 | Cubierto | `auth.e2e-spec.ts` (`T-AUT-02/03`): mensaje genérico para credenciales o usuario inactivo. |
| T-SEC-13 | Cubierto | `auth.e2e-spec.ts` (`T-SEC-13`): `SameSite=Strict` y origen no confiable rechazado. |
| T-SEC-14 | Cubierto | `extinguishers.e2e-spec.ts` (`T-QR-05`) y `qr-rate-limiter.spec.ts`: 429 y sin datos sin sesión. |
| T-SEC-15 | Cubierto con excepción | `npm audit --omit=dev`: 0 críticos; ver sección 4. |
| T-SEC-16 | Cubierto | `app-setup.spec.ts`: redirección 308, HSTS y CSP en producción; sin HSTS en desarrollo. |
| T-SEC-17 | Cubierto por configuración | `docker-compose.yml` enlaza MySQL a `127.0.0.1`; D-23 exige red privada o túnel. |

## 4. Revisión de dependencias

Comandos ejecutados el 2026-12-06:

```bash
cd backend && npm audit --omit=dev
cd frontend && npm audit --omit=dev
```

| Proyecto | Críticas | Altas | Moderadas | Resultado |
|---|---:|---:|---:|---|
| Backend (producción) | 0 | 4 | 0 | Excepción documentada. |
| Frontend (producción) | 0 | 0 | 0 | Sin hallazgos. |

Las 4 alertas altas del backend provienen de `@prisma/config` (CLI de Prisma
6.19.3) y sus dependencias `deepmerge-ts` y `effect`:

- `deepmerge-ts <8.0.0`: agotamiento de pila al fusionar grafos recursivos.
- `effect <=3.22.0`: ReDoS en `Schema.TemplateLiteral`.
- `prisma 6.13.0-dev.1 .. 7.10.0`: agregación de las anteriores.

**Excepción aceptada:** `@prisma/config` se ejecuta en tareas de CLI
(`prisma generate`, `migrate`, `db seed`) sobre el esquema del repositorio, no en
el camino de una petición HTTP. No recibe entrada de usuarios finales. La
corrección disponible exige saltar a Prisma 7, un cambio mayor fuera del alcance
de la fase 12; queda planificado para una actualización posterior y se revisará
antes de producción. El runtime de la API usa `@prisma/client` y el motor
generado, no el cargador de configuración vulnerable.

En dependencias de desarrollo quedan 23 alertas en backend (19 moderadas y las 4
altas de Prisma) y 17 en frontend (16 moderadas y 1 alta de `tar`); no se
despliegan. `npm audit fix` eliminó la alerta crítica de `cross-spawn` y
actualizó parches compatibles. No se ejecutó `npm audit fix --force` porque
degradaría Angular CLI o subiría Prisma de versión mayor.

## 5. Limitaciones y pendientes

- T-SEC-17 se valida por configuración y revisión de despliegue; no se puede
  demostrar desde la máquina de desarrollo que Internet no alcanza MySQL.
- El límite de login es en memoria y asume una sola instancia; con varias
  instancias debe moverse a un almacén compartido.
- Swagger UI sigue disponible; si producción no lo requiere, debe bloquearse en
  el proxy.
- La CSP permite estilos/scripts inline por Swagger y la etiqueta imprimible. Si
  se retira Swagger de producción, puede endurecerse.
