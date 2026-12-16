# Requerimientos iniciales

## 1. Requerimientos funcionales

| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-01 | Iniciar sesión y cerrar sesión de forma segura. | Must |
| RF-02 | Administrar usuarios, roles y permisos. | Must |
| RF-03 | Registrar, editar y consultar la ficha individual de cada extintor. | Must |
| RF-04 | Generar código interno único y etiqueta QR para cada extintor. | Must |
| RF-05 | Administrar sedes, almacenes, áreas y ubicaciones. | Must |
| RF-06 | Registrar ingreso al almacén. | Must |
| RF-07 | Registrar salida de almacén indicando destino, motivo, responsable y receptor. | Must |
| RF-08 | Registrar traslado entre ubicaciones. | Must |
| RF-09 | Registrar envío a proveedor/taller de mantenimiento y su retorno. | Must |
| RF-10 | Consultar la ubicación y condición actual de un extintor. | Must |
| RF-11 | Consultar historial cronológico de movimientos por equipo. | Must |
| RF-12 | Registrar inspecciones y sus resultados. | Must |
| RF-13 | Registrar mantenimiento, recarga, reparación y prueba hidrostática cuando corresponda. | Must |
| RF-14 | Registrar documentos/certificados y próxima fecha indicada. | Should |
| RF-15 | Generar alertas por fechas próximas y vencidas, por categoría independiente. | Must |
| RF-16 | Mostrar dashboard con cantidades por ubicación, estado y alertas. | Should |
| RF-17 | Buscar y filtrar por código, serie, tipo, ubicación, condición y fechas. | Must |
| RF-18 | Emitir reportes de inventario, movimientos, inspecciones y servicios. | Should |
| RF-19 | Exportar reportes a CSV en el MVP; Excel/PDF en segunda fase (D-19). | Could |
| RF-20 | Registrar auditoría de cambios relevantes. | Must |
| RF-21 | Permitir lectura QR desde cámara del navegador. | Must |
| RF-22 | Permitir ingreso manual y lector USB 2D en modo teclado. | Should |
| RF-23 | Registrar baja con motivo, fecha y autorización. | Must |
| RF-24 | Adjuntar fotos, actas o constancias a servicios de mantenimiento, inspecciones y movimientos (incluida la baja). | Could | Desde la fase 3: PDF/JPG/PNG hasta 5 MB, máximo 5 activos por registro, anulación auditada (D-13). Desde la fase 4 aplica también a todos los movimientos, incluida la baja; el adjunto es opcional y `document_ref` sigue siendo la referencia textual. Desde la fase 6 el panel permite capturar la foto con la cámara del navegador, con re-codificación JPEG y sin metadatos EXIF. |
| RF-25 | Operar sin conexión: consultar en caché y preparar borradores de movimientos rutinarios e inspecciones que se confirman al sincronizar. | Must | Borradores no confirmados; operaciones sensibles solo en línea; ventana de 7 días (D-14). |
| RF-26 | Registrar costo y moneda del servicio de mantenimiento de forma opcional. | Should | `cost` ≥ 0 y `currency` ISO 4217 cuando se informan; sin reporte financiero en el MVP (D-29). |
| RF-27 | Presentar toda la interfaz en español (Perú) con formatos locales y textos en claves de traducción. | Must | Fechas `dd/mm/aaaa`, decimal `.` y moneda `S/`; sin selector de idioma; añadir otro idioma no exige reescribir pantallas (D-30). |
| RF-28 | Enviar un resumen diario de alertas por correo a los usuarios autorizados y administrar su configuración. | Should | Destinatarios: usuarios activos con `alerts.read` y correo; máximo un envío por destinatario y día; categorías `VENCIDO`/`POR_VENCER`; SMTP por entorno; cola persistente y auditoría sin cuerpo (D-20 / D-33). |
| RF-29 | Agrupar movimientos operativos con un documento único (lote). | Should | Cabecera `LOTE-000001` inmutable para `SALIDA`, `TRASLADO` y `RETORNO_ALMACEN`; `documentRef` obligatorio de 1–100 caracteres; cada activo conserva su movimiento, origen validado, secuencia y auditoría; sin cabecera si ningún activo se confirma (D-34). |

