import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  CodeCounterService,
  DEVICE_COUNTER,
} from '../../common/codes/code-counter.service';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import type { RequestContext } from '../auth/auth.service';
import { computeSyncWindow, toSyncWindowView } from '../sync/sync-window';
import {
  CreateDeviceDto,
  ListDevicesQueryDto,
  UpdateDeviceDto,
} from './dto/devices.dto';

const DEVICE_SELECT = {
  id: true,
  code: true,
  label: true,
  assignedUserId: true,
  lastSyncAt: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  assignedUser: {
    select: { id: true, fullName: true, email: true },
  },
} satisfies Prisma.DeviceSelect;

export const DEVICE_SYNC_SELECT = {
  id: true,
  code: true,
  label: true,
  assignedUserId: true,
  lastSyncAt: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DeviceSelect;

export type DeviceRow = Prisma.DeviceGetPayload<{
  select: typeof DEVICE_SELECT;
}>;

export type DeviceSyncRow = Prisma.DeviceGetPayload<{
  select: typeof DEVICE_SYNC_SELECT;
}>;

export function toDeviceView(row: DeviceRow, now: Date) {
  const window = computeSyncWindow({
    lastSyncAt: row.lastSyncAt,
    createdAt: row.createdAt,
    now,
  });

  return {
    id: row.id,
    code: row.code,
    label: row.label,
    active: row.active,
    assignedUser: row.assignedUser,
    lastSyncAt: row.lastSyncAt === null ? null : row.lastSyncAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    syncWindow: toSyncWindowView(window),
  };
}

export function toSyncDeviceView(row: DeviceSyncRow, now: Date) {
  const window = computeSyncWindow({
    lastSyncAt: row.lastSyncAt,
    createdAt: row.createdAt,
    now,
  });

  return {
    id: row.id,
    code: row.code,
    label: row.label,
    active: row.active,
    lastSyncAt: row.lastSyncAt === null ? null : row.lastSyncAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    syncWindow: toSyncWindowView(window),
  };
}

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly codeCounter: CodeCounterService,
  ) {}

  async list(query: ListDevicesQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.DeviceWhereInput = {};

    if (query.active !== undefined) {
      where.active = query.active === 'true';
    }
    if (query.search !== undefined && query.search !== '') {
      where.OR = [
        { code: { contains: query.search } },
        { label: { contains: query.search } },
        { assignedUser: { is: { fullName: { contains: query.search } } } },
        { assignedUser: { is: { email: { contains: query.search } } } },
      ];
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.device.findMany({
        where,
        select: DEVICE_SELECT,
        orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.device.count({ where }),
    ]);

    const now = new Date();
    return {
      data: rows.map((row) => toDeviceView(row, now)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async get(id: string) {
    const row = await this.prisma.device.findUnique({
      where: { id },
      select: DEVICE_SELECT,
    });
    if (row === null) {
      throw ApiError.notFound('El dispositivo no existe.');
    }
    return toDeviceView(row, new Date());
  }

  async mine(actor: AuthenticatedUser) {
    const rows = await this.prisma.device.findMany({
      where: { assignedUserId: actor.id },
      select: DEVICE_SELECT,
      orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
    });
    const now = new Date();
    return { data: rows.map((row) => toDeviceView(row, now)) };
  }

  async create(
    dto: CreateDeviceDto,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    await this.assertAssignableUser(dto.assignedUserId);

    const id = await this.prisma.$transaction(async (tx) => {
      const code = await this.codeCounter.nextCode(DEVICE_COUNTER, tx);
      const created = await tx.device.create({
        data: {
          id: randomUUID(),
          code,
          label: dto.label,
          assignedUserId: dto.assignedUserId,
        },
        select: { id: true, code: true, label: true, assignedUserId: true },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorLabel: actor.fullName,
          action: 'DEVICE_CREATED',
          entityType: 'DEVICE',
          entityId: created.id,
          afterData: {
            code: created.code,
            label: created.label,
            assignedUserId: created.assignedUserId,
          },
          ip: context.ip ?? null,
          userAgent: context.userAgent ?? null,
          requestId: context.requestId ?? null,
        },
        tx,
      );

      return created.id;
    });

    return this.get(id);
  }

  async update(
    id: string,
    dto: UpdateDeviceDto,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    const existing = await this.prisma.device.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        label: true,
        assignedUserId: true,
        active: true,
      },
    });
    if (existing === null) {
      throw ApiError.notFound('El dispositivo no existe.');
    }

    if (
      dto.assignedUserId !== undefined &&
      dto.assignedUserId !== existing.assignedUserId
    ) {
      await this.assertAssignableUser(dto.assignedUserId);
    }

    const data: Prisma.DeviceUpdateInput = {};
    if (dto.label !== undefined) {
      data.label = dto.label;
    }
    if (
      dto.assignedUserId !== undefined &&
      dto.assignedUserId !== existing.assignedUserId
    ) {
      data.assignedUser = { connect: { id: dto.assignedUserId } };
    }
    if (dto.active !== undefined && dto.active !== existing.active) {
      data.active = dto.active;
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.device.update({ where: { id }, data });
        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'DEVICE_UPDATED',
            entityType: 'DEVICE',
            entityId: id,
            beforeData: {
              code: existing.code,
              label: existing.label,
              assignedUserId: existing.assignedUserId,
              active: existing.active,
            },
            afterData: {
              code: existing.code,
              label: dto.label ?? existing.label,
              assignedUserId: dto.assignedUserId ?? existing.assignedUserId,
              active: dto.active ?? existing.active,
            },
            ip: context.ip ?? null,
            userAgent: context.userAgent ?? null,
            requestId: context.requestId ?? null,
          },
          tx,
        );
      });
    }

    return this.get(id);
  }

  /**
   * Devuelve el dispositivo que el actor puede usar para sincronizar.
   * Un usuario sin `devices.manage` solo ve sus propios dispositivos; se
   * responde 404 para no revelar la existencia de dispositivos ajenos.
   */
  async getForSync(
    deviceId: string,
    actor: AuthenticatedUser,
  ): Promise<DeviceSyncRow> {
    const device = await this.prisma.device.findUnique({
      where: { id: deviceId },
      select: DEVICE_SYNC_SELECT,
    });
    if (device === null) {
      throw ApiError.notFound('El dispositivo no existe.');
    }

    const canManage = actor.permissions.includes('devices.manage');
    if (device.assignedUserId !== actor.id && !canManage) {
      throw ApiError.notFound('El dispositivo no existe.');
    }

    return device;
  }

  async markSynced(deviceId: string, at: Date): Promise<DeviceSyncRow> {
    return this.prisma.device.update({
      where: { id: deviceId },
      data: { lastSyncAt: at },
      select: DEVICE_SYNC_SELECT,
    });
  }

  private async assertAssignableUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { active: true },
    });
    if (user === null || !user.active) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'El usuario asignado no existe o está inactivo.',
        { field: 'assignedUserId' },
      );
    }
  }
}
