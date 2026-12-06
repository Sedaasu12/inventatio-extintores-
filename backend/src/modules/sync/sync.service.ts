import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes, type ErrorCode } from '../../common/errors/error-codes';
import type { OfflineCaptureContext } from '../../common/offline/capture-context';
import { parseInstant } from '../../common/time/instant';
import { PrismaService } from '../../prisma/prisma.service';
import type { RequestContext } from '../auth/auth.service';
import {
  DevicesService,
  type DeviceSyncRow,
  toSyncDeviceView,
} from '../devices/devices.service';
import { CreateInspectionDto } from '../inspections/dto/inspection.dto';
import {
  InspectionsService,
  hashInspection,
} from '../inspections/inspections.service';
import {
  ReturnFromMaintenanceDto,
  SendToMaintenanceDto,
} from '../maintenance/dto/maintenance.dto';
import {
  MaintenanceService,
  hashReturn,
  hashSend,
} from '../maintenance/maintenance.service';
import { CreateMovementDto } from '../movements/dto/movements.dto';
import { MovementsService, hashMovement } from '../movements/movements.service';
import {
  SubmitDraftsDto,
  type SyncDraftDto,
  type SyncDraftKind,
} from './dto/sync.dto';
import { computeSyncWindow, toSyncWindowView } from './sync-window';

const SYNC_LOCATION_SELECT = {
  id: true,
  code: true,
  name: true,
  type: true,
  parentId: true,
  active: true,
  updatedAt: true,
} satisfies Prisma.LocationSelect;

const SYNC_TYPE_SELECT = {
  id: true,
  code: true,
  name: true,
  agent: true,
  nominalCapacity: true,
  capacityUnit: true,
  usefulLifeYears: true,
  active: true,
} satisfies Prisma.ExtinguisherTypeSelect;

const SYNC_PARTY_SELECT = {
  id: true,
  code: true,
  name: true,
  partyType: true,
  active: true,
} satisfies Prisma.ExternalPartySelect;

const SYNC_EXTINGUISHER_SELECT = {
  id: true,
  assetCode: true,
  serialNumber: true,
  typeId: true,
  brand: true,
  model: true,
  capacityValue: true,
  capacityUnit: true,
  logisticsStatus: true,
  technicalCondition: true,
  placementType: true,
  currentLocationId: true,
  currentExternalPartyId: true,
  currentSince: true,
  retiredAt: true,
  rowVersion: true,
  updatedAt: true,
  type: {
    select: {
      id: true,
      code: true,
      name: true,
      agent: true,
      nominalCapacity: true,
      capacityUnit: true,
    },
  },
  currentLocation: {
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      parentId: true,
    },
  },
  currentExternalParty: {
    select: { id: true, code: true, name: true },
  },
} satisfies Prisma.ExtinguisherSelect;

type SyncExtinguisherRow = Prisma.ExtinguisherGetPayload<{
  select: typeof SYNC_EXTINGUISHER_SELECT;
}>;

