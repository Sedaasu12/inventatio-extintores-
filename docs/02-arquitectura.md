# Arquitectura y decisiones técnicas

## 1. Arquitectura recomendada
Aplicación web de tres capas:

- Angular: interfaz responsive y PWA opcional.
- NestJS: API REST, autenticación, reglas de negocio, validaciones, alertas y reportes.
- MySQL 8: persistencia relacional.
- Prisma ORM: modelos, consultas y migraciones.

El frontend nunca se conecta directamente a MySQL. Toda operación pasa por la API.

## 2. Módulos del backend
- `auth`: inicio de sesión, sesiones/tokens y protección de rutas.
- `users`: usuarios, roles y permisos.
- `locations`: sedes, almacenes y áreas.
- `extinguishers`: catálogo y fichas individuales.
- `movements`: ingresos, salidas, traslados, mantenimientos externos, retornos y bajas.
- `inspections`: inspecciones periódicas y resultados.
- `maintenance`: mantenimiento, recarga, reparación y pruebas.
- `alerts`: reglas y alertas por fecha.
- `notifications`: resumen diario de alertas por correo, configuración, cola de salida y programador (fase 5).
- `reports`: consultas agregadas y exportaciones.
- `audit`: registro de cambios críticos.

## 3. Módulos del frontend
- Login.
- Dashboard.
- Inventario de extintores y ficha de detalle.
- Formulario de registro/edición.
- Escáner QR.
- Registro de movimiento.
- Ubicaciones.
- Inspecciones y servicios técnicos.
- Adjuntos y captura de fotos desde la cámara del navegador.
- Alertas.
- Reportes.
- Administración de usuarios, catálogos y notificaciones por correo.
- Localización: un solo idioma activo (español Perú) con textos en claves de traducción (D-30).

## 4. Decisión QR / código de barras
Recomendación inicial: QR, porque permite lectura con cámara de celular y lectores 2D. Cada etiqueta debe mostrar también el código textual (p. ej., `EXT-000125`) para que se pueda escribir manualmente.

El QR debe contener un código estable o una URL estable, no una copia de la ficha. Los datos mutables se consultan en el backend. No incluir información de ubicación, fechas o datos personales en la etiqueta.

La cámara puede implementarse mediante una librería compatible con el navegador (por ejemplo, ZXing para browser), encapsulada en un servicio Angular. Un lector USB que emula teclado puede integrarse con un campo de entrada. Para leer QR se necesita cámara o lector 2D; un lector 1D solo no será suficiente.

## 5. Modelo de estados
Mantener conceptos separados:
- Estado logístico: `EN_ALMACEN`, `ASIGNADO`, `EN_MANTENIMIENTO`, `DADO_DE_BAJA`. No existe `EN_TRANSITO` (D-09).
- Condición técnica: `OPERATIVO`, `OBSERVADO`, `NO_OPERATIVO`, `PENDIENTE_INSPECCION` (enum fijo; D-26).
- Ubicación: ubicación interna actual o contraparte externa.

No confundir “ubicación” con “condición técnica”. Un extintor podría estar en un área y estar observado, por ejemplo.

## 6. Seguridad
- Autenticación segura y contraseñas con hash.
- Autorización por roles en servidor.
- Validación de payloads/DTOs.
- CORS restringido a dominios permitidos en producción.
- Protección de secretos mediante variables de entorno.
- HTTPS en despliegue.
- Registro de acciones sensibles.
- Rate limiting en autenticación y resolución de códigos.
- Backups diarios cifrados y procedimiento de restauración probado (D-23).

## 7. Alertas
Las alertas se calculan al consultar, desde las fechas objetivo (`due_dates`) y los umbrales configurados (`alert_settings`); no se persisten filas duplicadas ni se requiere un job que las genere (D-11). El umbral de aviso es configurable por tipo de evento; 30 días es solo un ejemplo de configuración, no una norma universal. Sin umbral configurado no se genera `POR_VENCER` (D-11).

Las alertas se muestran en la aplicación (dashboard, ficha y reportes) y siguen siendo el canal principal (D-20). Desde la fase 5 se añade un resumen diario por correo que complementa —no sustituye— esas alertas: se envía como máximo una vez al día por destinatario, reutiliza la misma clasificación y umbrales, y está desactivado hasta que un administrador lo active. No hay correo inmediato por movimiento; WhatsApp, SMS y las suscripciones individuales quedan fuera (D-20 / D-33).

Cada alerta muestra: extintor, ubicación, categoría de fecha, fecha objetivo, días restantes/atraso y responsable sugerido.

