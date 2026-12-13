import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { hashPayload } from '../../common/idempotency/request-hash';
import {
  captureAuditData,
  type OfflineCaptureContext,
} from '../../common/offline/capture-context';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import { applyDueDateProjection } from '../due-dates/due-date-projection';
import {
  EXTINGUISHER_DETAIL_SELECT,
  toExtinguisherDetail,
} from '../extinguishers/extinguisher-view';
import {
  Tx,
  type LockedAsset,
  lockAsset,
  normalizeOptionalText,
} from '../movements/movement-core';
import { assertNotRetired } from '../maintenance/maintenance-policy';
import {
  calendarDateOf,
  parseEventInstant,
  parseOptionalCalendarDate,
  validateEventInstant,
  validateNextDueDate,
} from '../../common/time/event-dates';
import {
  CreateInspectionDto,
  CorrectInspectionDto,
  ListInspectionsQueryDto,
} from './dto/inspection.dto';
import { normalizeChecklist } from './inspection-policy';
import { INSPECTION_SELECT, toInspectionView } from './inspection-view';
import { replaceProjectionFromLatest } from '../due-dates/due-date-projection';

export interface InspectionOperationBody {
  inspection: ReturnType<typeof toInspectionView>;
  extinguisher: ReturnType<typeof toExtinguisherDetail>;
}

export interface InspectionOperationResult {
  replayed: boolean;
  body: InspectionOperationBody;
}

function inspectionNotFound(): ApiError {
  return new ApiError(
    404,
    ErrorCodes.INSPECTION_NOT_FOUND,
    'La inspección no existe.',
  );
}

export function hashInspection(
  extinguisherId: string,
  dto: CreateInspectionDto,
): string {
  return hashPayload({
    action: 'INSPECTION_CREATE',
    extinguisherId,
    inspectedAt: dto.inspectedAt,
    inspectorName: dto.inspectorName,
    inspectorUserId: dto.inspectorUserId ?? null,
    result: dto.result,
    checklist: dto.checklist ?? null,
    nextDueDate: dto.nextDueDate ?? null,
    notes: dto.notes ?? null,
    documentRef: dto.documentRef ?? null,
  });
}

export function hashInspectionCorrection(
  inspectionId: string,
  dto: CorrectInspectionDto,
): string {
  return hashPayload({
    action: 'INSPECTION_CORRECT',
    inspectionId,
    inspectedAt: dto.inspectedAt,
    inspectorName: dto.inspectorName,
    inspectorUserId: dto.inspectorUserId ?? null,
    result: dto.result,
    checklist: dto.checklist ?? null,
    nextDueDate: dto.nextDueDate ?? null,
    notes: dto.notes ?? null,
    documentRef: dto.documentRef ?? null,
    reason: dto.reason,
  });
}