## 2. Requerimientos no funcionales
- RNF-01 Seguridad: autenticación, autorización por rol y validación en backend.
- RNF-02 Integridad: movimientos y actualización de ubicación en una única transacción.
- RNF-03 Trazabilidad: historial no editable silenciosamente; toda corrección debe quedar auditada.
- RNF-04 Usabilidad: interfaz responsive para PC, tablet y celular.
- RNF-05 Rendimiento: búsqueda paginada y filtros en servidor; índices adecuados para 10 000 activos y 100 000 movimientos (D-22).
- RNF-06 Disponibilidad: manejo claro de errores de red y del lector/cámara.
- RNF-07 Mantenibilidad: módulos separados, migraciones versionadas y documentación de instalación.
- RNF-08 Respaldo: procedimiento probado de copia y restauración de la base de datos.
- RNF-09 Privacidad: QR sin datos personales ni atributos sensibles; acceso protegido.
- RNF-10 Calidad: pruebas unitarias, integración y E2E para flujos críticos.
- RNF-11 Retención: historial y auditoría con conservación indefinida en el MVP; sin purga, archivo ni anonimización (D-21).
- RNF-12 Despliegue y respaldo: app y API en nube con HTTPS; MySQL on-premise por red privada o túnel cifrado; respaldo diario cifrado con RPO 24 h / RTO 4 h (D-23).
- RNF-13 Operación sin conexión: PWA con caché de lectura y borradores cifrados; sincronización idempotente, conflictos explícitos y ventana máxima de 7 días (D-14).
- RNF-14 Localización: español (Perú) con claves de traducción preparadas; fechas `dd/mm/aaaa`, separador decimal `.` y moneda `S/` (D-30).

## 3. Reglas de negocio
- RN-01 Un extintor es un activo individual; su código no se reutiliza.
- RN-02 Todo cambio físico de ubicación debe generar un movimiento.
- RN-03 El origen indicado debe coincidir con la ubicación/estado vigente.
- RN-04 Confirmar movimiento y actualizar ubicación/estado se realiza de forma atómica.
- RN-05 No se eliminan movimientos confirmados; las correcciones se documentan.
- RN-06 Un extintor dado de baja no participa en movimientos ordinarios.
- RN-07 Las fechas de vencimiento, inspección, mantenimiento, recarga y prueba se almacenan separadamente.
- RN-08 Las alertas usan umbrales configurables; no se inventan periodos técnicos ni se calculan intervalos de próxima fecha (D-11).
- RN-09 Cada movimiento registra usuario creador y sello de tiempo del servidor.
- RN-10 La lectura de QR no reemplaza autenticación ni autorización.

## 4. Criterios de aceptación principales
- CA-01 Al registrar un extintor se genera un código único y una etiqueta QR que permite recuperar su ficha autenticada.
- CA-02 Al registrar una salida, el equipo deja de aparecer en el almacén de origen y aparece en destino, sin perder el historial.
- CA-03 Al consultar un equipo se observa la ubicación actual y todos los movimientos ordenados por fecha.
- CA-04 Si se intenta mover desde un origen que no coincide con la ubicación vigente, el backend rechaza la operación y no cambia datos.
- CA-05 Si falla la inserción del movimiento, tampoco cambia la ubicación actual.
- CA-06 El envío a mantenimiento queda identificado como ubicación/contraparte externa y puede controlarse el retorno.
- CA-07 Las alertas distinguen la categoría técnica y muestran la fecha de la que provienen.
- CA-08 Un usuario sin permiso no puede ejecutar movimientos aunque invoque directamente la API.
- CA-09 El historial confirmado no puede borrarse desde la interfaz.
- CA-10 El sistema permite registrar/consultar manualmente si no se dispone de cámara o lector.
- CA-11 El resumen diario se envía como máximo una vez al día por destinatario autorizado; el correo de prueba llega solo al usuario autenticado y las alertas de la aplicación siguen disponibles aunque el resumen esté desactivado (D-20 / D-33).

## 5. Priorización del MVP
**MVP obligatorio:** autenticación/roles, ubicaciones, ficha individual, QR, movimientos, historial, inspecciones/servicios básicos, alertas en pantalla, dashboard simple, operación sin conexión con borradores (D-14) y localización español (Perú) con claves de traducción (D-30).

**Siguiente iteración:** exportaciones avanzadas y auditoría ampliada. Los adjuntos de servicios e inspecciones ya están implementados en la fase 3, los de movimientos, incluida la baja, en la fase 4 (D-13), y el resumen diario de alertas por correo en la fase 5 (D-20 / D-33).

**Fase opcional:** integración con otros sistemas y app móvil nativa.
