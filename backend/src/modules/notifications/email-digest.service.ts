import { Inject, Injectable, Logger } from '@nestjs/common';
import { EmailDigestStatus, EmailOutboxStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { dateInTimeZone, timeInTimeZone } from '../../common/time/calendar';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import type { AlertStatus } from '../alerts/alert-policy';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import {
  MAX_DIGEST_DETAILS,
  dedupeDigestItems,
  renderDigest,
  type DigestItem,
} from './digest-template';
import { EmailSettings, EmailSettingsService } from './email-settings.service';
import { EmailTransportService } from './email-transport.service';
import { ListEmailOutboxQueryDto } from './dto/notifications.dto';

export type DigestTrigger = 'SCHEDULED' | 'MANUAL' | 'RETRY';

export interface EmailDigestRunResult {
  digestDate: string;
  status: EmailDigestStatus | 'DISABLED' | 'NOT_DUE';
  totalItems: number;
  recipients: number;
  created: number;
  sent: number;
  failed: number;
  pending: number;
}

interface RecipientRow {
  id: string;
  email: string;
  fullName: string;
}

interface DeliveryCounts {
  sent: number;
  failed: number;
  pending: number;
}

const OUTBOX_SELECT = {
  id: true,
  digestDate: true,
  recipientUserId: true,
  recipientEmail: true,
  recipientName: true,
  subject: true,
  itemCount: true,
  status: true,
  attempts: true,
  lastError: true,
  sentAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EmailOutboxSelect;

type OutboxRow = Prisma.EmailOutboxGetPayload<{ select: typeof OUTBOX_SELECT }>;

function truncate(value: string, max = 500): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return truncate(error.message);
  }
  return 'Error de envío no identificado.';
}

