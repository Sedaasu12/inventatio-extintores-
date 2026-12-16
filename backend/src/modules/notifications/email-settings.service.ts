import { Injectable } from '@nestjs/common';
import { EmailDigestStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import { UpdateEmailSettingsDto } from './dto/notifications.dto';

export const EMAIL_SETTINGS_SINGLETON = 'default';
export const EMAIL_DIGEST_DEFAULT_HOUR = 7;
export const EMAIL_DIGEST_DEFAULT_MINUTE = 0;

const SETTING_SELECT = {
  id: true,
  enabled: true,
  sendHour: true,
  sendMinute: true,
  includeExpired: true,
  includeDueSoon: true,
  lastRunDate: true,
  lastRunAt: true,
  lastRunStatus: true,
  lastError: true,
  updatedAt: true,
  updatedById: true,
  updatedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.EmailNotificationSettingSelect;

type SettingRow = Prisma.EmailNotificationSettingGetPayload<{
  select: typeof SETTING_SELECT;
}>;

export interface EmailSettings {
  id: string | null;
  enabled: boolean;
  sendHour: number;
  sendMinute: number;
  includeExpired: boolean;
  includeDueSoon: boolean;
  lastRunDate: string | null;
  lastRunAt: string | null;
  lastRunStatus: EmailDigestStatus | null;
  lastError: string | null;
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

export function effectiveEmailSettings(row: SettingRow | null): EmailSettings {
  return {
    id: row?.id ?? null,
    enabled: row?.enabled ?? false,
    sendHour: row?.sendHour ?? EMAIL_DIGEST_DEFAULT_HOUR,
    sendMinute: row?.sendMinute ?? EMAIL_DIGEST_DEFAULT_MINUTE,
    includeExpired: row?.includeExpired ?? true,
    includeDueSoon: row?.includeDueSoon ?? true,
    lastRunDate: row?.lastRunDate?.toISOString().slice(0, 10) ?? null,
    lastRunAt: row?.lastRunAt?.toISOString() ?? null,
    lastRunStatus: row?.lastRunStatus ?? null,
    lastError: row?.lastError ?? null,
    updatedAt: row?.updatedAt?.toISOString() ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}

@Injectable()
export class EmailSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<EmailSettings> {
    const row = await this.prisma.emailNotificationSetting.findUnique({
      where: { singletonKey: EMAIL_SETTINGS_SINGLETON },
      select: SETTING_SELECT,
    });
    return effectiveEmailSettings(row);
  }

  async update(
    dto: UpdateEmailSettingsDto,
    actor: AuthenticatedUser,
    context: RequestContext,
  ): Promise<EmailSettings> {
    const existing = await this.prisma.emailNotificationSetting.findUnique({
      where: { singletonKey: EMAIL_SETTINGS_SINGLETON },
      select: SETTING_SELECT,
    });
    const current = effectiveEmailSettings(existing);

    const data = {
      enabled: dto.enabled ?? current.enabled,
      sendHour: dto.sendHour ?? current.sendHour,
      sendMinute: dto.sendMinute ?? current.sendMinute,
      includeExpired: dto.includeExpired ?? current.includeExpired,
      includeDueSoon: dto.includeDueSoon ?? current.includeDueSoon,
      updatedById: actor.id,
    };

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.emailNotificationSetting.upsert({
        where: { singletonKey: EMAIL_SETTINGS_SINGLETON },
        create: {
          id: randomUUID(),
          singletonKey: EMAIL_SETTINGS_SINGLETON,
          ...data,
        },
        update: data,
        select: SETTING_SELECT,
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorLabel: actor.fullName,
          action: 'EMAIL_SETTINGS_UPDATED',
          entityType: 'EMAIL_NOTIFICATION_SETTING',
          entityId: row.id,
          beforeData: {
            enabled: current.enabled,
            sendHour: current.sendHour,
            sendMinute: current.sendMinute,
            includeExpired: current.includeExpired,
            includeDueSoon: current.includeDueSoon,
          },
          afterData: {
            enabled: row.enabled,
            sendHour: row.sendHour,
            sendMinute: row.sendMinute,
            includeExpired: row.includeExpired,
            includeDueSoon: row.includeDueSoon,
          },
          ip: context.ip ?? null,
          userAgent: context.userAgent ?? null,
          requestId: context.requestId ?? null,
        },
        tx,
      );

      return row;
    });

    return effectiveEmailSettings(saved);
  }

  /**
   * Marca el resultado de una ejecución. Se mantiene separado del `update`
   * administrativo para no auditar dos veces el mismo cambio de configuración.
   */
  async markRun(
    digestDate: Date,
    status: EmailDigestStatus,
    error: string | null,
    runAt: Date = new Date(),
  ): Promise<void> {
    await this.prisma.emailNotificationSetting.updateMany({
      where: { singletonKey: EMAIL_SETTINGS_SINGLETON },
      data: {
        lastRunDate: digestDate,
        lastRunAt: runAt,
        lastRunStatus: status,
        lastError: error,
      },
    });
  }
}
