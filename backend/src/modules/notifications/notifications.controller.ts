import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import type { RequestContext } from '../auth/auth.service';
import {
  ListEmailOutboxQueryDto,
  UpdateEmailSettingsDto,
} from './dto/notifications.dto';
import { EmailDigestService } from './email-digest.service';
import { EmailSettingsService } from './email-settings.service';

type RequestWithId = Request & { requestId?: string };

/**
 * Administración del resumen diario de alertas por correo (fase 5). Todas las
 * rutas exigen `alerts.settings`: el correo no crea un permiso nuevo (D-33).
 */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications/email')
export class NotificationsController {
  constructor(
    private readonly settings: EmailSettingsService,
    private readonly digest: EmailDigestService,
  ) {}

  @Get('settings')
  @RequirePermissions('alerts.settings')
  @ApiOperation({ summary: 'Consulta la configuración del resumen por correo' })
  async getSettings() {
    return { data: await this.settings.get() };
  }

  @Put('settings')
  @RequirePermissions('alerts.settings')
  @ApiOperation({
    summary: 'Actualiza la configuración del resumen por correo',
  })
  async updateSettings(
    @Body() dto: UpdateEmailSettingsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return {
      data: await this.settings.update(dto, actor, this.context(request)),
    };
  }

  @Get('outbox')
  @RequirePermissions('alerts.settings')
  @ApiOperation({ summary: 'Lista la cola de salida paginada del correo' })
  listOutbox(@Query() query: ListEmailOutboxQueryDto) {
    return this.digest.listOutbox(query);
  }

  @Post('test')
  @HttpCode(200)
  @RequirePermissions('alerts.settings')
  @ApiOperation({
    summary: 'Envía un correo de prueba solo al usuario autenticado',
  })
  async sendTest(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return {
      data: await this.digest.sendTest(actor, this.context(request)),
    };
  }

  @Post('run')
  @HttpCode(200)
  @RequirePermissions('alerts.settings')
  @ApiOperation({ summary: 'Ejecuta manualmente el resumen diario' })
  async run(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return {
      data: await this.digest.runManual(actor, this.context(request)),
    };
  }

  private context(request: RequestWithId): RequestContext {
    return {
      ip: request.ip,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    };
  }
}