## 8. Decisiones de implementación
- API REST con versionado inicial `/api/v1`.
- Fechas en base de datos en tipo adecuado; define y documenta zona horaria. Mostrar en hora local de la organización.
- Paginación y filtros del lado del servidor.
- Transacciones al registrar movimientos.
- Migraciones de Prisma versionadas y ejecutadas en orden.
- Docker Compose puede ser opcional para desarrollo; el proyecto también debe documentar una instalación local de MySQL para no depender del uso de contenedores.
- Adjuntos (fases 3 y 4): los archivos se guardan en disco local configurable con `UPLOADS_DIR`, con escritura temporal y renombrado atómico; MySQL conserva metadatos, checksum y trazabilidad. Cubren servicios de mantenimiento, inspecciones y movimientos, incluida la baja. La descarga es autenticada por streaming y no hay URL pública ni borrado físico (D-13).
- Captura de fotos (fase 6): un servicio Angular encapsula `getUserMedia` y un `canvas` reduce la imagen a JPEG (lado mayor 1600 px) antes de reutilizar el endpoint de adjuntos. No hay cambios de API ni de esquema; el navegador exige contexto seguro y el servidor sigue validando firma, tamaño y permisos (D-13).
- Lotes de movimiento (fase 7): la cabecera `movement_batches` agrupa la evidencia documental de una operación con varios activos, mientras cada `movement` conserva su validación de origen, secuencia, idempotencia y auditoría. La cabecera y los movimientos válidos se confirman en una transacción `Serializable`; un rechazo de negocio no revierte los activos ya confirmados y, si ninguno es válido, no se crea cabecera. Solo cubre `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`; no tiene estados, adjuntos ni edición propios (D-34).
- Correo (fase 5): `@nestjs/schedule` comprueba cada minuto la hora local `America/Lima`; la ejecución es idempotente por día y la cola `email_outbox` tiene clave única por día y destinatario. En desarrollo y pruebas el transporte es en memoria; en producción se exige SMTP por variables de entorno. La configuración es un singleton desactivado por defecto (D-20 / S-5-3).

## 9. Despliegue y respaldo (D-23)

- **Aplicación y API en nube**, servidas por HTTPS con dominio propio; el navegador exige contexto seguro para la cámara.
- **MySQL en un servidor de la organización** (on-premise), administrado por la organización y sin exposición directa a Internet.
- La API se conecta a MySQL por red privada o túnel cifrado; las credenciales se inyectan por variables de entorno y no se versionan.
- **Respaldo:** copia completa diaria, cifrada, con retención definida por el responsable de operación; prueba de restauración antes de producción y al menos trimestral.
- **RPO 24 h / RTO 4 h:** se acepta perder hasta un día de movimientos; la recuperación objetivo es de cuatro horas.
- Monitoreo de API, conexión a MySQL y resultado del respaldo; alertas al responsable de operación.

## 10. Operación sin conexión (D-14)

- **PWA con Angular Service Worker:** cachea el shell y los datos del alcance asignado (sedes/áreas, fichas resumidas y catálogos) para lectura sin red.
- **Borradores, no confirmaciones:** sin conexión se preparan movimientos rutinarios e inspecciones; la interfaz los marca como pendientes y nunca muestra éxito antes de la confirmación del servidor.
- **Almacenamiento local cifrado:** IndexedDB con cifrado de aplicación (Web Crypto); el alcance se limita al usuario y a sus sedes/áreas.
- **Sincronización por lotes:** `POST /sync/drafts` con `clientUuid` idempotente; cada ítem se confirma o rechaza por separado.
- **Conflictos explícitos:** si el origen ya no coincide o el permiso fue revocado, el borrador se rechaza completo y se muestra para corrección; no hay aplicación parcial ni “last write wins”.
- **Operaciones sensibles solo en línea:** `BAJA`, `AJUSTE`, cambio de condición y administración quedan bloqueados sin conexión.
- **Ventana de 7 días:** pasado ese plazo sin sincronizar, se bloquean nuevas escrituras hasta reconectar; la lectura sigue disponible.
- **Trazabilidad:** se guardan `deviceId`, la hora del hecho declarada por el dispositivo y `syncedAt`; la auditoría conserva ambos tiempos y advierte diferencias de reloj.

## 11. Localización (D-30)

- **Un solo idioma activo:** español (Perú); no hay selector de idioma en el MVP.
- **Claves de traducción:** todos los textos visibles se resuelven por clave; no se escriben cadenas en los componentes.
- **Formatos locales:** fecha `dd/mm/aaaa`, separador decimal `.` y moneda `S/`; la API transporta ISO 8601 y decimales sin formato.
- **Zona horaria:** `America/Lima` (D-15); las fechas calendario se guardan como `DATE` y los eventos como `DATETIME(3)` en UTC.
- **Errores:** el `code` de la API es estable y no se traduce; el `message` se muestra en español.
