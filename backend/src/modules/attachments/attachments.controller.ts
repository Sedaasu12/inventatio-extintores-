import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AttachmentEntityType } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import type { RequestContext } from '../auth/auth.service';
import { ATTACHMENT_MAX_BYTES } from './attachment-policy';
import { AttachmentsService } from './attachments.service';
import { VoidAttachmentDto } from './dto/void-attachment.dto';

type RequestWithId = Request & { requestId?: string };

const uploadOptions = {
  limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1 },
};

const uploadBody = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: {
      file: { type: 'string', format: 'binary' },
    },
  },
};

/**
 * Adjuntos de mantenimiento, inspecciones y movimientos. Cada ruta declara el
 * permiso del módulo; el servicio vuelve a comprobar que el registro exista.
 */
@ApiTags('attachments')
@ApiBearerAuth()
@Controller()
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get('maintenance-services/:id/attachments')
  @RequirePermissions('maintenance.read')
  @ApiOperation({
    summary: 'Lista los adjuntos de un servicio de mantenimiento',
  })
  listMaintenance(@Param('id') id: string) {
    return this.attachments.list(AttachmentEntityType.MAINTENANCE_SERVICE, id);
  }

  @Post('maintenance-services/:id/attachments')
  @HttpCode(201)
  @RequirePermissions('maintenance.manage')
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody)
  @ApiOperation({
    summary: 'Adjunta un archivo a un servicio de mantenimiento',
  })
  uploadMaintenance(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.upload(
      AttachmentEntityType.MAINTENANCE_SERVICE,
      id,
      file,
      actor,
      this.context(request),
    );
  }

  @Get('maintenance-services/:id/attachments/:attachmentId/download')
  @RequirePermissions('maintenance.read')
  @ApiOperation({ summary: 'Descarga un adjunto de mantenimiento' })
  async downloadMaintenance(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.attachments.download(
      AttachmentEntityType.MAINTENANCE_SERVICE,
      id,
      attachmentId,
    );
    this.sendFile(response, result);
  }

  @Post('maintenance-services/:id/attachments/:attachmentId/void')
  @HttpCode(200)
  @RequirePermissions('maintenance.manage')
  @ApiOperation({ summary: 'Anula un adjunto de mantenimiento sin borrarlo' })
  voidMaintenance(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: VoidAttachmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.void(
      AttachmentEntityType.MAINTENANCE_SERVICE,
      id,
      attachmentId,
      dto.reason,
      actor,
      this.context(request),
    );
  }

  @Get('inspections/:id/attachments')
  @RequirePermissions('inspections.read')
  @ApiOperation({ summary: 'Lista los adjuntos de una inspección' })
  listInspection(@Param('id') id: string) {
    return this.attachments.list(AttachmentEntityType.INSPECTION, id);
  }

  @Post('inspections/:id/attachments')
  @HttpCode(201)
  @RequirePermissions('inspections.create')
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody)
  @ApiOperation({ summary: 'Adjunta un archivo a una inspección' })
  uploadInspection(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.upload(
      AttachmentEntityType.INSPECTION,
      id,
      file,
      actor,
      this.context(request),
    );
  }

  @Get('inspections/:id/attachments/:attachmentId/download')
  @RequirePermissions('inspections.read')
  @ApiOperation({ summary: 'Descarga un adjunto de inspección' })
  async downloadInspection(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.attachments.download(
      AttachmentEntityType.INSPECTION,
      id,
      attachmentId,
    );
    this.sendFile(response, result);
  }

  @Post('inspections/:id/attachments/:attachmentId/void')
  @HttpCode(200)
  @RequirePermissions('inspections.create')
  @ApiOperation({ summary: 'Anula un adjunto de inspección sin borrarlo' })
  voidInspection(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: VoidAttachmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.void(
      AttachmentEntityType.INSPECTION,
      id,
      attachmentId,
      dto.reason,
      actor,
      this.context(request),
    );
  }

  @Get('movements/:id/attachments')
  @RequirePermissions('movements.read')
  @ApiOperation({ summary: 'Lista los adjuntos de un movimiento' })
  listMovement(@Param('id') id: string) {
    return this.attachments.list(AttachmentEntityType.MOVEMENT, id);
  }

  @Post('movements/:id/attachments')
  @HttpCode(201)
  @RequirePermissions('movements.create')
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody)
  @ApiOperation({
    summary: 'Adjunta un archivo a un movimiento, incluida la baja',
  })
  uploadMovement(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.upload(
      AttachmentEntityType.MOVEMENT,
      id,
      file,
      actor,
      this.context(request),
    );
  }

  @Get('movements/:id/attachments/:attachmentId/download')
  @RequirePermissions('movements.read')
  @ApiOperation({ summary: 'Descarga un adjunto de un movimiento' })
  async downloadMovement(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.attachments.download(
      AttachmentEntityType.MOVEMENT,
      id,
      attachmentId,
    );
    this.sendFile(response, result);
  }

  @Post('movements/:id/attachments/:attachmentId/void')
  @HttpCode(200)
  @RequirePermissions('movements.create')
  @ApiOperation({ summary: 'Anula un adjunto de un movimiento sin borrarlo' })
  voidMovement(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: VoidAttachmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.attachments.void(
      AttachmentEntityType.MOVEMENT,
      id,
      attachmentId,
      dto.reason,
      actor,
      this.context(request),
    );
  }

  private sendFile(
    response: Response,
    result: {
      attachment: { fileName: string; mimeType: string; sizeBytes: number };
      stream: NodeJS.ReadableStream;
    },
  ): void {
    const { attachment, stream } = result;
    response.setHeader('Content-Type', attachment.mimeType);
    response.setHeader('Content-Length', attachment.sizeBytes.toString());
    response.setHeader(
      'Content-Disposition',
      this.contentDisposition(attachment.fileName),
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  }

  private contentDisposition(fileName: string): string {
    const fallback = fileName
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\]/g, '_');
    return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(
      fileName,
    )}`;
  }

  private context(request: RequestWithId): RequestContext {
    return {
      ip: request.ip,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    };
  }
}
