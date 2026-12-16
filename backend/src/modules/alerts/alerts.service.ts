import { Inject, Injectable } from '@nestjs/common';
import { DueDateEventType, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { formatCalendarDate } from '../../common/time/calendar';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import {
  ALERT_EVENT_TYPES,
  AlertSettingValue,
  AlertStatus,
  RETURN_ALERT_EVENT_TYPE,
  classifyAlert,
  effectiveAlertSettings,
  emptyStatusCounts,
  isDueDateEventType,
  localToday,
} from './alert-policy';
import {
  AlertSummaryQueryDto,
  ListAlertsQueryDto,
  UpdateAlertSettingDto,
} from './dto/alerts.dto';

const ALERT_SETTING_SELECT = {
  id: true,
  eventType: true,
  daysBefore: true,
  enabled: true,
  updatedAt: true,
  updatedById: true,
  updatedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AlertSettingSelect;

type AlertSettingViewRow = Prisma.AlertSettingGetPayload<{
  select: typeof ALERT_SETTING_SELECT;
}>;

interface AssetAlertRow {
  id: string;
  assetCode: string;
}

interface AssetHydrationRow {
  id: string;
  currentLocation: { id: string; code: string; name: string } | null;
  currentExternalParty: { id: string; code: string; name: string } | null;
}

interface DueDateAlertRow {
  extinguisherId: string;
  eventType: DueDateEventType;
  dueDate: Date;
  sourceType: string;
  sourceId: string;
}

interface ReturnOrderAlertRow {
  id: string;
  expectedReturnDate: Date | null;
  extinguisher: { id: string; assetCode: string };
}

/**
 * Fila interna de alertas sin ubicación ni tercero: la mayor parte del coste
 * está en cargar 10 000 activos, así que la hidratación de relaciones se hace
 * solo para la página que se devuelve (T-PER-03/T-PER-04).
 */
interface AlertRowSeed {
  extinguisherId: string;
  assetCode: string;
  eventType: DueDateEventType;
  dueDate: string | null;
  status: AlertStatus;
  daysRemaining: number | null;
  sourceType: string | null;
  sourceId: string | null;
  thresholdDays: number | null;
  thresholdConfigured: boolean;
}

export interface AlertRowView extends AlertRowSeed {
  location: { id: string; code: string; name: string } | null;
  externalParty: { id: string; code: string; name: string } | null;
}

/** Fila mínima del resumen por correo: sin ubicación, tercero ni documento. */
export interface AlertDigestRow {
  assetCode: string;
  eventType: DueDateEventType;
  dueDate: string | null;
  status: AlertStatus;
  daysRemaining: number | null;
}

export interface AlertSettingPayload {
  eventType: DueDateEventType;
  daysBefore: number | null;
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

function isValidEventType(value: string): value is DueDateEventType {
  return (ALERT_EVENT_TYPES as readonly string[]).includes(value);
}

function toSettingPayload(
  value: AlertSettingValue,
  row: AlertSettingViewRow | undefined,
): AlertSettingPayload {
  return {
    eventType: value.eventType,
    daysBefore: value.daysBefore,
    enabled: value.enabled,
    updatedAt: value.updatedAt === null ? null : value.updatedAt.toISOString(),
    updatedBy: row?.updatedBy ?? null,
  };
}

function compareNullableNumbers(
  left: number | null,
  right: number | null,
): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return left - right;
}

function compareNullableStrings(
  left: string | null,
  right: string | null,
): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return left.localeCompare(right);
}

function sortRows(rows: AlertRowSeed[], sort: string | undefined): void {
  const value = sort ?? 'dueDate';
  const direction = value.startsWith('-') ? -1 : 1;
  const key = value.replace(/^-/, '');

  rows.sort((left, right) => {
    let result = 0;
    if (key === 'assetCode') {
      result = left.assetCode.localeCompare(right.assetCode);
    } else if (key === 'status') {
      result = left.status.localeCompare(right.status);
    } else if (key === 'daysRemaining') {
      result = compareNullableNumbers(left.daysRemaining, right.daysRemaining);
    } else {
      result = compareNullableStrings(left.dueDate, right.dueDate);
    }
    if (result !== 0) {
      return result * direction;
    }
    const byAsset = left.assetCode.localeCompare(right.assetCode);
    if (byAsset !== 0) {
      return byAsset;
    }
    return left.eventType.localeCompare(right.eventType);
  });
}

@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async list(query: ListAlertsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const rows = await this.buildRows(query);
    sortRows(rows, query.sort);

    const total = rows.length;
    const pageRows = await this.hydrateLocations(
      rows.slice((page - 1) * pageSize, page * pageSize),
    );
    return {
      data: pageRows,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async summary(query: AlertSummaryQueryDto) {
    const rows = await this.buildRows(query);
    const totals = emptyStatusCounts();
    const byEventType = new Map<
      DueDateEventType,
      { counts: ReturnType<typeof emptyStatusCounts>; total: number }
    >();

    for (const row of rows) {
      totals[row.status] += 1;
      const entry = byEventType.get(row.eventType) ?? {
        counts: emptyStatusCounts(),
        total: 0,
      };
      entry.counts[row.status] += 1;
      entry.total += 1;
      byEventType.set(row.eventType, entry);
    }

    return {
      data: [...byEventType.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([eventType, entry]) => ({
          eventType,
          counts: entry.counts,
          total: entry.total,
        })),
      totals,
    };
  }

  /**
   * Filas del resumen diario por correo. Reutiliza `buildRows` para no
   * duplicar la clasificación ni los umbrales; solo devuelve los estados
   * solicitados y nunca incluye ubicación, tercero ni documento (D-33).
   */
  async digestRows(
    statuses: readonly AlertStatus[],
  ): Promise<AlertDigestRow[]> {
    const allowed = new Set<AlertStatus>(statuses);
    const rows = await this.buildRows({});
    const order: Record<AlertStatus, number> = {
      VENCIDO: 0,
      POR_VENCER: 1,
      VIGENTE: 2,
      SIN_FECHA_CONFIGURADA: 3,
    };
    return rows
      .filter((row) => allowed.has(row.status))
      .sort((left, right) => {
        const byStatus = order[left.status] - order[right.status];
        if (byStatus !== 0) {
          return byStatus;
        }
        const byDate = (left.dueDate ?? '').localeCompare(right.dueDate ?? '');
        if (byDate !== 0) {
          return byDate;
        }
        return left.assetCode.localeCompare(right.assetCode);
      })
      .map((row) => ({
        assetCode: row.assetCode,
        eventType: row.eventType,
        dueDate: row.dueDate,
        status: row.status,
        daysRemaining: row.daysRemaining,
      }));
  }

  async getSettings(): Promise<{ data: AlertSettingPayload[] }> {
    const rows = await this.prisma.alertSetting.findMany({
      select: ALERT_SETTING_SELECT,
    });
    const byType = new Map(rows.map((row) => [row.eventType, row]));
    const settings = effectiveAlertSettings(rows);

    return {
      data: settings.map((setting) =>
        toSettingPayload(setting, byType.get(setting.eventType)),
      ),
    };
  }

  async updateSetting(
    eventType: string,
    dto: UpdateAlertSettingDto,
    actor: AuthenticatedUser,
    context: RequestContext,
  ): Promise<AlertSettingPayload> {
    if (!isValidEventType(eventType)) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'La categoría de alerta no es válida.',
        { field: 'eventType' },
      );
    }
    const hasDaysBefore = dto.daysBefore !== undefined;
    const hasEnabled = dto.enabled !== undefined;
    if (!hasDaysBefore && !hasEnabled) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'Indica daysBefore o enabled para actualizar la configuración.',
        { field: 'daysBefore' },
      );
    }

    const existing = await this.prisma.alertSetting.findUnique({
      where: { eventType },
      select: ALERT_SETTING_SELECT,
    });

    const daysBefore = hasDaysBefore
      ? (dto.daysBefore ?? null)
      : (existing?.daysBefore ?? null);
    const enabled = hasEnabled
      ? (dto.enabled as boolean)
      : (existing?.enabled ?? true);

    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.alertSetting.upsert({
        where: { eventType },
        create: {
          id: randomUUID(),
          eventType,
          daysBefore,
          enabled,
          updatedById: actor.id,
        },
        update: {
          daysBefore,
          enabled,
          updatedById: actor.id,
        },
        select: ALERT_SETTING_SELECT,
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorLabel: actor.fullName,
          action: 'ALERT_SETTING_UPDATED',
          entityType: 'ALERT_SETTING',
          entityId: saved.id,
          beforeData:
            existing === null
              ? null
              : {
                  eventType: existing.eventType,
                  daysBefore: existing.daysBefore,
                  enabled: existing.enabled,
                },
          afterData: {
            eventType: saved.eventType,
            daysBefore: saved.daysBefore,
            enabled: saved.enabled,
          },
          ip: context.ip ?? null,
          userAgent: context.userAgent ?? null,
          requestId: context.requestId ?? null,
        },
        tx,
      );

      return saved;
    });

    return {
      eventType: row.eventType,
      daysBefore: row.daysBefore,
      enabled: row.enabled,
      updatedAt: row.updatedAt.toISOString(),
      updatedBy: row.updatedBy,
    };
  }

  private async buildRows(
    query: ListAlertsQueryDto | AlertSummaryQueryDto,
  ): Promise<AlertRowSeed[]> {
    const settings = await this.prisma.alertSetting.findMany({
      select: ALERT_SETTING_SELECT,
    });
    const effective = effectiveAlertSettings(settings).filter(
      (setting) =>
        setting.enabled &&
        (query.eventType === undefined ||
          setting.eventType === query.eventType),
    );
    if (effective.length === 0) {
      return [];
    }

    const dueDateSettings = effective.filter((setting) =>
      isDueDateEventType(setting.eventType),
    );
    const returnSetting = effective.find(
      (setting) => setting.eventType === RETURN_ALERT_EVENT_TYPE,
    );

    const [assets, dueDates, returnOrders] = await Promise.all([
      dueDateSettings.length === 0
        ? Promise.resolve<AssetAlertRow[]>([])
        : this.loadAssets(query),
      dueDateSettings.length === 0
        ? Promise.resolve<DueDateAlertRow[]>([])
        : this.loadDueDates(
            query,
            dueDateSettings.map((setting) => setting.eventType),
          ),
      returnSetting === undefined
        ? Promise.resolve<ReturnOrderAlertRow[]>([])
        : this.loadReturnOrders(query),
    ]);

    const dueByAssetAndType = new Map<string, DueDateAlertRow>();
    for (const due of dueDates) {
      dueByAssetAndType.set(`${due.extinguisherId}:${due.eventType}`, due);
    }

    const today = localToday(new Date(), this.env.timezone);
    const result: AlertRowSeed[] = [];

    for (const asset of assets) {
      for (const setting of dueDateSettings) {
        const due = dueByAssetAndType.get(`${asset.id}:${setting.eventType}`);
        const classification = classifyAlert(
          due?.dueDate ?? null,
          setting.daysBefore,
          today,
        );
        if (
          query.status !== undefined &&
          classification.status !== query.status
        ) {
          continue;
        }
        result.push({
          extinguisherId: asset.id,
          assetCode: asset.assetCode,
          eventType: setting.eventType,
          dueDate: formatCalendarDate(due?.dueDate ?? null),
          status: classification.status,
          daysRemaining: classification.daysRemaining,
          sourceType: due?.sourceType ?? null,
          sourceId: due?.sourceId ?? null,
          thresholdDays: setting.daysBefore,
          thresholdConfigured: setting.daysBefore !== null,
        });
      }
    }

    if (returnSetting !== undefined) {
      for (const order of returnOrders) {
        if (order.expectedReturnDate === null) {
          continue;
        }
        const classification = classifyAlert(
          order.expectedReturnDate,
          returnSetting.daysBefore,
          today,
        );
        if (
          query.status !== undefined &&
          classification.status !== query.status
        ) {
          continue;
        }
        result.push({
          extinguisherId: order.extinguisher.id,
          assetCode: order.extinguisher.assetCode,
          eventType: RETURN_ALERT_EVENT_TYPE,
          dueDate: formatCalendarDate(order.expectedReturnDate),
          status: classification.status,
          daysRemaining: classification.daysRemaining,
          sourceType: 'MAINTENANCE_ORDER',
          sourceId: order.id,
          thresholdDays: returnSetting.daysBefore,
          thresholdConfigured: returnSetting.daysBefore !== null,
        });
      }
    }

    return result;
  }

  /**
   * Órdenes abiertas con fecha prevista de retorno. Las órdenes sin fecha no
   * generan una alerta "sin fecha": la categoría solo existe cuando la orden
   * declara cuándo debe volver.
   */
  private async loadReturnOrders(
    query: ListAlertsQueryDto | AlertSummaryQueryDto,
  ): Promise<ReturnOrderAlertRow[]> {
    const assetWhere = this.buildAssetWhere(query);
    const where: Prisma.MaintenanceOrderWhereInput = {
      status: { in: ['ABIERTA', 'EN_PROVEEDOR'] },
      expectedReturnDate: { not: null },
    };
    if (Object.keys(assetWhere).length > 0) {
      where.extinguisher = assetWhere;
    }
    return this.prisma.maintenanceOrder.findMany({
      where,
      select: {
        id: true,
        expectedReturnDate: true,
        extinguisher: { select: { id: true, assetCode: true } },
      },
    });
  }

  /** Carga solo las columnas necesarias para clasificar y ordenar alertas. */
  private async loadAssets(
    query: ListAlertsQueryDto | AlertSummaryQueryDto,
  ): Promise<AssetAlertRow[]> {
    return this.prisma.extinguisher.findMany({
      where: this.buildAssetWhere(query),
      select: { id: true, assetCode: true },
      orderBy: { assetCode: 'asc' },
    });
  }

  /**
   * Carga las fechas objetivo de las categorías habilitadas en una sola
   * consulta, filtrando por la misma condición que los activos. Evita la carga
   * anidada de Prisma, que con 10 000 activos añade cientos de milisegundos.
   */
  private async loadDueDates(
    query: ListAlertsQueryDto | AlertSummaryQueryDto,
    eventTypes: DueDateEventType[],
  ): Promise<DueDateAlertRow[]> {
    const assetWhere = this.buildAssetWhere(query);
    const where: Prisma.DueDateWhereInput = {
      eventType: { in: eventTypes },
    };
    if (Object.keys(assetWhere).length > 0) {
      where.extinguisher = assetWhere;
    }
    return this.prisma.dueDate.findMany({
      where,
      select: {
        extinguisherId: true,
        eventType: true,
        dueDate: true,
        sourceType: true,
        sourceId: true,
      },
    });
  }

  /** Añade ubicación y tercero solo a las filas de la página solicitada. */
  private async hydrateLocations(
    rows: AlertRowSeed[],
  ): Promise<AlertRowView[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = [...new Set(rows.map((row) => row.extinguisherId))];
    const assets = await this.prisma.extinguisher.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        currentLocation: { select: { id: true, code: true, name: true } },
        currentExternalParty: { select: { id: true, code: true, name: true } },
      },
    });
    const byId = new Map<string, AssetHydrationRow>(
      assets.map((asset) => [asset.id, asset]),
    );

    return rows.map((row) => {
      const asset = byId.get(row.extinguisherId);
      return {
        ...row,
        location: asset?.currentLocation ?? null,
        externalParty: asset?.currentExternalParty ?? null,
      };
    });
  }

  private buildAssetWhere(
    query: ListAlertsQueryDto | AlertSummaryQueryDto,
  ): Prisma.ExtinguisherWhereInput {
    const where: Prisma.ExtinguisherWhereInput = {};
    if (query.includeRetired !== true) {
      where.logisticsStatus = { not: 'DADO_DE_BAJA' };
    }
    if (query.locationId !== undefined) {
      where.currentLocationId = query.locationId;
    }
    if (query.assetCode !== undefined) {
      where.assetCode = { contains: query.assetCode.toUpperCase() };
    }
    return where;
  }
}
