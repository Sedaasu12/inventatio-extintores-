import { Injectable } from '@nestjs/common';
import { AttachmentEntityType, AttachmentStatus, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { ApiError } from '../../common/errors/api-error';
import { ErrorCodes } from '../../common/errors/error-codes';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../auth/auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_ENTITY,
  detectAttachmentType,
  decodeUploadFileName,
  isAllowedSize,
  sanitizeAttachmentFileName,
} from './attachment-policy';
import { AttachmentStorageService } from './attachment-storage.service';

const attachmentInclude = {
  uploadedBy: { select: { id: true, fullName: true } },
  voidedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AttachmentInclude;

type AttachmentRow = Prisma.AttachmentGetPayload<{
  include: typeof attachmentInclude;
}>;

export interface AttachmentView {
  id: string;
  entityType: AttachmentEntityType;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  status: AttachmentStatus;
  uploadedBy: { id: string; fullName: string };
  uploadedAt: Date;
  voidedBy: { id: string; fullName: string } | null;
  voidedAt: Date | null;
  voidReason: string | null;
}

export interface AttachmentDownload {
  attachment: AttachmentView;
  stream: ReadStream;
}

/**
 * Adjuntos de servicios de mantenimiento, inspecciones y movimientos (fases 3A
 * y 4A).
 *
 * - El archivo se valida por firma binaria, no por extensión ni MIME declarado.
 * - Se escribe primero en disco y luego se confirma la fila en una transacción
 *   con auditoría; si la BD falla, se limpia el archivo recién escrito.
 * - Anular cambia el estado y conserva el archivo: no hay borrado físico.
 */
@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: AttachmentStorageService,
  ) {}

  async list(
    entityType: AttachmentEntityType,
    entityId: string,
  ): Promise<AttachmentView[]> {
    await this.assertEntityExists(entityType, entityId);
    const rows = await this.prisma.attachment.findMany({
      where: { entityType, entityId },
      include: attachmentInclude,
      orderBy: { uploadedAt: 'desc' },
    });
    return rows.map((row) => this.toView(row));
  }

  async upload(
    entityType: AttachmentEntityType,
    entityId: string,
    file: Express.Multer.File | undefined,
    actor: AuthenticatedUser,
    context: RequestContext,
  ): Promise<AttachmentView> {
    if (file === undefined || file.buffer.length === 0) {
      throw ApiError.unprocessable(
        ErrorCodes.VALIDATION_ERROR,
        'Selecciona un archivo para adjuntar.',
        { field: 'file' },
      );
    }

    await this.assertEntityExists(entityType, entityId);

    const sizeBytes = file.buffer.length;
    if (!isAllowedSize(sizeBytes)) {
      throw ApiError.unprocessable(
        ErrorCodes.ATTACHMENT_TOO_LARGE,
        `El archivo supera el máximo de ${Math.floor(
          ATTACHMENT_MAX_BYTES / (1024 * 1024),
        )} MB o está vacío.`,
        { field: 'file', maxBytes: ATTACHMENT_MAX_BYTES },
      );
    }

    const detected = detectAttachmentType(file.buffer);
    if (detected === null) {
      throw ApiError.unprocessable(
        ErrorCodes.ATTACHMENT_TYPE_INVALID,
        'Solo se admiten archivos PDF, JPG o PNG.',
        { field: 'file' },
      );
    }

    const activeCount = await this.prisma.attachment.count({
      where: { entityType, entityId, status: AttachmentStatus.ACTIVE },
    });
    if (activeCount >= ATTACHMENT_MAX_PER_ENTITY) {
      throw ApiError.conflict(
        ErrorCodes.ATTACHMENT_LIMIT_REACHED,
        `Este registro ya tiene ${ATTACHMENT_MAX_PER_ENTITY} adjuntos activos.`,
        { max: ATTACHMENT_MAX_PER_ENTITY },
      );
    }

    const checksumSha256 = createHash('sha256')
      .update(file.buffer)
      .digest('hex');
    const duplicate = await this.prisma.attachment.findFirst({
      where: {
        entityType,
        entityId,
        checksumSha256,
        status: AttachmentStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (duplicate !== null) {
      throw ApiError.conflict(
        ErrorCodes.ATTACHMENT_DUPLICATE,
        'El mismo archivo ya está adjunto a este registro.',
        { attachmentId: duplicate.id },
      );
    }

    const fileName = sanitizeAttachmentFileName(
      decodeUploadFileName(file.originalname),
    );
    const storageKey = this.storage.createKey(entityType);
    await this.storage.write(storageKey, file.buffer);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.attachment.create({
          data: {
            id: randomUUID(),
            entityType,
            entityId,
            fileName,
            mimeType: detected.mimeType,
            sizeBytes,
            checksumSha256,
            storageKey,
            status: AttachmentStatus.ACTIVE,
            uploadedById: actor.id,
          },
          include: attachmentInclude,
        });

        await this.audit.record(
          {
            actorUserId: actor.id,
            actorLabel: actor.fullName,
            action: 'ATTACHMENT_ADDED',
            entityType,
            entityId,
            afterData: {
              attachmentId: created.id,
              fileName: created.fileName,
              mimeType: created.mimeType,
              sizeBytes: created.sizeBytes,
              checksumSha256: created.checksumSha256,
            },
            ip: context.ip,
            userAgent: context.userAgent,
            requestId: context.requestId,
          },
          tx,
        );

        return created;
      });

      return this.toView(row);
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async void(
    entityType: AttachmentEntityType,
    entityId: string,
    attachmentId: string,
    reason: string,
    actor: AuthenticatedUser,
    context: RequestContext,
  ): Promise<AttachmentView> {
    await this.assertEntityExists(entityType, entityId);

    const existing = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, entityType, entityId },
      include: attachmentInclude,
    });
    if (existing === null) {
      throw new ApiError(
        404,
        ErrorCodes.ATTACHMENT_NOT_FOUND,
        'El adjunto solicitado no existe.',
      );
    }
    if (existing.status === AttachmentStatus.VOIDED) {
      throw ApiError.conflict(
        ErrorCodes.ATTACHMENT_ALREADY_VOIDED,
        'El adjunto ya está anulado.',
      );
    }

    const voidReason = reason.trim();
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.attachment.update({
        where: { id: attachmentId },
        data: {
          status: AttachmentStatus.VOIDED,
          voidedById: actor.id,
          voidedAt: new Date(),
          voidReason,
        },
        include: attachmentInclude,
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorLabel: actor.fullName,
          action: 'ATTACHMENT_VOIDED',
          entityType,
          entityId,
          beforeData: {
            attachmentId: existing.id,
            status: existing.status,
            fileName: existing.fileName,
          },
          afterData: {
            attachmentId: updated.id,
            status: updated.status,
            reason: voidReason,
          },
          ip: context.ip,
          userAgent: context.userAgent,
          requestId: context.requestId,
        },
        tx,
      );

      return updated;
    });

    return this.toView(row);
  }

  async download(
    entityType: AttachmentEntityType,
    entityId: string,
    attachmentId: string,
  ): Promise<AttachmentDownload> {
    const row = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, entityType, entityId },
      include: attachmentInclude,
    });
    if (row === null) {
      throw new ApiError(
        404,
        ErrorCodes.ATTACHMENT_NOT_FOUND,
        'El adjunto solicitado no existe.',
      );
    }

    if (!(await this.storage.exists(row.storageKey))) {
      throw new ApiError(
        404,
        ErrorCodes.ATTACHMENT_NOT_FOUND,
        'El archivo adjunto no está disponible.',
      );
    }

    return {
      attachment: this.toView(row),
      stream: this.storage.read(row.storageKey),
    };
  }

  private async assertEntityExists(
    entityType: AttachmentEntityType,
    entityId: string,
  ): Promise<void> {
    if (entityType === AttachmentEntityType.MAINTENANCE_SERVICE) {
      const service = await this.prisma.maintenanceService.findUnique({
        where: { id: entityId },
        select: { id: true },
      });
      if (service === null) {
        throw new ApiError(
          404,
          ErrorCodes.MAINTENANCE_SERVICE_NOT_FOUND,
          'El servicio de mantenimiento no existe.',
        );
      }
      return;
    }

    if (entityType === AttachmentEntityType.INSPECTION) {
      const inspection = await this.prisma.inspection.findUnique({
        where: { id: entityId },
        select: { id: true },
      });
      if (inspection === null) {
        throw new ApiError(
          404,
          ErrorCodes.INSPECTION_NOT_FOUND,
          'La inspección no existe.',
        );
      }
      return;
    }

    if (entityType === AttachmentEntityType.MOVEMENT) {
      const movement = await this.prisma.movement.findUnique({
        where: { id: entityId },
        select: { id: true },
      });
      if (movement === null) {
        throw new ApiError(
          404,
          ErrorCodes.MOVEMENT_NOT_FOUND,
          'El movimiento no existe.',
        );
      }
      return;
    }

    throw ApiError.unprocessable(
      ErrorCodes.VALIDATION_ERROR,
      'El tipo de registro del adjunto no es válido.',
    );
  }

  private toView(row: AttachmentRow): AttachmentView {
    return {
      id: row.id,
      entityType: row.entityType,
      entityId: row.entityId,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      checksumSha256: row.checksumSha256,
      status: row.status,
      uploadedBy: {
        id: row.uploadedBy.id,
        fullName: row.uploadedBy.fullName,
      },
      uploadedAt: row.uploadedAt,
      voidedBy:
        row.voidedBy === null
          ? null
          : { id: row.voidedBy.id, fullName: row.voidedBy.fullName },
      voidedAt: row.voidedAt,
      voidReason: row.voidReason,
    };
  }
}
