import { Injectable } from '@nestjs/common';
import { LogisticsStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import {
  MOVEMENT_BATCH_COUNTER,
  CodeCounterService,
} from '../../common/codes/code-counter.service';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { hashPayload } from '../../common/idempotency/request-hash';
import {
  captureAuditData,
  type OfflineCaptureContext,
} from '../../common/offline/capture-context';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import {
  CreateMovementBatchDto,
  ListMovementBatchesQueryDto,
} from './dto/movement-batches.dto';
import {
  AdjustMovementDto,
  CreateMovementDto,
  ListMovementsQueryDto,
  RetireExtinguisherDto,
} from './dto/movements.dto';
import {
  type EndpointSnapshot,
  type LockedAsset,
  MovementOperationResult,
  Tx,
  assetNotFound,
  assertRowVersion,
  buildMovementBody,
  locationLabel,
  lockAsset,
  nextSequence,
  normalizeOptionalText,
  requireText,
  resolveActiveLocation,
  snapshotOrigin,
  toPolicyState,
} from './movement-core';
import {
  PlacementTarget,
  parseMovedAt,
  validateAdjustment,
  validateMovedAt,
  validateOperationalMovement,
  validateRetirement,
} from './movement-policy';
import {
  MOVEMENT_BATCH_SELECT,
  toMovementBatchView,
} from './movement-batch-view';
import { MOVEMENT_SELECT, toMovementView } from './movement-view';

export function hashMovement(
  extinguisherId: string,
  dto: CreateMovementDto,
): string {
  return hashPayload({
    action: 'MOVEMENT',
    extinguisherId,
    type: dto.type,
    originLocationId: dto.originLocationId,
    destinationLocationId: dto.destinationLocationId,
    movedAt: dto.movedAt,
    requestedBy: dto.requestedBy ?? null,
    authorizedBy: dto.authorizedBy ?? null,
    deliveredBy: dto.deliveredBy ?? null,
    receivedBy: dto.receivedBy ?? null,
    reason: dto.reason,
    documentRef: dto.documentRef ?? null,
    notes: dto.notes ?? null,
    rowVersion: dto.rowVersion,
  });
}

function hashRetirement(
  extinguisherId: string,
  dto: RetireExtinguisherDto,
): string {
  return hashPayload({
    action: 'RETIRE',
    extinguisherId,
    movedAt: dto.movedAt,
    authorizedBy: dto.authorizedBy,
    reason: dto.reason,
    documentRef: dto.documentRef,
    notes: dto.notes ?? null,
    rowVersion: dto.rowVersion,
  });
}

function hashAdjustment(
  extinguisherId: string,
  dto: AdjustMovementDto,
): string {
  return hashPayload({
    action: 'ADJUST',
    extinguisherId,
    placementType: dto.placementType,
    locationId: dto.locationId ?? null,
    externalPartyId: dto.externalPartyId ?? null,
    movedAt: dto.movedAt,
    authorizedBy: dto.authorizedBy,
    reason: dto.reason,
    documentRef: dto.documentRef,
    correctsMovementId: dto.correctsMovementId ?? null,
    notes: dto.notes ?? null,
    rowVersion: dto.rowVersion,
  });
}

export function hashMovementBatch(dto: CreateMovementBatchDto): string {
  return hashPayload({
    action: 'MOVEMENT_BATCH',
    type: dto.type,
    destinationLocationId: dto.destinationLocationId,
    movedAt: dto.movedAt,
    requestedBy: dto.requestedBy ?? null,
    authorizedBy: dto.authorizedBy ?? null,
    deliveredBy: dto.deliveredBy,
    receivedBy: dto.receivedBy,
    reason: dto.reason,
    documentRef: dto.documentRef,
    notes: dto.notes ?? null,
    items: dto.items.map((item) => ({
      extinguisherId: item.extinguisherId,
      originLocationId: item.originLocationId,
      rowVersion: item.rowVersion,
    })),
  });
}

export interface MovementBatchItemSuccess {
  extinguisherId: string;
  assetCode: string;
  ok: true;
  movementId: string;
  assetSequence: number;
}

export interface MovementBatchItemFailure {
  extinguisherId: string;
  assetCode: string | null;
  ok: false;
  code: string;
  message: string;
}

export type MovementBatchItemResult =
  MovementBatchItemSuccess | MovementBatchItemFailure;

export interface MovementBatchOperationBody {
  batch: ReturnType<typeof toMovementBatchView>;
  results: MovementBatchItemResult[];
}

export interface MovementBatchOperationResult {
  replayed: boolean;
  body: MovementBatchOperationBody;
}

interface BatchPlan {
  asset: LockedAsset;
  origin: EndpointSnapshot;
  assetSequence: number;
  logisticsStatus: LogisticsStatus;
}

@Injectable()
export class MovementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly codeCounter: CodeCounterService,
  ) {}

  async createMovement(
    extinguisherId: string,
    dto: CreateMovementDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
    capture?: OfflineCaptureContext,
  ): Promise<MovementOperationResult> {
    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashMovement(extinguisherId, dto),
        path: `/api/v1/extinguishers/${extinguisherId}/movements`,
        resourceType: 'MOVEMENT',
      },
      async (tx) => {
        const asset = await lockAsset(tx, extinguisherId);
        assertRowVersion(asset, dto.rowVersion);

        const movedAt = parseMovedAt(dto.movedAt);
        validateMovedAt(movedAt, toPolicyState(asset));

        const destination = await resolveActiveLocation(
          tx,
          dto.destinationLocationId,
        );
        const { logisticsStatus } = validateOperationalMovement({
          type: dto.type,
          originLocationId: dto.originLocationId,
          destinationLocationId: destination.id,
          destinationLocationType: destination.type,
          asset: toPolicyState(asset),
        });
        const evidence = this.resolveOperationalEvidence(dto);
        const origin = snapshotOrigin(asset);
        const assetSequence = nextSequence(asset);
        const movementId = randomUUID();

        await tx.movement.create({
          data: {
            id: movementId,
            extinguisherId,
            assetSequence,
            movementType: dto.type,
            originKind: origin.kind,
            originLocationId: origin.locationId,
            originExternalPartyId: origin.externalPartyId,
            originLabel: origin.label,
            destinationKind: 'LOCATION',
            destinationLocationId: destination.id,
            destinationLabel: locationLabel(destination),
            movedAt,
            requestedBy: evidence.requestedBy,
            authorizedBy: evidence.authorizedBy,
            deliveredBy: evidence.deliveredBy,
            receivedBy: evidence.receivedBy,
            reason: dto.reason,
            documentRef: normalizeOptionalText(dto.documentRef),
            notes: normalizeOptionalText(dto.notes),
            captureMode: capture === undefined ? 'ONLINE' : 'OFFLINE',
            deviceId: capture?.deviceId ?? null,
            syncedAt: capture?.syncedAt ?? null,
            clientUuid: capture?.clientUuid ?? null,
            createdById: actor.id,
          },
        });

        await tx.extinguisher.update({
          where: { id: extinguisherId },
          data: {
            logisticsStatus,
            placementType: 'INTERNAL',
            currentLocationId: destination.id,
            currentExternalPartyId: null,
            currentSince: movedAt,
            rowVersion: { increment: 1 },
          },
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'MOVEMENT_CREATED',
            entityType: 'MOVEMENT',
            entityId: movementId,
            afterData: {
              extinguisherId,
              assetCode: asset.assetCode,
              type: dto.type,
              assetSequence,
              origin: origin.label,
              destination: locationLabel(destination),
              movedAt: movedAt.toISOString(),
              logisticsStatus,
              rowVersionBefore: asset.rowVersion,
              ...captureAuditData(capture),
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: movementId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await buildMovementBody(this.prisma, outcome.resourceId),
    };
  }

  /**
   * Crea una cabecera de lote y enlaza un movimiento por activo (fase 7A).
   *
   * Los activos se bloquean y validan antes de escribir. Un rechazo de negocio
   * se informa por activo y no revierte los demás (D-25); si ninguno es válido
   * no se crea cabecera. Un error técnico inesperado revierte el lote completo.
   */
  async createBatch(
    dto: CreateMovementBatchDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
  ): Promise<MovementBatchOperationResult> {
    if (
      new Set(dto.items.map((item) => item.extinguisherId)).size !==
      dto.items.length
    ) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'La selección contiene extintores repetidos.',
        { field: 'items' },
      );
    }

    const movedAt = parseMovedAt(dto.movedAt);
    const documentRef = requireText(dto.documentRef, 'documentRef');
    const notes = normalizeOptionalText(dto.notes);
    const evidence = this.resolveBatchEvidence(dto);
    let failures: MovementBatchItemFailure[] = [];

    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashMovementBatch(dto),
        path: '/api/v1/movement-batches',
        resourceType: 'MOVEMENT_BATCH',
      },
      async (tx) => {
        const destination = await resolveActiveLocation(
          tx,
          dto.destinationLocationId,
        );
        const plans: BatchPlan[] = [];
        const rejected: MovementBatchItemFailure[] = [];

        for (const item of dto.items) {
          try {
            const asset = await lockAsset(tx, item.extinguisherId);
            assertRowVersion(asset, item.rowVersion);
            validateMovedAt(movedAt, toPolicyState(asset));

            const { logisticsStatus } = validateOperationalMovement({
              type: dto.type,
              originLocationId: item.originLocationId,
              destinationLocationId: destination.id,
              destinationLocationType: destination.type,
              asset: toPolicyState(asset),
            });

            plans.push({
              asset,
              origin: snapshotOrigin(asset),
              assetSequence: nextSequence(asset),
              logisticsStatus,
            });
          } catch (error: unknown) {
            if (error instanceof ApiError) {
              rejected.push({
                extinguisherId: item.extinguisherId,
                assetCode: null,
                ok: false,
                code: error.code,
                message: error.message,
              });
              continue;
            }
            throw error;
          }
        }

        if (plans.length === 0) {
          throw ApiError.unprocessable(
            ErrorCodes.VALIDATION_ERROR,
            'Ningún extintor de la selección pudo registrarse.',
            { items: rejected },
          );
        }

        failures = rejected;

        const batchId = randomUUID();
        const batchCode = await this.codeCounter.nextCode(
          MOVEMENT_BATCH_COUNTER,
          tx,
        );

        await tx.movementBatch.create({
          data: {
            id: batchId,
            batchCode,
            movementType: dto.type,
            movedAt,
            documentRef,
            reason: dto.reason,
            notes,
            requestedBy: evidence.requestedBy,
            authorizedBy: evidence.authorizedBy,
            deliveredBy: evidence.deliveredBy,
            receivedBy: evidence.receivedBy,
            createdById: actor.id,
          },
        });

        for (const plan of plans) {
          const movementId = randomUUID();

          await tx.movement.create({
            data: {
              id: movementId,
              extinguisherId: plan.asset.id,
              assetSequence: plan.assetSequence,
              movementType: dto.type,
              originKind: plan.origin.kind,
              originLocationId: plan.origin.locationId,
              originExternalPartyId: plan.origin.externalPartyId,
              originLabel: plan.origin.label,
              destinationKind: 'LOCATION',
              destinationLocationId: destination.id,
              destinationLabel: locationLabel(destination),
              movedAt,
              requestedBy: evidence.requestedBy,
              authorizedBy: evidence.authorizedBy,
              deliveredBy: evidence.deliveredBy,
              receivedBy: evidence.receivedBy,
              reason: dto.reason,
              documentRef,
              notes,
              createdById: actor.id,
              batchId,
            },
          });

          await tx.extinguisher.update({
            where: { id: plan.asset.id },
            data: {
              logisticsStatus: plan.logisticsStatus,
              placementType: 'INTERNAL',
              currentLocationId: destination.id,
              currentExternalPartyId: null,
              currentSince: movedAt,
              rowVersion: { increment: 1 },
            },
          });

          await this.audit.record(
            {
              actorUserId: actor.id,
              actorLabel: actor.fullName,
              action: 'MOVEMENT_CREATED',
              entityType: 'MOVEMENT',
              entityId: movementId,
              afterData: {
                extinguisherId: plan.asset.id,
                assetCode: plan.asset.assetCode,
                type: dto.type,
                assetSequence: plan.assetSequence,
                origin: plan.origin.label,
                destination: locationLabel(destination),
                movedAt: movedAt.toISOString(),
                logisticsStatus: plan.logisticsStatus,
                rowVersionBefore: plan.asset.rowVersion,
                batchId,
                batchCode,
              },
              ip: context.ip ?? null,
              userAgent: context.userAgent ?? null,
              requestId: context.requestId ?? null,
            },
            tx,
          );
        }

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'MOVEMENT_BATCH_CREATED',
            entityType: 'MOVEMENT_BATCH',
            entityId: batchId,
            afterData: {
              batchCode,
              type: dto.type,
              movedAt: movedAt.toISOString(),
              documentRef,
              itemCount: plans.length,
              assetCodes: plans.map((plan) => plan.asset.assetCode),
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: batchId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await this.buildBatchBody(outcome.resourceId, dto, failures),
    };
  }

  async retire(
    extinguisherId: string,
    dto: RetireExtinguisherDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
  ): Promise<MovementOperationResult> {
    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashRetirement(extinguisherId, dto),
        path: `/api/v1/extinguishers/${extinguisherId}/retire`,
        resourceType: 'MOVEMENT',
      },
      async (tx) => {
        const asset = await lockAsset(tx, extinguisherId);
        assertRowVersion(asset, dto.rowVersion);

        const movedAt = parseMovedAt(dto.movedAt);
        validateMovedAt(movedAt, toPolicyState(asset));
        validateRetirement(toPolicyState(asset));

        const origin = snapshotOrigin(asset);
        const assetSequence = nextSequence(asset);
        const movementId = randomUUID();

        await tx.movement.create({
          data: {
            id: movementId,
            extinguisherId,
            assetSequence,
            movementType: 'BAJA',
            originKind: origin.kind,
            originLocationId: origin.locationId,
            originExternalPartyId: origin.externalPartyId,
            originLabel: origin.label,
            destinationKind: 'NONE',
            destinationLabel: 'Baja del activo',
            movedAt,
            authorizedBy: dto.authorizedBy,
            reason: dto.reason,
            documentRef: dto.documentRef,
            notes: normalizeOptionalText(dto.notes),
            createdById: actor.id,
          },
        });

        await tx.extinguisher.update({
          where: { id: extinguisherId },
          data: {
            logisticsStatus: 'DADO_DE_BAJA',
            placementType: 'NONE',
            currentLocationId: null,
            currentExternalPartyId: null,
            currentSince: movedAt,
            retiredAt: movedAt,
            retirementReason: dto.reason,
            rowVersion: { increment: 1 },
          },
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'EXTINGUISHER_RETIRED',
            entityType: 'EXTINGUISHER',
            entityId: extinguisherId,
            beforeData: {
              logisticsStatus: asset.logisticsStatus,
              placement: origin.label,
              retiredAt: asset.retiredAt?.toISOString() ?? null,
            },
            afterData: {
              assetCode: asset.assetCode,
              movementId,
              assetSequence,
              movedAt: movedAt.toISOString(),
              authorizedBy: dto.authorizedBy,
              documentRef: dto.documentRef,
              reason: dto.reason,
              rowVersionBefore: asset.rowVersion,
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: movementId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await buildMovementBody(this.prisma, outcome.resourceId),
    };
  }

  async adjust(
    extinguisherId: string,
    dto: AdjustMovementDto,
    actor: AuthenticatedUser,
    idempotencyKey: string,
    context: RequestContext,
  ): Promise<MovementOperationResult> {
    if (!actor.roles.includes('ADMIN')) {
      throw ApiError.forbidden('Solo ADMIN puede registrar ajustes.');
    }

    const outcome = await this.idempotency.run(
      {
        actorId: actor.id,
        key: idempotencyKey,
        requestHash: hashAdjustment(extinguisherId, dto),
        path: `/api/v1/extinguishers/${extinguisherId}/adjustments`,
        resourceType: 'MOVEMENT',
      },
      async (tx) => {
        const asset = await lockAsset(tx, extinguisherId);
        assertRowVersion(asset, dto.rowVersion);

        const movedAt = parseMovedAt(dto.movedAt);
        validateMovedAt(movedAt, toPolicyState(asset));

        const { target, label } = await this.resolveAdjustmentTarget(tx, dto);
        const correctsMovement = await this.resolveCorrectsMovement(
          tx,
          extinguisherId,
          dto.correctsMovementId,
        );
        const result = validateAdjustment({
          asset: toPolicyState(asset),
          target,
          correctsMovement,
        });

        const origin = snapshotOrigin(asset);
        const assetSequence = nextSequence(asset);
        const movementId = randomUUID();

        await tx.movement.create({
          data: {
            id: movementId,
            extinguisherId,
            assetSequence,
            movementType: 'AJUSTE',
            originKind: origin.kind,
            originLocationId: origin.locationId,
            originExternalPartyId: origin.externalPartyId,
            originLabel: origin.label,
            destinationKind:
              target.kind === 'INTERNAL' ? 'LOCATION' : 'EXTERNAL_PARTY',
            destinationLocationId:
              target.kind === 'INTERNAL' ? target.locationId : null,
            destinationExternalPartyId:
              target.kind === 'EXTERNAL' ? target.externalPartyId : null,
            destinationLabel: label,
            movedAt,
            authorizedBy: dto.authorizedBy,
            reason: dto.reason,
            documentRef: dto.documentRef,
            notes: normalizeOptionalText(dto.notes),
            correctsMovementId: dto.correctsMovementId ?? null,
            createdById: actor.id,
          },
        });

        await tx.extinguisher.update({
          where: { id: extinguisherId },
          data: {
            logisticsStatus: result.logisticsStatus,
            placementType: target.kind,
            currentLocationId:
              target.kind === 'INTERNAL' ? target.locationId : null,
            currentExternalPartyId:
              target.kind === 'EXTERNAL' ? target.externalPartyId : null,
            currentSince: movedAt,
            retiredAt: null,
            retirementReason: null,
            rowVersion: { increment: 1 },
          },
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'MOVEMENT_ADJUSTED',
            entityType: 'MOVEMENT',
            entityId: movementId,
            beforeData: {
              logisticsStatus: asset.logisticsStatus,
              placement: origin.label,
              retiredAt: asset.retiredAt?.toISOString() ?? null,
            },
            afterData: {
              extinguisherId,
              assetCode: asset.assetCode,
              assetSequence,
              placement: label,
              logisticsStatus: result.logisticsStatus,
              reactivates: result.reactivates,
              correctsMovementId: dto.correctsMovementId ?? null,
              authorizedBy: dto.authorizedBy,
              documentRef: dto.documentRef,
              reason: dto.reason,
              rowVersionBefore: asset.rowVersion,
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );

        return { resourceId: movementId, responseStatus: 201 };
      },
    );

    return {
      replayed: outcome.replayed,
      body: await buildMovementBody(this.prisma, outcome.resourceId),
    };
  }

  async list(query: ListMovementsQueryDto) {
    return this.listMovements(query);
  }

  async listByExtinguisher(
    extinguisherId: string,
    query: ListMovementsQueryDto,
  ) {
    const asset = await this.prisma.extinguisher.findUnique({
      where: { id: extinguisherId },
      select: { id: true },
    });
    if (asset === null) {
      throw assetNotFound();
    }
    return this.listMovements(query, extinguisherId);
  }

  async get(id: string) {
    const row = await this.prisma.movement.findUnique({
      where: { id },
      select: MOVEMENT_SELECT,
    });
    if (row === null) {
      throw ApiError.notFound('El movimiento no existe.');
    }
    return toMovementView(row);
  }

  async listBatches(query: ListMovementBatchesQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.buildBatchWhere(query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.movementBatch.findMany({
        where,
        select: MOVEMENT_BATCH_SELECT,
        orderBy: this.buildBatchOrderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.movementBatch.count({ where }),
    ]);

    return {
      data: rows.map((row) => toMovementBatchView(row)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async getBatch(id: string) {
    const batch = await this.prisma.movementBatch.findUnique({
      where: { id },
      select: MOVEMENT_BATCH_SELECT,
    });
    if (batch === null) {
      throw ApiError.notFound('El lote no existe.');
    }

    const movements = await this.prisma.movement.findMany({
      where: { batchId: id },
      select: MOVEMENT_SELECT,
      orderBy: [{ createdAt: 'asc' }, { assetSequence: 'asc' }],
    });

    return {
      batch: toMovementBatchView(batch),
      movements: movements.map((row) => toMovementView(row)),
    };
  }

  private async listMovements(
    query: ListMovementsQueryDto,
    forcedExtinguisherId?: string,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.buildWhere(query, forcedExtinguisherId);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.movement.findMany({
        where,
        select: MOVEMENT_SELECT,
        orderBy: this.buildOrderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.movement.count({ where }),
    ]);

    return {
      data: rows.map((row) => toMovementView(row)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async buildBatchBody(
    batchId: string,
    dto: CreateMovementBatchDto,
    failures: MovementBatchItemFailure[],
  ): Promise<MovementBatchOperationBody> {
    const [batch, movements] = await Promise.all([
      this.prisma.movementBatch.findUniqueOrThrow({
        where: { id: batchId },
        select: MOVEMENT_BATCH_SELECT,
      }),
      this.prisma.movement.findMany({
        where: { batchId },
        select: {
          id: true,
          extinguisherId: true,
          assetSequence: true,
          extinguisher: { select: { assetCode: true } },
        },
      }),
    ]);

    const byExtinguisher = new Map(
      movements.map((movement) => [movement.extinguisherId, movement]),
    );
    const failureByExtinguisher = new Map(
      failures.map((failure) => [failure.extinguisherId, failure]),
    );

    const results: MovementBatchItemResult[] = dto.items.map((item) => {
      const movement = byExtinguisher.get(item.extinguisherId);
      if (movement !== undefined) {
        return {
          extinguisherId: item.extinguisherId,
          assetCode: movement.extinguisher.assetCode,
          ok: true,
          movementId: movement.id,
          assetSequence: movement.assetSequence,
        };
      }

      const failure = failureByExtinguisher.get(item.extinguisherId);
      if (failure !== undefined) {
        return failure;
      }

      // Reintento idempotente: el activo no quedó enlazado y no se reaplica.
      return {
        extinguisherId: item.extinguisherId,
        assetCode: null,
        ok: false,
        code: 'BATCH_ITEM_NOT_APPLIED',
        message: 'No se registró el movimiento para este activo en este lote.',
      };
    });

    return { batch: toMovementBatchView(batch), results };
  }

  private buildBatchWhere(
    query: ListMovementBatchesQueryDto,
  ): Prisma.MovementBatchWhereInput {
    const and: Prisma.MovementBatchWhereInput[] = [];

    if (query.batchCode !== undefined) {
      and.push({
        batchCode: { contains: query.batchCode.toUpperCase() },
      });
    }
    if (query.type !== undefined) {
      and.push({ movementType: query.type });
    }
    if (query.from !== undefined || query.to !== undefined) {
      and.push({
        movedAt: {
          ...(query.from === undefined
            ? {}
            : { gte: new Date(`${query.from}T00:00:00.000Z`) }),
          ...(query.to === undefined
            ? {}
            : { lte: new Date(`${query.to}T23:59:59.999Z`) }),
        },
      });
    }

    return and.length === 0 ? {} : { AND: and };
  }

  private buildBatchOrderBy(
    sort: string | undefined,
  ): Prisma.MovementBatchOrderByWithRelationInput {
    const value = sort ?? '-movedAt';
    if (value.startsWith('-')) {
      return { [value.slice(1)]: 'desc' };
    }
    return { [value]: 'asc' };
  }

  private resolveBatchEvidence(dto: CreateMovementBatchDto): {
    requestedBy: string | null;
    authorizedBy: string | null;
    deliveredBy: string;
    receivedBy: string;
  } {
    const requestedBy =
      dto.type === 'RETORNO_ALMACEN'
        ? normalizeOptionalText(dto.requestedBy)
        : requireText(dto.requestedBy, 'requestedBy');

    return {
      requestedBy,
      authorizedBy: normalizeOptionalText(dto.authorizedBy),
      deliveredBy: requireText(dto.deliveredBy, 'deliveredBy'),
      receivedBy: requireText(dto.receivedBy, 'receivedBy'),
    };
  }

  private buildWhere(
    query: ListMovementsQueryDto,
    forcedExtinguisherId?: string,
  ): Prisma.MovementWhereInput {
    const and: Prisma.MovementWhereInput[] = [];
    const extinguisherId = forcedExtinguisherId ?? query.extinguisherId;

    if (extinguisherId !== undefined) {
      and.push({ extinguisherId });
    }
    if (query.assetCode !== undefined) {
      and.push({
        extinguisher: {
          assetCode: { contains: query.assetCode.toUpperCase() },
        },
      });
    }
    if (query.type !== undefined) {
      and.push({ movementType: query.type });
    }
    if (query.locationId !== undefined) {
      and.push({
        OR: [
          { originLocationId: query.locationId },
          { destinationLocationId: query.locationId },
        ],
      });
    }
    if (query.from !== undefined || query.to !== undefined) {
      and.push({
        movedAt: {
          ...(query.from === undefined
            ? {}
            : { gte: new Date(`${query.from}T00:00:00.000Z`) }),
          ...(query.to === undefined
            ? {}
            : { lte: new Date(`${query.to}T23:59:59.999Z`) }),
        },
      });
    }
    if (query.createdById !== undefined) {
      and.push({ createdById: query.createdById });
    }

    return and.length === 0 ? {} : { AND: and };
  }

  private buildOrderBy(
    sort: string | undefined,
  ): Prisma.MovementOrderByWithRelationInput {
    const value = sort ?? '-movedAt';
    if (value.startsWith('-')) {
      return { [value.slice(1)]: 'desc' };
    }
    return { [value]: 'asc' };
  }

  private async resolveAdjustmentTarget(
    tx: Tx,
    dto: AdjustMovementDto,
  ): Promise<{ target: PlacementTarget; label: string }> {
    if (dto.placementType === 'INTERNAL') {
      if (dto.locationId === undefined) {
        throw ApiError.unprocessable(
          ErrorCodes.VALIDATION_ERROR,
          'El ajuste a una ubicación interna exige locationId.',
          { field: 'locationId' },
        );
      }
      if (dto.externalPartyId !== undefined) {
        throw ApiError.unprocessable(
          ErrorCodes.VALIDATION_ERROR,
          'No envíes externalPartyId cuando la colocación es interna.',
          { field: 'externalPartyId' },
        );
      }

      const location = await tx.location.findUnique({
        where: { id: dto.locationId },
        select: { id: true, code: true, name: true, type: true, active: true },
      });
      if (
        location === null ||
        !location.active ||
        (location.type !== 'ALMACEN' &&
          location.type !== 'AREA' &&
          location.type !== 'TALLER')
      ) {
        throw ApiError.unprocessable(
          ErrorCodes.DESTINATION_INVALID,
          'La ubicación del ajuste debe ser un almacén, área o taller activos.',
          { field: 'locationId' },
        );
      }
      return {
        target: {
          kind: 'INTERNAL',
          locationId: location.id,
          locationType: location.type,
        },
        label: locationLabel(location),
      };
    }

    if (dto.externalPartyId === undefined) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'El ajuste a una entidad externa exige externalPartyId.',
        { field: 'externalPartyId' },
      );
    }
    if (dto.locationId !== undefined) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'No envíes locationId cuando la colocación es externa.',
        { field: 'locationId' },
      );
    }

    const party = await tx.externalParty.findUnique({
      where: { id: dto.externalPartyId },
      select: { id: true, code: true, name: true, active: true },
    });
    if (party === null || !party.active) {
      throw ApiError.unprocessable(
        ErrorCodes.DESTINATION_INVALID,
        'La entidad externa del ajuste no existe o está inactiva.',
        { field: 'externalPartyId' },
      );
    }
    return {
      target: { kind: 'EXTERNAL', externalPartyId: party.id },
      label: locationLabel(party),
    };
  }

  private async resolveCorrectsMovement(
    tx: Tx,
    extinguisherId: string,
    correctsMovementId: string | undefined,
  ): Promise<{ id: string; movementType: string } | null> {
    if (correctsMovementId === undefined) {
      return null;
    }
    const movement = await tx.movement.findUnique({
      where: { id: correctsMovementId },
      select: { id: true, extinguisherId: true, movementType: true },
    });
    if (movement === null || movement.extinguisherId !== extinguisherId) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'El movimiento corregido no existe o no pertenece a este extintor.',
        { field: 'correctsMovementId' },
      );
    }
    return { id: movement.id, movementType: movement.movementType };
  }

  private resolveOperationalEvidence(dto: CreateMovementDto): {
    requestedBy: string | null;
    authorizedBy: string | null;
    deliveredBy: string;
    receivedBy: string;
  } {
    const requestedBy =
      dto.type === 'RETORNO_ALMACEN'
        ? normalizeOptionalText(dto.requestedBy)
        : requireText(dto.requestedBy, 'requestedBy');

    return {
      requestedBy,
      authorizedBy: normalizeOptionalText(dto.authorizedBy),
      deliveredBy: requireText(dto.deliveredBy, 'deliveredBy'),
      receivedBy: requireText(dto.receivedBy, 'receivedBy'),
    };
  }
}
