import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { EmailDigestService } from './email-digest.service';
import { EmailSettingsService } from './email-settings.service';
import { EmailTransportService } from './email-transport.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsScheduler } from './notifications.scheduler';

@Module({
  imports: [AlertsModule],
  controllers: [NotificationsController],
  providers: [
    EmailSettingsService,
    EmailTransportService,
    EmailDigestService,
    NotificationsScheduler,
  ],
  exports: [EmailSettingsService, EmailDigestService, EmailTransportService],
})
export class NotificationsModule {}
