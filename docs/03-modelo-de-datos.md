# Modelo de datos inicial

Este es un modelo lógico de partida. Debe revisarse antes de generar la migración definitiva. Las tablas/campos exactos pueden cambiar después de validar reglas y roles.

## Entidades principales

| Entidad | Campos principales | Propósito |
|---|---|---|
| `users` | id, name, email, password_hash, active, created_at | Usuarios del sistema; autenticación local con proveedor desacoplado (D-06). |
| `roles` | id, code, name | Roles funcionales. |
| `user_roles` | user_id, role_id | Relación usuario-rol. |
| `locations` | id, code, name, type, parent_id, active | Sedes, almacenes, taller y áreas; jerarquía de dos niveles (D-02). |
| `extinguisher_types` | id, name, agent, capacity_unit, useful_life_years, description | Tipos/clases configurables; vida útil opcional por tipo (D-12). |
| `extinguishers` | id, asset_code, serial_number, type_id, brand, model, capacity, manufacture_date, acquired_at, commissioned_at, manufacturer_expiry_date, logistics_status, technical_condition, current_location_id, active | Ficha individual del equipo. |
| `external_parties` | id, name, party_type, contact, active | Proveedores/talleres/contrapartes externas. |
| `movements` | id, extinguisher_id, batch_id, movement_type, origin_location_id, destination_location_id, external_party_id, moved_at, requested_by, authorized_by, delivered_by, received_by, reason, document_ref, notes, created_by, created_at | Historial inmutable de movimientos; responsables como snapshot de nombre y sin flujo de aprobación (D-08b). `batch_id` es opcional y solo enlaza movimientos operativos confirmados (D-34). |
| `movement_batches` | id, batch_code, movement_type, moved_at, document_ref, reason, notes, requested_by, authorized_by, delivered_by, received_by, created_by, created_at | Cabecera inmutable de lote con documento único; sin estados ni edición; el número de activos se cuenta desde los movimientos enlazados (D-34). |
| `inspections` | id, extinguisher_id, inspected_at, inspector_id, result, checklist_data, next_due_date, notes, created_by | Inspecciones y su evidencia. |
| `attachments` | id, entity_type, entity_id, file_name, mime_type, size_bytes, checksum_sha256, storage_key, status, uploaded_by_id, uploaded_at, voided_by_id, voided_at, void_reason | Adjuntos PDF/JPG/PNG de servicios de mantenimiento, inspecciones y movimientos, incluida la baja (fases 3 y 4); sin borrado físico. |
| `maintenance_records` | id, extinguisher_id, service_type, performed_at, provider_id, certificate_no, result, next_due_date, cost, notes, created_by | Mantenimiento, recarga, reparación y prueba. |
| `alert_settings` | id, event_type, days_before, enabled, scope | Parámetros de alertas configurables. |
| `email_notification_settings` | id, enabled, send_hour, send_minute, include_expired, include_due_soon, last_run_date, last_run_at, last_run_status, last_error, updated_by_id | Configuración singleton del resumen diario por correo; desactivada por defecto a las 07:00 (D-20 / S-5-2). |
| `email_outbox` | id, digest_date, recipient_user_id, recipient_email, recipient_name, subject, item_count, items, status, attempts, last_error, sent_at | Cola persistente y deduplicada del resumen diario; único por día y destinatario; sin cuerpo completo del correo en auditoría (D-20 / D-33). |
| `alerts` | id, extinguisher_id, event_type, target_date, alert_status, generated_at, resolved_at | Reservada para fase 2; no se usa en el MVP: las alertas se calculan desde `due_dates` (D-11). |
| `audit_logs` | id, user_id, entity, entity_id, action, before_data, after_data, created_at | Auditoría de acciones sensibles. |
| `devices` | id, code, label, assigned_user_id, last_sync_at, active | Dispositivos que pueden operar sin conexión; ventana de 7 días y control de sincronización (D-14). |

