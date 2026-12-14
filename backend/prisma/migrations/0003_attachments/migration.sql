-- Fase 3A: adjuntos de servicios de mantenimiento e inspecciones.
-- El archivo se guarda fuera de la base (UPLOADS_DIR); aquí solo se conserva
-- la referencia, el checksum y la trazabilidad de carga y anulación.
-- No hay borrado físico: anular cambia `status` y conserva el archivo.

CREATE TABLE `attachments` (
    `id` CHAR(36) NOT NULL,
    `entity_type` ENUM('MAINTENANCE_SERVICE', 'INSPECTION') NOT NULL,
    `entity_id` CHAR(36) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `checksum_sha256` CHAR(64) NOT NULL,
    `storage_key` VARCHAR(255) NOT NULL,
    `status` ENUM('ACTIVE', 'VOIDED') NOT NULL DEFAULT 'ACTIVE',
    `uploaded_by_id` CHAR(36) NOT NULL,
    `uploaded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `voided_by_id` CHAR(36) NULL,
    `voided_at` DATETIME(3) NULL,
    `void_reason` VARCHAR(500) NULL,

    UNIQUE INDEX `attachments_storage_key_key`(`storage_key`),
    INDEX `attachments_entity_type_entity_id_uploaded_at_idx`(`entity_type`, `entity_id`, `uploaded_at`),
    INDEX `attachments_checksum_sha256_idx`(`checksum_sha256`),
    INDEX `attachments_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `attachments` ADD CONSTRAINT `attachments_uploaded_by_id_fkey` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `attachments` ADD CONSTRAINT `attachments_voided_by_id_fkey` FOREIGN KEY (`voided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
