-- Fase 4A: adjuntos de movimientos, incluida la baja.
--
-- La baja es un movimiento (`movement_type = 'BAJA'`), no una entidad aparte.
-- Se amplía el enum sin recrear la tabla ni tocar las filas existentes; los
-- adjuntos de servicios e inspecciones de la fase 3 quedan intactos.

ALTER TABLE `attachments`
    MODIFY COLUMN `entity_type` ENUM(
        'MAINTENANCE_SERVICE',
        'INSPECTION',
        'MOVEMENT'
    ) NOT NULL;