## Relaciones
- Un tipo de extintor tiene muchos extintores.
- Una ubicación puede tener ubicaciones hijas y muchos extintores asignados.
- Un extintor tiene muchos movimientos, inspecciones, servicios y alertas.
- Un movimiento pertenece a un extintor y referencia origen/destino cuando sea interno; si el destino es externo, referencia `external_party`.
- Un proveedor puede ejecutar muchos servicios.
- Un usuario puede registrar muchos movimientos, inspecciones y servicios.
- Un usuario activo con `alerts.read` puede ser destinatario de muchos correos del resumen diario; la configuración del resumen es una fila singleton y la cola conserva el correo y el nombre como instantánea aunque el usuario cambie después (D-33).
- Un adjunto referencia un servicio de mantenimiento, una inspección o un
  movimiento (incluida la baja) mediante `entity_type` + `entity_id` (relación
  polimórfica validada en el servicio); el archivo vive en `UPLOADS_DIR` y la base
  solo conserva la clave, el checksum y la trazabilidad.

## Restricciones recomendadas
- `asset_code` único e inmutable.
- `serial_number` nullable; aplicar unicidad solo después de confirmar la política sobre duplicados.
- Índices para `asset_code`, `serial_number`, `current_location_id`, estado logístico, condición técnica y fechas objetivo.
- Claves foráneas y restricciones de integridad.
- No usar borrado en cascada para historial de movimientos o servicios.
- Si un extintor se da de baja, conservar su ficha y su historial.
- Los adjuntos de las fases 3 y 4 se guardan en `attachments` con `storage_key`
  único, checksum SHA-256 indexado, estado `ACTIVE`/`VOIDED` e índices por
  `(entity_type, entity_id, uploaded_at)`. No se borran físicamente: anular
  cambia el estado, conserva el archivo y registra auditoría (D-13).
- El resumen diario por correo (fase 5) usa una configuración singleton y una
  cola `email_outbox` deduplicada por `(digest_date, recipient_email)` con índices
  por estado/fecha; no hay tabla de suscripciones ni lista externa. La auditoría
  guarda contadores y error acotado, nunca el cuerpo del mensaje (D-20 / D-33).
- No modelar tablas de archivo histórico ni jobs de purga: la retención es indefinida en el MVP (D-21).
- No modelar una tabla de borradores offline en el servidor: los borradores viven cifrados en el dispositivo y solo se persisten al confirmarse, con `client_uuid`, `capture_mode`, `device_id` y `synced_at` (D-14).
- Cabecera de lote (fase 7): `movement_batches` guarda solo la evidencia
  documental común (`batch_code` único, tipo, fecha, `document_ref`, motivo y
  responsables) y los movimientos confirmados se enlazan con `movements.batch_id`
  opcional. No hay tabla de ítems ni estados de lote; el número de activos se
  deriva de los movimientos enlazados. Los movimientos anteriores y los flujos
  fuera de alcance quedan con `batch_id = NULL` (D-34).
- Mantener `cost` y `currency` opcionales en el servicio y no modelar tablas de gasto, centros de costo ni conciliación contable: el MVP no genera reportes financieros (D-29).

## Nota de diseño importante
La ubicación actual puede guardarse en `extinguishers.current_location_id` para consultas rápidas, pero esa columna es una proyección del último movimiento confirmado. Solo el servicio de movimientos puede modificarla y debe hacerlo dentro de la misma transacción que inserta el movimiento. Para destinos externos, usa un campo/relación explícito que permita identificar la contraparte y estado externo; no simules que el activo está en un almacén interno.

## Lote implementado (fase 7)
La agrupación documental se modela con `movement_batches` (cabecera) y la
relación opcional `movements.batch_id`; no se duplica el detalle en una tabla de
ítems. Cada movimiento conserva su unidad de control, secuencia y auditoría, y
la cabecera solo agrega el documento común (D-34).
