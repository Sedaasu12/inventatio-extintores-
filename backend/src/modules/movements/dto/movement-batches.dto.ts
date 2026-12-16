import { Type, Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  MOVED_AT_PATTERN,
  OPERATIONAL_MOVEMENT_TYPES,
} from '../movement-policy';
import type { OperationalMovementType } from '../movement-policy';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Límite de la fase 7: un lote no puede ocultar una operación masiva sin control. */
export const MOVEMENT_BATCH_MAX_ITEMS = 100;

export class MovementBatchItemDto {
  @IsUUID()
  extinguisherId!: string;

  @IsUUID()
  originLocationId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  rowVersion!: number;
}

/**
 * Cuerpo de `POST /movement-batches`. El tipo, la fecha, el destino y el
 * documento son comunes; cada ítem aporta su propio origen y versión para que
 * el servidor valide la ubicación vigente activo por activo (D-34).
 */
export class CreateMovementBatchDto {
  @IsIn(OPERATIONAL_MOVEMENT_TYPES)
  type!: OperationalMovementType;

  @IsUUID()
  destinationLocationId!: string;

  @Matches(MOVED_AT_PATTERN)
  movedAt!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  requestedBy?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  authorizedBy?: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  deliveredBy!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  receivedBy!: string;

  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  documentRef!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MOVEMENT_BATCH_MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => MovementBatchItemDto)
  items!: MovementBatchItemDto[];
}

export class ListMovementBatchesQueryDto {
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  batchCode?: string;

  @IsOptional()
  @IsIn(OPERATIONAL_MOVEMENT_TYPES)
  type?: OperationalMovementType;

  @IsOptional()
  @Matches(CALENDAR_DATE)
  from?: string;

  @IsOptional()
  @Matches(CALENDAR_DATE)
  to?: string;

  @IsOptional()
  @IsIn(['movedAt', '-movedAt', 'createdAt', '-createdAt'])
  sort?: string;
}
