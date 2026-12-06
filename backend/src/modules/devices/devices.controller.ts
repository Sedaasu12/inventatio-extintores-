import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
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
import {
  CreateDeviceDto,
  ListDevicesQueryDto,
  UpdateDeviceDto,
} from './dto/devices.dto';
import { DevicesService } from './devices.service';

type RequestWithId = Request & { requestId?: string };

@ApiTags('devices')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get()
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Lista paginada de dispositivos offline' })
  list(@Query() query: ListDevicesQueryDto) {
    return this.devicesService.list(query);
  }

  @Post()
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Registra un dispositivo y lo asigna a un usuario' })
  create(
    @Body() dto: CreateDeviceDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.devicesService.create(dto, actor, this.context(request));
  }

  @Get('mine')
  @ApiOperation({ summary: 'Dispositivos asignados al usuario autenticado' })
  mine(@CurrentUser() actor: AuthenticatedUser) {
    return this.devicesService.mine(actor);
  }

  @Get(':id')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Detalle de un dispositivo' })
  get(@Param('id') id: string) {
    return this.devicesService.get(id);
  }

  @Patch(':id')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Actualiza etiqueta, asignación o estado' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDeviceDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithId,
  ) {
    return this.devicesService.update(id, dto, actor, this.context(request));
  }

  private context(request: RequestWithId): RequestContext {
    return {
      ip: request.ip,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    };
  }
}