@Injectable()
export class EmailDigestService {
  private readonly logger = new Logger(EmailDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly settings: EmailSettingsService,
    private readonly transport: EmailTransportService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async listOutbox(query: ListEmailOutboxQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.EmailOutboxWhereInput = {};
    if (query.status !== undefined) {
      where.status = query.status;
    }
    if (query.digestDate !== undefined) {
      where.digestDate = new Date(`${query.digestDate}T00:00:00.000Z`);
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.emailOutbox.findMany({
        where,
        select: OUTBOX_SELECT,
        orderBy: [{ digestDate: 'desc' }, { recipientEmail: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.emailOutbox.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toOutboxView(row)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async sendTest(
    actor: AuthenticatedUser,
    context: RequestContext,
  ): Promise<{ sent: boolean; recipient: string; itemCount: number }> {
    const settings = await this.settings.get();
    const items = await this.loadDigestItems(settings);
    const today = dateInTimeZone(new Date(), this.env.timezone);
    const content = renderDigest(today, items, this.appLink());

    try {
      await this.transport.send({
        to: actor.email,
        subject: `[Prueba] ${content.subject}`,
        text: content.text,
        html: content.html,
      });
    } catch (error) {
      await this.audit.record({
        actorUserId: actor.id,
        actorLabel: actor.fullName,
        action: 'EMAIL_TEST_SENT',
        entityType: 'EMAIL_NOTIFICATION_SETTING',
        entityId: settings.id,
        afterData: {
          result: 'FAILED',
          itemCount: items.length,
          error: errorMessage(error),
        },
        ip: context.ip ?? null,
        userAgent: context.userAgent ?? null,
        requestId: context.requestId ?? null,
      });
      throw new ApiError(
        502,
        ErrorCodes.EMAIL_DELIVERY_FAILED,
        'No se pudo enviar el correo de prueba. Revisa la configuración SMTP.',
      );
    }

    await this.audit.record({
      actorUserId: actor.id,
      actorLabel: actor.fullName,
      action: 'EMAIL_TEST_SENT',
      entityType: 'EMAIL_NOTIFICATION_SETTING',
      entityId: settings.id,
      afterData: {
        result: 'SENT',
        itemCount: items.length,
      },
      ip: context.ip ?? null,
      userAgent: context.userAgent ?? null,
      requestId: context.requestId ?? null,
    });

    return { sent: true, recipient: actor.email, itemCount: items.length };
  }

  /**
   * Ejecución manual: exige que la configuración esté activa. Es idempotente
   * por día gracias a la clave única de la cola y a la reutilización de filas.
   */
  async runManual(
    actor: AuthenticatedUser,
    context: RequestContext,
    now: Date = new Date(),
  ): Promise<EmailDigestRunResult> {
    const settings = await this.settings.get();
    if (!settings.enabled) {
      throw ApiError.conflict(
        ErrorCodes.EMAIL_DIGEST_DISABLED,
        'Activa el resumen diario antes de ejecutarlo.',
      );
    }
    return this.run(settings, 'MANUAL', actor, context, now);
  }

  /**
   * Llamado por el programador. Si ya pasó la hora y aún no se ejecutó hoy,
   * genera la cola; si ya se ejecutó, solo reintenta filas pendientes.
   */
  async runScheduled(
    now: Date = new Date(),
  ): Promise<EmailDigestRunResult | null> {
    const settings = await this.settings.get();
    if (!settings.enabled) {
      return null;
    }

    const localTime = timeInTimeZone(now, this.env.timezone);
    const currentMinutes = localTime.hour * 60 + localTime.minute;
    const targetMinutes = settings.sendHour * 60 + settings.sendMinute;
    if (currentMinutes < targetMinutes) {
      return null;
    }

    const digestDate = dateInTimeZone(now, this.env.timezone);
    if (settings.lastRunDate === digestDate) {
      return this.retryPending(digestDate);
    }

    return this.run(settings, 'SCHEDULED', null, null, now);
  }

  private async run(
    settings: EmailSettings,
    trigger: DigestTrigger,
    actor: AuthenticatedUser | null,
    context: RequestContext | null,
    now: Date,
  ): Promise<EmailDigestRunResult> {
    const digestDate = dateInTimeZone(now, this.env.timezone);
    const digestDay = new Date(`${digestDate}T00:00:00.000Z`);
    const items = await this.loadDigestItems(settings);

    if (items.length === 0) {
      await this.settings.markRun(digestDay, 'NO_ALERTS', null, now);
      await this.auditRun(trigger, actor, context, settings, {
        digestDate,
        status: 'NO_ALERTS',
        totalItems: 0,
        recipients: 0,
        created: 0,
        sent: 0,
        failed: 0,
        pending: 0,
      });
      return {
        digestDate,
        status: 'NO_ALERTS',
        totalItems: 0,
        recipients: 0,
        created: 0,
        sent: 0,
        failed: 0,
        pending: 0,
      };
    }

    const recipients = await this.loadRecipients();
    if (recipients.length === 0) {
      await this.settings.markRun(digestDay, 'NO_RECIPIENTS', null, now);
      const result: EmailDigestRunResult = {
        digestDate,
        status: 'NO_RECIPIENTS',
        totalItems: items.length,
        recipients: 0,
        created: 0,
        sent: 0,
        failed: 0,
        pending: 0,
      };
      await this.auditRun(trigger, actor, context, settings, result);
      return result;
    }

    const detail = items.slice(0, MAX_DIGEST_DETAILS);
    const content = renderDigest(digestDate, items, this.appLink());
    const created = await this.prisma.emailOutbox.createMany({
      data: recipients.map((recipient) => ({
        id: randomUUID(),
        digestDate: digestDay,
        recipientUserId: recipient.id,
        recipientEmail: recipient.email,
        recipientName: recipient.fullName,
        subject: content.subject,
        itemCount: items.length,
        items: detail as unknown as Prisma.InputJsonValue,
        status: EmailOutboxStatus.PENDING,
      })),
      skipDuplicates: true,
    });

    const delivery = await this.deliverPending(digestDay, now);
    const status = await this.dayStatus(digestDay);
    await this.settings.markRun(
      digestDay,
      status,
      delivery.failed > 0 ? 'Uno o más correos no se pudieron entregar.' : null,
      now,
    );
    const result: EmailDigestRunResult = {
      digestDate,
      status,
      totalItems: items.length,
      recipients: recipients.length,
      created: created.count,
      ...delivery,
    };
    await this.auditRun(trigger, actor, context, settings, result);
    return result;
  }

  private async retryPending(
    digestDate: string,
  ): Promise<EmailDigestRunResult> {
    const digestDay = new Date(`${digestDate}T00:00:00.000Z`);
    const delivery = await this.deliverPending(digestDay, new Date());
    const settings = await this.settings.get();
    const totalItems = await this.prisma.emailOutbox.findFirst({
      where: { digestDate: digestDay },
      select: { itemCount: true },
      orderBy: { itemCount: 'desc' },
    });
    const status = await this.dayStatus(digestDay);
    if (delivery.sent > 0 || delivery.failed > 0) {
      await this.settings.markRun(
        digestDay,
        status,
        delivery.failed > 0
          ? 'Uno o más correos no se pudieron entregar.'
          : null,
      );
      await this.auditRun('RETRY', null, null, settings, {
        digestDate,
        status,
        totalItems: totalItems?.itemCount ?? 0,
        recipients: 0,
        created: 0,
        ...delivery,
      });
    }
    return {
      digestDate,
      status,
      totalItems: totalItems?.itemCount ?? 0,
      recipients: 0,
      created: 0,
      ...delivery,
    };
  }

  private async deliverPending(
    digestDay: Date,
    now: Date,
  ): Promise<DeliveryCounts> {
    const rows = await this.prisma.emailOutbox.findMany({
      where: { digestDate: digestDay, status: EmailOutboxStatus.PENDING },
      select: {
        id: true,
        recipientEmail: true,
        subject: true,
        items: true,
        attempts: true,
      },
      orderBy: { recipientEmail: 'asc' },
    });

    const counts: DeliveryCounts = { sent: 0, failed: 0, pending: 0 };
    for (const row of rows) {
      if (row.attempts >= this.env.mailMaxAttempts) {
        await this.prisma.emailOutbox.updateMany({
          where: { id: row.id, status: EmailOutboxStatus.PENDING },
          data: {
            status: EmailOutboxStatus.FAILED,
            lastError: 'Se alcanzó el número máximo de intentos.',
          },
        });
        counts.failed += 1;
        continue;
      }

      // Reclamo atómico: si otra instancia ya tomó la fila, no se envía dos veces.
      const claimed = await this.prisma.emailOutbox.updateMany({
        where: {
          id: row.id,
          status: EmailOutboxStatus.PENDING,
          attempts: row.attempts,
        },
        data: { attempts: { increment: 1 } },
      });
      if (claimed.count === 0) {
        counts.pending += 1;
        continue;
      }

      const items = Array.isArray(row.items)
        ? (row.items as unknown as DigestItem[])
        : [];
      try {
        const content = renderDigest(
          digestDay.toISOString().slice(0, 10),
          items,
          this.appLink(),
        );
        await this.transport.send({
          to: row.recipientEmail,
          subject: row.subject,
          text: content.text,
          html: content.html,
        });
        await this.prisma.emailOutbox.update({
          where: { id: row.id },
          data: {
            status: EmailOutboxStatus.SENT,
            sentAt: now,
            lastError: null,
          },
        });
        counts.sent += 1;
      } catch (error) {
        const attempts = row.attempts + 1;
        const exhausted = attempts >= this.env.mailMaxAttempts;
        await this.prisma.emailOutbox.update({
          where: { id: row.id },
          data: {
            status: exhausted
              ? EmailOutboxStatus.FAILED
              : EmailOutboxStatus.PENDING,
            lastError: errorMessage(error),
          },
        });
        if (exhausted) {
          counts.failed += 1;
        } else {
          counts.pending += 1;
        }
        this.logger.warn(
          `No se pudo enviar el resumen a ${row.recipientEmail}: ${errorMessage(error)}`,
        );
      }
    }
    return counts;
  }

  private async dayStatus(digestDay: Date): Promise<EmailDigestStatus> {
    const grouped = await this.prisma.emailOutbox.groupBy({
      by: ['status'],
      where: { digestDate: digestDay },
      _count: { _all: true },
    });
    const counts: Record<EmailOutboxStatus, number> = {
      PENDING: 0,
      SENT: 0,
      FAILED: 0,
    };
    for (const row of grouped) {
      counts[row.status] = row._count._all;
    }
    if (counts.SENT > 0 && (counts.FAILED > 0 || counts.PENDING > 0)) {
      return 'PARTIAL';
    }
    if (counts.SENT > 0) {
      return 'SENT';
    }
    if (counts.FAILED > 0) {
      return 'FAILED';
    }
    return 'PARTIAL';
  }

  private async loadDigestItems(
    settings: EmailSettings,
  ): Promise<DigestItem[]> {
    const statuses: AlertStatus[] = [];
    if (settings.includeExpired) {
      statuses.push('VENCIDO');
    }
    if (settings.includeDueSoon) {
      statuses.push('POR_VENCER');
    }
    if (statuses.length === 0) {
      return [];
    }
    return dedupeDigestItems(await this.alerts.digestRows(statuses));
  }

  private async loadRecipients(): Promise<RecipientRow[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        active: true,
        userRoles: {
          some: {
            role: {
              permissions: {
                some: { permission: { code: 'alerts.read' } },
              },
            },
          },
        },
      },
      select: { id: true, email: true, fullName: true },
      orderBy: { email: 'asc' },
    });
    return rows.filter(
      (row) =>
        row.email.trim().length > 0 && /^[^@\s]+@[^@\s]+$/.test(row.email),
    );
  }

  private appLink(): string | null {
    return this.env.publicOrigin === null
      ? null
      : `${this.env.publicOrigin}/app/alertas`;
  }

  private async auditRun(
    trigger: DigestTrigger,
    actor: AuthenticatedUser | null,
    context: RequestContext | null,
    settings: EmailSettings,
    result: EmailDigestRunResult,
  ): Promise<void> {
    await this.audit.record({
      actorUserId: actor?.id ?? null,
      actorLabel: actor?.fullName ?? 'Sistema (programador)',
      action: 'EMAIL_DIGEST_RUN',
      entityType: 'EMAIL_NOTIFICATION_SETTING',
      entityId: settings.id,
      afterData: {
        trigger,
        digestDate: result.digestDate,
        status: result.status,
        totalItems: result.totalItems,
        recipients: result.recipients,
        created: result.created,
        sent: result.sent,
        failed: result.failed,
        pending: result.pending,
      },
      ip: context?.ip ?? null,
      userAgent: context?.userAgent ?? null,
      requestId: context?.requestId ?? null,
    });
  }

  private toOutboxView(row: OutboxRow) {
    return {
      id: row.id,
      digestDate: row.digestDate.toISOString().slice(0, 10),
      recipientUserId: row.recipientUserId,
      recipientEmail: row.recipientEmail,
      recipientName: row.recipientName,
      subject: row.subject,
      itemCount: row.itemCount,
      status: row.status,
      attempts: row.attempts,
      lastError: row.lastError,
      sentAt: row.sentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
