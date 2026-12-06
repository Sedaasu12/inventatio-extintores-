import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import type { RequestContext } from '../auth/auth.service';
import { SubmitDraftsDto, SyncDeviceQueryDto } from './dto/sync.dto';
import { SyncService } from './sync.service';

type RequestWithId = Request & { requestId?: string };

@ApiTags('sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Get('scope')
  @RequirePermissions('extinguishers.read', 'locations.read')
  @ApiOperation({
    summary: 'Descarga el alcance de lectura para operar offline',
  })
  scope(
    @Query() query: SyncDeviceQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.syncService.getScope(query.deviceId, actor);
  }

  @Get('status')
  @ApiOperation({
    summary: 'Estado de sincronización y ventana del dispositivo',
  })
  status(
    @Query() query: SyncDeviceQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.syncService.getStatus(query.deviceId, actor);
  }

  @Post('drafts')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirma un lote de borradores offline' })
  drafts(
    @Body() dto: SubmitDraftsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.syncService.submitDrafts(dto, actor, this.context(request));
  }

  private context(request: RequestWithId): RequestContext {
    return {
      ip: request.ip,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    };
  }
}