function iso(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

function toSyncExtinguisherView(row: SyncExtinguisherRow) {
  return {
    id: row.id,
    assetCode: row.assetCode,
    serialNumber: row.serialNumber,
    type: {
      id: row.type.id,
      code: row.type.code,
      name: row.type.name,
      agent: row.type.agent,
      nominalCapacity: row.type.nominalCapacity.toFixed(2),
      capacityUnit: row.type.capacityUnit,
    },
    brand: row.brand,
    model: row.model,
    capacityValue: row.capacityValue.toFixed(2),
    capacityUnit: row.capacityUnit,
    logisticsStatus: row.logisticsStatus,
    technicalCondition: row.technicalCondition,
    placementType: row.placementType,
    currentLocation:
      row.currentLocation === null
        ? null
        : {
            id: row.currentLocation.id,
            code: row.currentLocation.code,
            name: row.currentLocation.name,
            type: row.currentLocation.type,
            parentId: row.currentLocation.parentId,
          },
    currentExternalParty: row.currentExternalParty,
    currentSince: iso(row.currentSince),
    retiredAt: iso(row.retiredAt),
    rowVersion: row.rowVersion,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const SENSITIVE_KINDS = new Set<SyncDraftKind>([
  'CONDITION_CHANGE',
  'RETIRE',
  'ADJUSTMENT',
]);

const SENSITIVE_MOVEMENT_TYPES = new Set(['BAJA', 'AJUSTE']);

const DRAFT_CODES = {
  ORIGIN_MISMATCH: 'ORIGIN_MISMATCH',
  PERMISSION_REVOKED: 'PERMISSION_REVOKED',
  RULE_VIOLATION: 'RULE_VIOLATION',
  DEVICE_INACTIVE: 'DEVICE_INACTIVE',
  SYNC_WINDOW_EXPIRED: 'SYNC_WINDOW_EXPIRED',
  OFFLINE_NOT_ALLOWED: 'OFFLINE_NOT_ALLOWED',
  DUPLICATE: 'DUPLICATE',
} as const;

export type SyncDraftCode = (typeof DRAFT_CODES)[keyof typeof DRAFT_CODES];

export interface SyncDraftResult {
  clientUuid: string;
  status: 'CONFIRMED' | 'REJECTED' | 'DUPLICATE';
  code?: SyncDraftCode;
  message?: string;
  resourceType?: 'MOVEMENT' | 'INSPECTION' | 'MAINTENANCE_ORDER';
  resourceId?: string;
}

interface ExistingDraft {
  resourceType: 'MOVEMENT' | 'INSPECTION' | 'MAINTENANCE_ORDER';
  resourceId: string;
  createdById: string;
  movementType: string | null;
}

function draftRejected(
  draft: SyncDraftDto,
  code: SyncDraftCode,
  message: string,
): SyncDraftResult {
  return {
    clientUuid: draft.clientUuid,
    status: 'REJECTED',
    code,
    message,
  };
}

function summarize(results: SyncDraftResult[]) {
  return {
    confirmed: results.filter((result) => result.status === 'CONFIRMED').length,
    rejected: results.filter((result) => result.status === 'REJECTED').length,
    duplicate: results.filter((result) => result.status === 'DUPLICATE').length,
  };
}

async function parseDraftPayload<T extends object>(
  draft: SyncDraftDto,
  cls: new () => T,
): Promise<T> {
  if (draft.payload === undefined) {
    throw ApiError.unprocessable(
      ErrorCodes.VALIDATION_ERROR,
      'El borrador no incluye un payload.',
      { clientUuid: draft.clientUuid },
    );
  }

  const instance = plainToInstance(cls, draft.payload);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    throw ApiError.unprocessable(
      ErrorCodes.VALIDATION_ERROR,
      'El payload del borrador no es válido.',
      { clientUuid: draft.clientUuid },
    );
  }
  return instance;
}

@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly devices: DevicesService,
    private readonly movements: MovementsService,
    private readonly inspections: InspectionsService,
    private readonly maintenance: MaintenanceService,
  ) {}

  /**
   * Descarga el alcance de lectura del usuario. Actualiza `lastSyncAt` solo
   * después de validar dispositivo y ventana y de leer los datos.
   */
  async getScope(deviceId: string, actor: AuthenticatedUser) {
    const device = await this.devices.getForSync(deviceId, actor);
    this.assertDeviceActive(device);

    const now = new Date();
    const currentWindow = computeSyncWindow({
      lastSyncAt: device.lastSyncAt,
      createdAt: device.createdAt,
      now,
    });
    if (!currentWindow.withinWindow) {
      throw ApiError.conflict(
        ErrorCodes.SYNC_WINDOW_EXPIRED,
        'El dispositivo superó la ventana de sincronización de 7 días.',
      );
    }

    const canReadCatalogs = actor.permissions.includes('catalogs.read');
    const { locations, types, parties, extinguishers } =
      await this.prisma.$transaction(async (tx) => {
        const locations = await tx.location.findMany({
          select: SYNC_LOCATION_SELECT,
          orderBy: [{ type: 'asc' }, { name: 'asc' }],
        });
        const types = canReadCatalogs
          ? await tx.extinguisherType.findMany({
              select: SYNC_TYPE_SELECT,
              orderBy: { code: 'asc' },
            })
          : [];
        const parties = canReadCatalogs
          ? await tx.externalParty.findMany({
              where: { active: true },
              select: SYNC_PARTY_SELECT,
              orderBy: { name: 'asc' },
            })
          : [];
        const extinguishers = await tx.extinguisher.findMany({
          select: SYNC_EXTINGUISHER_SELECT,
          orderBy: { assetCode: 'asc' },
        });

        return { locations, types, parties, extinguishers };
      });

    const syncedAt = new Date();
    const syncedDevice = await this.devices.markSynced(device.id, syncedAt);
    const syncedWindow = computeSyncWindow({
      lastSyncAt: syncedAt,
      createdAt: device.createdAt,
      now: syncedAt,
    });

    return {
      serverTime: syncedAt.toISOString(),
      user: {
        id: actor.id,
        email: actor.email,
        fullName: actor.fullName,
        roles: actor.roles,
        permissions: actor.permissions,
      },
      device: toSyncDeviceView(syncedDevice, syncedAt),
      syncWindow: toSyncWindowView(syncedWindow),
      locations,
      extinguisherTypes: types,
      externalParties: parties,
      extinguishers: extinguishers.map(toSyncExtinguisherView),
    };
  }

  async getStatus(deviceId: string, actor: AuthenticatedUser) {
    const device = await this.devices.getForSync(deviceId, actor);
    const now = new Date();
    const window = computeSyncWindow({
      lastSyncAt: device.lastSyncAt,
      createdAt: device.createdAt,
      now,
    });

    return {
      serverTime: now.toISOString(),
      device: toSyncDeviceView(device, now),
      syncWindow: toSyncWindowView(window),
      canSync: device.active && window.withinWindow,
    };
  }

  /**
   * Confirma un lote de borradores. Cada ítem se procesa en su propia
   * transacción (la de los servicios de movimientos/inspecciones); un rechazo
   * no revierte los demás. Los kinds sensibles se rechazan antes de escribir.
   */
  async submitDrafts(
    dto: SubmitDraftsDto,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    const device = await this.devices.getForSync(dto.deviceId, actor);
    this.assertNoSensitiveDrafts(dto.drafts);

    const syncedAt = new Date();
    if (!device.active) {
      return this.batchRejected(
        dto.drafts,
        device,
        syncedAt,
        DRAFT_CODES.DEVICE_INACTIVE,
        'El dispositivo está inactivo; contacta a un administrador.',
      );
    }

    const currentWindow = computeSyncWindow({
      lastSyncAt: device.lastSyncAt,
      createdAt: device.createdAt,
      now: syncedAt,
    });
    if (!currentWindow.withinWindow) {
      return this.batchRejected(
        dto.drafts,
        device,
        syncedAt,
        DRAFT_CODES.SYNC_WINDOW_EXPIRED,
        'El dispositivo superó la ventana de sincronización de 7 días.',
      );
    }

    const results: SyncDraftResult[] = [];
    for (const draft of dto.drafts) {
      results.push(
        await this.processDraft(draft, device, actor, context, syncedAt),
      );
    }

    const syncedDevice = await this.devices.markSynced(device.id, syncedAt);
    const syncedWindow = computeSyncWindow({
      lastSyncAt: syncedAt,
      createdAt: device.createdAt,
      now: syncedAt,
    });

    return {
      serverTime: syncedAt.toISOString(),
      device: toSyncDeviceView(syncedDevice, syncedAt),
      syncWindow: toSyncWindowView(syncedWindow),
      results,
      summary: summarize(results),
    };
  }

  private async processDraft(
    draft: SyncDraftDto,
    device: DeviceSyncRow,
    actor: AuthenticatedUser,
    context: RequestContext,
    syncedAt: Date,
  ): Promise<SyncDraftResult> {
    const existing = await this.findExistingClientUuid(draft.clientUuid);
    if (existing !== null) {
      const canSeeExisting =
        existing.createdById === actor.id ||
        actor.permissions.includes('devices.manage');
      if (!canSeeExisting) {
        return draftRejected(
          draft,
          DRAFT_CODES.RULE_VIOLATION,
          'El identificador del borrador ya fue utilizado.',
        );
      }

      const sameDraft = await this.isSameDraft(draft, existing);
      if (sameDraft === false) {
        return draftRejected(
          draft,
          DRAFT_CODES.RULE_VIOLATION,
          'El identificador del borrador ya fue utilizado con datos distintos.',
        );
      }

      return {
        clientUuid: draft.clientUuid,
        status: 'DUPLICATE',
        code: DRAFT_CODES.DUPLICATE,
        resourceType: existing.resourceType,
        resourceId: existing.resourceId,
      };
    }

    try {
      if (draft.kind === 'MOVEMENT') {
        return await this.processMovementDraft(
          draft,
          device,
          actor,
          context,
          syncedAt,
        );
      }
      if (draft.kind === 'INSPECTION') {
        return await this.processInspectionDraft(
          draft,
          device,
          actor,
          context,
          syncedAt,
        );
      }
      if (draft.kind === 'MAINTENANCE_SEND') {
        return await this.processMaintenanceSendDraft(
          draft,
          device,
          actor,
          context,
          syncedAt,
        );
      }
      if (draft.kind === 'MAINTENANCE_RETURN') {
        return await this.processMaintenanceReturnDraft(
          draft,
          device,
          actor,
          context,
          syncedAt,
        );
      }
      return draftRejected(
        draft,
        DRAFT_CODES.OFFLINE_NOT_ALLOWED,
        'Esta operación no se permite sin conexión.',
      );
    } catch (error) {
      return this.toRejectedResult(draft, error);
    }
  }

  private async processMovementDraft(
    draft: SyncDraftDto,
    device: DeviceSyncRow,
    actor: AuthenticatedUser,
    context: RequestContext,
    syncedAt: Date,
  ): Promise<SyncDraftResult> {
    if (!actor.permissions.includes('movements.create')) {
      return draftRejected(
        draft,
        DRAFT_CODES.PERMISSION_REVOKED,
        'El permiso para registrar movimientos fue revocado.',
      );
    }
    if (draft.extinguisherId === undefined) {
      return draftRejected(
        draft,
        DRAFT_CODES.RULE_VIOLATION,
        'El borrador no indica el extintor.',
      );
    }

    const payload = await parseDraftPayload(draft, CreateMovementDto);
    const result = await this.movements.createMovement(
      draft.extinguisherId,
      payload,
      actor,
      `sync:${draft.clientUuid}`,
      context,
      this.toCapture(draft, device.id, syncedAt),
    );

    return {
      clientUuid: draft.clientUuid,
      status: result.replayed ? 'DUPLICATE' : 'CONFIRMED',
      ...(result.replayed ? { code: DRAFT_CODES.DUPLICATE } : {}),
      resourceType: 'MOVEMENT',
      resourceId: result.body.movement.id,
    };
  }

  private async processInspectionDraft(
    draft: SyncDraftDto,
    device: DeviceSyncRow,
    actor: AuthenticatedUser,
    context: RequestContext,
    syncedAt: Date,
  ): Promise<SyncDraftResult> {
    if (!actor.permissions.includes('inspections.create')) {
      return draftRejected(
        draft,
        DRAFT_CODES.PERMISSION_REVOKED,
        'El permiso para registrar inspecciones fue revocado.',
      );
    }
    if (draft.extinguisherId === undefined) {
      return draftRejected(
        draft,
        DRAFT_CODES.RULE_VIOLATION,
        'El borrador no indica el extintor.',
      );
    }

    const payload = await parseDraftPayload(draft, CreateInspectionDto);
    const result = await this.inspections.create(
      draft.extinguisherId,
      payload,
      actor,
      `sync:${draft.clientUuid}`,
      context,
      this.toCapture(draft, device.id, syncedAt),
    );

    return {
      clientUuid: draft.clientUuid,
      status: result.replayed ? 'DUPLICATE' : 'CONFIRMED',
      ...(result.replayed ? { code: DRAFT_CODES.DUPLICATE } : {}),
      resourceType: 'INSPECTION',
      resourceId: result.body.inspection.id,
    };
  }

  private async processMaintenanceSendDraft(
    draft: SyncDraftDto,
    device: DeviceSyncRow,
    actor: AuthenticatedUser,
    context: RequestContext,
    syncedAt: Date,
  ): Promise<SyncDraftResult> {
    if (!actor.permissions.includes('maintenance.manage')) {
      return draftRejected(
        draft,
        DRAFT_CODES.PERMISSION_REVOKED,
        'El permiso para gestionar mantenimientos fue revocado.',
      );
    }
    if (draft.extinguisherId === undefined) {
      return draftRejected(
        draft,
        DRAFT_CODES.RULE_VIOLATION,
        'El borrador no indica el extintor.',
      );
    }

    const payload = await parseDraftPayload(draft, SendToMaintenanceDto);
    const result = await this.maintenance.sendToMaintenance(
      draft.extinguisherId,
      payload,
      actor,
      `sync:${draft.clientUuid}`,
      context,
      this.toCapture(draft, device.id, syncedAt),
    );

    return {
      clientUuid: draft.clientUuid,
      status: result.replayed ? 'DUPLICATE' : 'CONFIRMED',
      ...(result.replayed ? { code: DRAFT_CODES.DUPLICATE } : {}),
      resourceType: 'MAINTENANCE_ORDER',
      resourceId: result.body.maintenanceOrder.id,
    };
  }

  private async processMaintenanceReturnDraft(
    draft: SyncDraftDto,
    device: DeviceSyncRow,
    actor: AuthenticatedUser,
    context: RequestContext,
    syncedAt: Date,
  ): Promise<SyncDraftResult> {
    if (!actor.permissions.includes('maintenance.manage')) {
      return draftRejected(
        draft,
        DRAFT_CODES.PERMISSION_REVOKED,
        'El permiso para gestionar mantenimientos fue revocado.',
      );
    }
    if (draft.orderId === undefined) {
      return draftRejected(
        draft,
        DRAFT_CODES.RULE_VIOLATION,
        'El borrador no indica la orden de mantenimiento.',
      );
    }

    const payload = await parseDraftPayload(draft, ReturnFromMaintenanceDto);
    const result = await this.maintenance.returnFromMaintenance(
      draft.orderId,
      payload,
      actor,
      `sync:${draft.clientUuid}`,
      context,
      this.toCapture(draft, device.id, syncedAt),
    );

    return {
      clientUuid: draft.clientUuid,
      status: result.replayed ? 'DUPLICATE' : 'CONFIRMED',
      ...(result.replayed ? { code: DRAFT_CODES.DUPLICATE } : {}),
      resourceType: 'MAINTENANCE_ORDER',
      resourceId: result.body.maintenanceOrder.id,
    };
  }

  private toCapture(
    draft: SyncDraftDto,
    deviceId: string,
    syncedAt: Date,
  ): OfflineCaptureContext {
    return {
      deviceId,
      syncedAt,
      clientUuid: draft.clientUuid,
      clientClockAt:
        draft.clientClockAt === undefined
          ? null
          : parseInstant(draft.clientClockAt, 'clientClockAt'),
    };
  }

  private async findExistingClientUuid(
    clientUuid: string,
  ): Promise<ExistingDraft | null> {
    const [movement, inspection] = await this.prisma.$transaction([
      this.prisma.movement.findUnique({
        where: { clientUuid },
        select: { id: true, createdById: true, movementType: true },
      }),
      this.prisma.inspection.findUnique({
        where: { clientUuid },
        select: { id: true, createdById: true },
      }),
    ]);

    if (movement !== null) {
      const isMaintenance =
        movement.movementType === 'ENVIO_MANTENIMIENTO' ||
        movement.movementType === 'RETORNO_MANTENIMIENTO';
      if (isMaintenance) {
        const order = await this.prisma.maintenanceOrder.findFirst({
          where: {
            OR: [
              { sentMovementId: movement.id },
              { returnMovementId: movement.id },
            ],
          },
          select: { id: true },
        });
        if (order !== null) {
          return {
            resourceType: 'MAINTENANCE_ORDER',
            resourceId: order.id,
            createdById: movement.createdById,
            movementType: movement.movementType,
          };
        }
      }

      return {
        resourceType: 'MOVEMENT',
        resourceId: movement.id,
        createdById: movement.createdById,
        movementType: movement.movementType,
      };
    }
    if (inspection !== null) {
      return {
        resourceType: 'INSPECTION',
        resourceId: inspection.id,
        createdById: inspection.createdById,
        movementType: null,
      };
    }
    return null;
  }

  /**
   * S-11-6: un `clientUuid` repetido es `DUPLICATE` cuando el payload coincide.
   * Si el registro idempotente demuestra que los datos cambiaron, se rechaza.
   * Cuando ya no existe el registro (por ejemplo, expiró) se conserva el
   * comportamiento de duplicado para no reescribir un hecho ya confirmado.
   */
  private async isSameDraft(
    draft: SyncDraftDto,
    existing: ExistingDraft,
  ): Promise<boolean | null> {
    if (!this.draftMatchesExisting(draft, existing)) {
      return false;
    }
    if (draft.payload === undefined) {
      return null;
    }

    const record = await this.prisma.idempotencyRecord.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: existing.createdById,
          idempotencyKey: `sync:${draft.clientUuid}`,
        },
      },
      select: { requestHash: true },
    });
    if (record === null) {
      return null;
    }

    let expected: string | null = null;
    try {
      expected = this.computeDraftHash(draft);
    } catch {
      expected = null;
    }
    return expected !== null && record.requestHash === expected;
  }

  private draftMatchesExisting(
    draft: SyncDraftDto,
    existing: ExistingDraft,
  ): boolean {
    switch (draft.kind) {
      case 'INSPECTION':
        return existing.resourceType === 'INSPECTION';
      case 'MOVEMENT':
        return (
          existing.resourceType === 'MOVEMENT' &&
          existing.movementType !== 'ENVIO_MANTENIMIENTO' &&
          existing.movementType !== 'RETORNO_MANTENIMIENTO'
        );
      case 'MAINTENANCE_SEND':
        return existing.movementType === 'ENVIO_MANTENIMIENTO';
      case 'MAINTENANCE_RETURN':
        return existing.movementType === 'RETORNO_MANTENIMIENTO';
      default:
        return false;
    }
  }

  private computeDraftHash(draft: SyncDraftDto): string | null {
    if (draft.payload === undefined) {
      return null;
    }

    if (draft.kind === 'MOVEMENT' && draft.extinguisherId !== undefined) {
      const payload = plainToInstance(CreateMovementDto, draft.payload);
      return hashMovement(draft.extinguisherId, payload);
    }
    if (draft.kind === 'INSPECTION' && draft.extinguisherId !== undefined) {
      const payload = plainToInstance(CreateInspectionDto, draft.payload);
      return hashInspection(draft.extinguisherId, payload);
    }
    if (
      draft.kind === 'MAINTENANCE_SEND' &&
      draft.extinguisherId !== undefined
    ) {
      const payload = plainToInstance(SendToMaintenanceDto, draft.payload);
      return hashSend(draft.extinguisherId, payload);
    }
    if (draft.kind === 'MAINTENANCE_RETURN' && draft.orderId !== undefined) {
      const payload = plainToInstance(ReturnFromMaintenanceDto, draft.payload);
      return hashReturn(draft.orderId, payload);
    }
    return null;
  }

  private assertNoSensitiveDrafts(drafts: SyncDraftDto[]): void {
    for (const draft of drafts) {
      if (SENSITIVE_KINDS.has(draft.kind)) {
        throw ApiError.unprocessable(
          ErrorCodes.OFFLINE_NOT_ALLOWED,
          'Esta operación no se permite sin conexión.',
          { clientUuid: draft.clientUuid, kind: draft.kind },
        );
      }

      if (draft.kind === 'MOVEMENT' && draft.payload !== undefined) {
        const type = draft.payload['type'];
        if (typeof type === 'string' && SENSITIVE_MOVEMENT_TYPES.has(type)) {
          throw ApiError.unprocessable(
            ErrorCodes.OFFLINE_NOT_ALLOWED,
            'Esta operación no se permite sin conexión.',
            { clientUuid: draft.clientUuid, type },
          );
        }
        if (draft.payload['technicalCondition'] !== undefined) {
          throw ApiError.unprocessable(
            ErrorCodes.OFFLINE_NOT_ALLOWED,
            'El cambio de condición no se permite sin conexión.',
            { clientUuid: draft.clientUuid },
          );
        }
      }
    }
  }

  private batchRejected(
    drafts: SyncDraftDto[],
    device: DeviceSyncRow,
    serverTime: Date,
    code: SyncDraftCode,
    message: string,
  ) {
    const window = computeSyncWindow({
      lastSyncAt: device.lastSyncAt,
      createdAt: device.createdAt,
      now: serverTime,
    });
    const results = drafts.map((draft) => draftRejected(draft, code, message));

    return {
      serverTime: serverTime.toISOString(),
      device: toSyncDeviceView(device, serverTime),
      syncWindow: toSyncWindowView(window),
      results,
      summary: summarize(results),
    };
  }

  private toRejectedResult(
    draft: SyncDraftDto,
    error: unknown,
  ): SyncDraftResult {
    if (error instanceof ApiError) {
      return draftRejected(draft, this.mapErrorCode(error.code), error.message);
    }
    return draftRejected(
      draft,
      DRAFT_CODES.RULE_VIOLATION,
      'El borrador no cumple las reglas vigentes.',
    );
  }

  private mapErrorCode(code: ErrorCode): SyncDraftCode {
    switch (code) {
      case ErrorCodes.ORIGIN_MISMATCH:
        return DRAFT_CODES.ORIGIN_MISMATCH;
      case ErrorCodes.FORBIDDEN:
        return DRAFT_CODES.PERMISSION_REVOKED;
      case ErrorCodes.DEVICE_INACTIVE:
        return DRAFT_CODES.DEVICE_INACTIVE;
      case ErrorCodes.SYNC_WINDOW_EXPIRED:
        return DRAFT_CODES.SYNC_WINDOW_EXPIRED;
      case ErrorCodes.OFFLINE_NOT_ALLOWED:
        return DRAFT_CODES.OFFLINE_NOT_ALLOWED;
      default:
        return DRAFT_CODES.RULE_VIOLATION;
    }
  }

  private assertDeviceActive(device: DeviceSyncRow): void {
    if (!device.active) {
      throw ApiError.conflict(
        ErrorCodes.DEVICE_INACTIVE,
        'El dispositivo está inactivo; contacta a un administrador.',
      );
    }
  }
}