@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async create(
    extinguisherId: string,
    dto: CreateInspectionDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
    capture?: OfflineCaptureContext,
  ): Promise<InspectionOperationResult> {
    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashInspection(extinguisherId, dto),
        path: `/api/v1/extinguishers/${extinguisherId}/inspections`,
        resourceType: 'INSPECTION',
      },
      async (tx) => {
        const asset = await lockAsset(tx, extinguisherId);
        assertNotRetired(asset);
        const prepared = await this.prepareInspection(tx, asset, dto);

        const inspectionId = randomUUID();
        await tx.inspection.create({
          data: {
            id: inspectionId,
            extinguisherId,
            inspectedAt: prepared.inspectedAt,
            inspectedOn: prepared.inspectedOn,
            inspectorUserId: dto.inspectorUserId ?? null,
            inspectorName: dto.inspectorName.trim(),
            result: dto.result,
            checklistJson:
              prepared.checklist === null
                ? Prisma.JsonNull
                : (prepared.checklist as Prisma.InputJsonValue),
            nextDueDate: prepared.nextDueDate,
            notes: normalizeOptionalText(dto.notes),
            documentRef: normalizeOptionalText(dto.documentRef),
            captureMode: capture === undefined ? 'ONLINE' : 'OFFLINE',
            deviceId: capture?.deviceId ?? null,
            syncedAt: capture?.syncedAt ?? null,
            clientUuid: capture?.clientUuid ?? null,
            createdById: actor.id,
          },
        });

        await applyDueDateProjection(tx, {
          extinguisherId,
          eventType: 'INSPECCION',
          dueDate: prepared.nextDueDate,
          sourceType: 'INSPECTION',
          sourceId: inspectionId,
          sourceEventAt: prepared.inspectedAt,
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'INSPECTION_CREATED',
            entityType: 'INSPECTION',
            entityId: inspectionId,
            afterData: {
              extinguisherId,
              assetCode: asset.assetCode,
              inspectedAt: prepared.inspectedAt.toISOString(),
              inspectedOn: prepared.inspectedOn.toISOString().slice(0, 10),
              result: dto.result,
              nextDueDate:
                prepared.nextDueDate === null
                  ? null
                  : prepared.nextDueDate.toISOString().slice(0, 10),
              // D-28: la inspección no cambia la condición técnica.
              technicalCondition: asset.technicalCondition,
              ...captureAuditData(capture),
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: inspectionId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await this.buildBody(outcome.resourceId),
    };
  }

  /**
   * Corrige una inspección creando un registro nuevo que referencia al
   * original (`corrects_id`). El original no se modifica ni se elimina. Si la
   * corrección cambia la fecha o la próxima fecha objetivo, se recalcula la
   * proyección desde el último hecho vigente de la categoría.
   */
  async correct(
    inspectionId: string,
    dto: CorrectInspectionDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
  ): Promise<InspectionOperationResult> {
    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashInspectionCorrection(inspectionId, dto),
        path: `/api/v1/inspections/${inspectionId}/corrections`,
        resourceType: 'INSPECTION',
      },
      async (tx) => {
        const original = await tx.inspection.findUnique({
          where: { id: inspectionId },
          select: {
            id: true,
            extinguisherId: true,
            correctsId: true,
            inspectedAt: true,
            inspectedOn: true,
            inspectorName: true,
            result: true,
            nextDueDate: true,
            notes: true,
            documentRef: true,
          },
        });
        if (original === null) {
          throw inspectionNotFound();
        }
        if (original.correctsId !== null) {
          throw new ApiError(
            409,
            ErrorCodes.CORRECTION_ALREADY_EXISTS,
            'Una corrección no puede corregirse a su vez; registra otra inspección.',
          );
        }

        // El bloqueo del activo serializa las correcciones concurrentes: la
        // comprobación de una corrección existente se hace después de tomarlo,
        // de modo que la segunda transacción ve el commit de la primera.
        const asset = await lockAsset(tx, original.extinguisherId);
        assertNotRetired(asset);

        const existing = await tx.inspection.findFirst({
          where: { correctsId: inspectionId },
          select: { id: true },
        });
        if (existing !== null) {
          throw new ApiError(
            409,
            ErrorCodes.CORRECTION_ALREADY_EXISTS,
            'La inspección ya tiene una corrección registrada.',
          );
        }

        const prepared = await this.prepareInspection(tx, asset, dto);

        const correctionId = randomUUID();
        await tx.inspection.create({
          data: {
            id: correctionId,
            extinguisherId: original.extinguisherId,
            inspectedAt: prepared.inspectedAt,
            inspectedOn: prepared.inspectedOn,
            inspectorUserId: dto.inspectorUserId ?? null,
            inspectorName: dto.inspectorName.trim(),
            result: dto.result,
            checklistJson:
              prepared.checklist === null
                ? Prisma.JsonNull
                : (prepared.checklist as Prisma.InputJsonValue),
            nextDueDate: prepared.nextDueDate,
            notes: normalizeOptionalText(dto.notes),
            documentRef: normalizeOptionalText(dto.documentRef),
            correctsId: inspectionId,
            createdById: actor.id,
          },
        });

        const latest = await tx.inspection.findFirst({
          where: {
            extinguisherId: original.extinguisherId,
            corrections: { none: {} },
          },
          orderBy: [{ inspectedAt: 'desc' }, { createdAt: 'desc' }],
          select: { id: true, inspectedAt: true, nextDueDate: true },
        });

        await replaceProjectionFromLatest(tx, {
          extinguisherId: original.extinguisherId,
          eventType: 'INSPECCION',
          sourceType: 'INSPECTION',
          latest:
            latest === null
              ? null
              : {
                  sourceId: latest.id,
                  sourceEventAt: latest.inspectedAt,
                  dueDate: latest.nextDueDate,
                },
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'INSPECTION_CORRECTED',
            entityType: 'INSPECTION',
            entityId: correctionId,
            beforeData: {
              extinguisherId: original.extinguisherId,
              assetCode: asset.assetCode,
              correctedInspectionId: original.id,
              inspectedAt: original.inspectedAt.toISOString(),
              inspectedOn: original.inspectedOn.toISOString().slice(0, 10),
              inspectorName: original.inspectorName,
              result: original.result,
              nextDueDate:
                original.nextDueDate === null
                  ? null
                  : original.nextDueDate.toISOString().slice(0, 10),
              notes: original.notes,
              documentRef: original.documentRef,
            },
            afterData: {
              extinguisherId: original.extinguisherId,
              assetCode: asset.assetCode,
              correctedInspectionId: original.id,
              inspectedAt: prepared.inspectedAt.toISOString(),
              inspectedOn: prepared.inspectedOn.toISOString().slice(0, 10),
              inspectorName: dto.inspectorName.trim(),
              result: dto.result,
              nextDueDate:
                prepared.nextDueDate === null
                  ? null
                  : prepared.nextDueDate.toISOString().slice(0, 10),
              notes: normalizeOptionalText(dto.notes),
              documentRef: normalizeOptionalText(dto.documentRef),
              reason: dto.reason.trim(),
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: correctionId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await this.buildBody(outcome.resourceId),
    };
  }

  async list(query: ListInspectionsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.buildWhere(query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inspection.findMany({
        where,
        select: INSPECTION_SELECT,
        orderBy: this.buildOrderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.inspection.count({ where }),
    ]);

    return {
      data: rows.map((row) => toInspectionView(row)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async get(id: string) {
    const row = await this.prisma.inspection.findUnique({
      where: { id },
      select: INSPECTION_SELECT,
    });
    if (row === null) {
      throw inspectionNotFound();
    }
    return toInspectionView(row);
  }

  private async prepareInspection(
    tx: Tx,
    asset: LockedAsset,
    dto: CreateInspectionDto,
  ): Promise<{
    inspectedAt: Date;
    inspectedOn: Date;
    nextDueDate: Date | null;
    checklist: Record<string, unknown> | null;
  }> {
    const inspectedAt = parseEventInstant(dto.inspectedAt, 'inspectedAt');
    validateEventInstant(inspectedAt, {
      assetCreatedAt: asset.createdAt,
      field: 'inspectedAt',
    });
    const inspectedOn = calendarDateOf(inspectedAt, this.env.timezone);
    const nextDueDate = parseOptionalCalendarDate(
      dto.nextDueDate,
      'nextDueDate',
    );
    validateNextDueDate(nextDueDate, inspectedOn);

    if (dto.inspectorUserId !== undefined) {
      await this.assertActiveUser(tx, dto.inspectorUserId);
    }

    return {
      inspectedAt,
      inspectedOn,
      nextDueDate,
      checklist: normalizeChecklist(dto.checklist),
    };
  }

  private buildWhere(
    query: ListInspectionsQueryDto,
  ): Prisma.InspectionWhereInput {
    const and: Prisma.InspectionWhereInput[] = [];

    if (query.extinguisherId !== undefined) {
      and.push({ extinguisherId: query.extinguisherId });
    }
    if (query.assetCode !== undefined) {
      and.push({
        extinguisher: {
          assetCode: { contains: query.assetCode.toUpperCase() },
        },
      });
    }
    if (query.result !== undefined) {
      and.push({ result: query.result });
    }
    if (query.inspectedFrom !== undefined || query.inspectedTo !== undefined) {
      and.push({
        inspectedOn: {
          ...(query.inspectedFrom === undefined
            ? {}
            : { gte: new Date(`${query.inspectedFrom}T00:00:00.000Z`) }),
          ...(query.inspectedTo === undefined
            ? {}
            : { lte: new Date(`${query.inspectedTo}T00:00:00.000Z`) }),
        },
      });
    }

    return and.length === 0 ? {} : { AND: and };
  }

  private buildOrderBy(
    sort: string | undefined,
  ): Prisma.InspectionOrderByWithRelationInput {
    const value = sort ?? '-inspectedAt';
    if (value.startsWith('-')) {
      return { [value.slice(1)]: 'desc' };
    }
    return { [value]: 'asc' };
  }

  private async assertActiveUser(tx: Tx, userId: string): Promise<void> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { active: true },
    });
    if (user === null || !user.active) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'El inspector indicado no existe o está inactivo.',
        { field: 'inspectorUserId' },
      );
    }
  }

  private async buildBody(
    inspectionId: string,
  ): Promise<InspectionOperationBody> {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id: inspectionId },
      select: INSPECTION_SELECT,
    });
    if (inspection === null) {
      throw inspectionNotFound();
    }
    const extinguisher = await this.prisma.extinguisher.findUniqueOrThrow({
      where: { id: inspection.extinguisherId },
      select: EXTINGUISHER_DETAIL_SELECT,
    });

    return {
      inspection: toInspectionView(inspection),
      extinguisher: toExtinguisherDetail(extinguisher),
    };
  }
}
