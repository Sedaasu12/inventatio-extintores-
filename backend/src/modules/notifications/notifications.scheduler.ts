import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';
import { EmailDigestService } from './email-digest.service';

/**
 * Comprobación periódica del resumen diario. Cada minuto se evalúa la hora
 * local (`America/Lima`); la ejecución real es idempotente por día. En pruebas
 * y entornos sin correo se desactiva con `MAIL_SCHEDULER_ENABLED=false`.
 */
@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);
  private running = false;

  constructor(
    private readonly digest: EmailDigestService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  @Cron('0 * * * * *', { name: 'email-digest' })
  async tick(): Promise<void> {
    if (!this.env.mailSchedulerEnabled || this.running) {
      return;
    }
    this.running = true;
    try {
      const result = await this.digest.runScheduled();
      if (result !== null) {
        this.logger.log(
          `Resumen ${result.digestDate}: ${result.status} (` +
            `${result.sent} enviados, ${result.failed} fallidos, ` +
            `${result.pending} pendientes)`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Fallo al ejecutar el resumen diario de alertas',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
