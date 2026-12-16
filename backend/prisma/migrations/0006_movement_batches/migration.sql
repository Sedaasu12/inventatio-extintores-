-- Fase 7A: cabecera de lote con documento único (D-34).
--
-- La cabecera agrupa movimientos operativos (`SALIDA`, `TRASLADO` y
-- `RETORNO_ALMACEN`) sin sustituir el movimiento individual de cada activo.
-- `movements.batch_id` es opcional: los movimientos anteriores y los flujos
-- fuera de alcance conservan NULL. No se permite borrar una cabecera que tenga
-- movimientos enlazados.

CREATE TABLE `movement_batches` (
    `id` CHAR(36) NOT NULL,
    `batch_code` VARCHAR(20) NOT NULL,
    `movement_type` ENUM('INGRESO', 'SALIDA', 'TRASLADO', 'RETORNO_ALMACEN', 'ENVIO_MANTENIMIENTO', 'RETORNO_MANTENIMIENTO', 'BAJA', 'AJUSTE') NOT NULL,
    `moved_at` DATETIME(3) NOT NULL,
    `document_ref` VARCHAR(100) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `notes` TEXT NULL,
    `requested_by` VARCHAR(150) NULL,
    `authorized_by` VARCHAR(150) NULL,
    `delivered_by` VARCHAR(150) NULL,
    `received_by` VARCHAR(150) NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `movement_batches_batch_code_key` (`batch_code`),
    INDEX `movement_batches_movement_type_moved_at_idx` (`movement_type`, `moved_at`),
    INDEX `movement_batches_created_by_created_at_idx` (`created_by`, `created_at`),
    INDEX `movement_batches_created_at_idx` (`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `movements`
    ADD COLUMN `batch_id` CHAR(36) NULL;

CREATE INDEX `movements_batch_id_idx` ON `movements`(`batch_id`);

ALTER TABLE `movements`
    ADD CONSTRAINT `movements_batch_id_fkey`
    FOREIGN KEY (`batch_id`) REFERENCES `movement_batches`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `movement_batches`
    ADD CONSTRAINT `movement_batches_created_by_fkey`
    FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
