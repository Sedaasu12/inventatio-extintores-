import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { INSTANT_PATTERN } from '../../../common/time/instant';

export const SYNC_DRAFT_KINDS = [
  'MOVEMENT',
  'INSPECTION',
  'MAINTENANCE_SEND',
  'MAINTENANCE_RETURN',
  'CONDITION_CHANGE',
  'RETIRE',
  'ADJUSTMENT',
] as const;

export type SyncDraftKind = (typeof SYNC_DRAFT_KINDS)[number];

export class SyncDeviceQueryDto {
  @IsUUID()
  deviceId!: string;
}

export class SyncDraftDto {
  @IsUUID()
  clientUuid!: string;

  @IsIn(SYNC_DRAFT_KINDS)
  kind!: SyncDraftKind;

  @IsOptional()
  @IsUUID()
  extinguisherId?: string;

  /** Orden de mantenimiento destino de un retorno offline. */
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @Matches(INSTANT_PATTERN)
  clientClockAt?: string;

  /**
   * Payload equivalente al endpoint en línea. Se valida en el servicio según
   * `kind`; los kinds sensibles se rechazan antes de leerlo.
   */
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}

export class SubmitDraftsDto {
  @IsUUID()
  deviceId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SyncDraftDto)
  drafts!: SyncDraftDto[];
}
