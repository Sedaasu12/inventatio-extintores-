-- Fase 2C: nueva categoría de alerta calculada desde órdenes de mantenimiento.
-- `due_dates` conserva solo las cinco fechas documentadas; el valor añadido
-- mantiene alineado el enum de Prisma y permite configurar su umbral.

ALTER TABLE `due_dates`
    MODIFY COLUMN `event_type` ENUM(
        'EQUIPO',
        'INSPECCION',
        'MANTENIMIENTO',
        'RECARGA',
        'PRUEBA_HIDROSTATICA',
        'RETORNO_MANTENIMIENTO'
    ) NOT NULL;

ALTER TABLE `alert_settings`
    MODIFY COLUMN `event_type` ENUM(
        'EQUIPO',
        'INSPECCION',
        'MANTENIMIENTO',
        'RECARGA',
        'PRUEBA_HIDROSTATICA',
        'RETORNO_MANTENIMIENTO'
    ) NOT NULL;
