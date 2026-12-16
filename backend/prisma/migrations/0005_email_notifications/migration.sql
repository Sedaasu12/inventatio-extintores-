-- Fase 5A: resumen diario de alertas por correo.
--
-- `email_notification_settings` es un singleton (`singleton_key = 'default'`):
-- no hay preferencias por usuario (D-33). `email_outbox` guarda un registro por
-- destinatario y fecha; la clave Ãºnica impide duplicados aunque el programador
-- o una ejecuciÃ³n manual se repitan (S-5-1).

CREATE TABLE `email_notification_settings` (
    `id` CHAR(36) NOT NULL,
    `singleton_key` VARCHAR(20) NOT NULL DEFAULT 'default',
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `send_hour` TINYINT UNSIGNED NOT NULL DEFAULT 7,
    `send_minute` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `include_expired` BOOLEAN NOT NULL DEFAULT true,
    `include_due_soon` BOOLEAN NOT NULL DEFAULT true,
    `last_run_date` DATE NULL,
    `last_run_at` DATETIME(3) NULL,
    `last_run_status` ENUM('SENT', 'PARTIAL', 'FAILED', 'NO_ALERTS', 'NO_RECIPIENTS') NULL,
    `last_error` VARCHAR(500) NULL,
    `updated_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `email_notification_settings_singleton_key_key` (`singleton_key`),
    INDEX `email_notification_settings_updated_by_id_fkey` (`updated_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `email_outbox` (
    `id` CHAR(36) NOT NULL,
    `digest_date` DATE NOT NULL,
    `recipient_user_id` CHAR(36) NULL,
    `recipient_email` VARCHAR(255) NOT NULL,
    `recipient_name` VARCHAR(150) NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `item_count` INT UNSIGNED NOT NULL,
    `items` JSON NOT NULL,
    `status` ENUM('PENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
    `last_error` VARCHAR(500) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `email_outbox_digest_recipient_key` (`digest_date`, `recipient_email`),
    INDEX `email_outbox_status_digest_date_idx` (`status`, `digest_date`),
    INDEX `email_outbox_digest_date_idx` (`digest_date`),
    INDEX `email_outbox_recipient_user_id_fkey` (`recipient_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `email_notification_settings`
    ADD CONSTRAINT `email_notification_settings_updated_by_id_fkey`
    FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `email_outbox`
    ADD CONSTRAINT `email_outbox_recipient_user_id_fkey`
    FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
