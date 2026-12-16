import type { TranslationKey } from '../../core/i18n/es-PE';
import type {
  EntrySource,
  ExtinguisherDetail,
  ListMeta,
  LocationType,
} from '../extinguishers/extinguisher.models';

/** Valores del enum `MovementType` del backend. */
export const MOVEMENT_TYPES = [
  'INGRESO',
  'SALIDA',
  'TRASLADO',
  'RETORNO_ALMACEN',
  'ENVIO_MANTENIMIENTO',
  'RETORNO_MANTENIMIENTO',
  'BAJA',
  'AJUSTE',
] as const;

export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Tipos que se registran desde el asistente operativo (fase 5). */
export const OPERATIONAL_MOVEMENT_TYPES = [
  'SALIDA',
  'TRASLADO',
  'RETORNO_ALMACEN',
] as const;

export type OperationalMovementType =
  (typeof OPERATIONAL_MOVEMENT_TYPES)[number];

export const MOVEMENT_TYPE_LABEL_KEYS: Record<MovementType, TranslationKey> = {
  INGRESO: 'movement.type.INGRESO',
  SALIDA: 'movement.type.SALIDA',
  TRASLADO: 'movement.type.TRASLADO',
  RETORNO_ALMACEN: 'movement.type.RETORNO_ALMACEN',
  ENVIO_MANTENIMIENTO: 'movement.type.ENVIO_MANTENIMIENTO',
  RETORNO_MANTENIMIENTO: 'movement.type.RETORNO_MANTENIMIENTO',
  BAJA: 'movement.type.BAJA',
  AJUSTE: 'movement.type.AJUSTE',
};

export const MOVEMENT_SORTS = [
  'movedAt',
  '-movedAt',
  'createdAt',
  '-createdAt',
  'assetSequence',
  '-assetSequence',
] as const;

export type MovementSort = (typeof MOVEMENT_SORTS)[number];

export function isMovementType(value: string): value is MovementType {
  return (MOVEMENT_TYPES as readonly string[]).includes(value);
}

export function isMovementSort(value: string): value is MovementSort {
  return (MOVEMENT_SORTS as readonly string[]).includes(value);
}

export const MOVEMENT_SORT_LABEL_KEYS: Record<MovementSort, TranslationKey> = {
  movedAt: 'movement.sort.movedAtAsc',
  '-movedAt': 'movement.sort.movedAtDesc',
  createdAt: 'movement.sort.createdAtAsc',
  '-createdAt': 'movement.sort.createdAtDesc',
  assetSequence: 'movement.sort.assetSequenceAsc',
  '-assetSequence': 'movement.sort.assetSequenceDesc',
};

export type MovementEndpointKind = 'LOCATION' | 'EXTERNAL_PARTY' | 'NONE';

export interface MovementEndpoint {
  kind: MovementEndpointKind;
  locationId: string | null;
  externalPartyId: string | null;
  label: string | null;
}

export interface MovementUser {
  id: string;
  fullName: string;
}

/** Vista inmutable que devuelven `/movements` y `/movements/:id`. */
export interface Movement {
  id: string;
  extinguisher: { id: string; assetCode: string };
  assetSequence: number;
  type: MovementType;
  entrySource: EntrySource | null;
  origin: MovementEndpoint;
  destination: MovementEndpoint;
  movedAt: string;
  createdAt: string;
  requestedBy: string | null;
  authorizedBy: string | null;
  deliveredBy: string | null;
  receivedBy: string | null;
  reason: string;
  documentRef: string | null;
  notes: string | null;
  correctsMovementId: string | null;
  createdBy: MovementUser | null;
  captureMode: 'ONLINE' | 'OFFLINE';
  /** Cabecera de lote cuando el movimiento se registró en una operación agrupada. */
  batch: MovementBatchRef | null;
}

/** Referencia mínima de la cabecera de lote enlazada a un movimiento. */
export interface MovementBatchRef {
  id: string;
  code: string;
}

export interface MovementListResponse {
  data: Movement[];
  meta: ListMeta;
}

export interface MovementFilters {
  assetCode: string;
  type: MovementType | '';
  locationId: string;
  from: string;
  to: string;
  sort: MovementSort;
  page: number;
}

export function defaultMovementFilters(): MovementFilters {
  return {
    assetCode: '',
    type: '',
    locationId: '',
    from: '',
    to: '',
    sort: '-movedAt',
    page: 1,
  };
}

/** Cuerpo de `POST /extinguishers/:id/movements`. */
export interface CreateMovementPayload {
  type: OperationalMovementType;
  originLocationId: string;
  destinationLocationId: string;
  movedAt: string;
  requestedBy?: string;
  authorizedBy?: string;
  deliveredBy: string;
  receivedBy: string;
  reason: string;
  documentRef?: string;
  notes?: string;
  rowVersion: number;
}

export interface MovementOperationResponse {
  movement: Movement;
  extinguisher: ExtinguisherDetail;
}

/**
 * Cabecera de lote (fase 7). Agrupa movimientos operativos ya confirmados con
 * un documento único; no tiene estado, edición ni anulación propios.
 */
export interface MovementBatch {
  id: string;
  code: string;
  type: MovementType;
  movedAt: string;
  documentRef: string;
  reason: string;
  notes: string | null;
  requestedBy: string | null;
  authorizedBy: string | null;
  deliveredBy: string | null;
  receivedBy: string | null;
  createdBy: MovementUser;
  createdAt: string;
  itemCount: number;
}

export interface MovementBatchItemPayload {
  extinguisherId: string;
  originLocationId: string;
  rowVersion: number;
}

/** Cuerpo de `POST /movement-batches`. */
export interface CreateMovementBatchPayload {
  type: OperationalMovementType;
  destinationLocationId: string;
  movedAt: string;
  requestedBy?: string;
  authorizedBy?: string;
  deliveredBy: string;
  receivedBy: string;
  reason: string;
  documentRef: string;
  notes?: string;
  items: MovementBatchItemPayload[];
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
  | MovementBatchItemSuccess
  | MovementBatchItemFailure;

export interface MovementBatchOperationResponse {
  batch: MovementBatch;
  results: MovementBatchItemResult[];
}

export interface MovementBatchDetailResponse {
  batch: MovementBatch;
  movements: Movement[];
}

export interface MovementBatchListResponse {
  data: MovementBatch[];
  meta: ListMeta;
}

export const MOVEMENT_BATCH_SORTS = [
  'movedAt',
  '-movedAt',
  'createdAt',
  '-createdAt',
] as const;

export type MovementBatchSort = (typeof MOVEMENT_BATCH_SORTS)[number];

export const MOVEMENT_BATCH_SORT_LABEL_KEYS: Record<
  MovementBatchSort,
  TranslationKey
> = {
  movedAt: 'movement.sort.movedAtAsc',
  '-movedAt': 'movement.sort.movedAtDesc',
  createdAt: 'movement.sort.createdAtAsc',
  '-createdAt': 'movement.sort.createdAtDesc',
};

export function isMovementBatchSort(
  value: string,
): value is MovementBatchSort {
  return (MOVEMENT_BATCH_SORTS as readonly string[]).includes(value);
}

export interface MovementBatchFilters {
  batchCode: string;
  type: MovementType | '';
  from: string;
  to: string;
  sort: MovementBatchSort;
  page: number;
}

export function defaultMovementBatchFilters(): MovementBatchFilters {
  return {
    batchCode: '',
    type: '',
    from: '',
    to: '',
    sort: '-movedAt',
    page: 1,
  };
}

/** Cuerpo de `POST /extinguishers/:id/retire`. */
export interface RetireExtinguisherPayload {
  movedAt: string;
  authorizedBy: string;
  reason: string;
  documentRef: string;
  notes?: string;
  rowVersion: number;
}

export type AdjustmentPlacement = 'INTERNAL' | 'EXTERNAL';

/** Contraparte externa activa que puede recibir un ajuste o un envío. */
export interface ExternalPartyOption {
  id: string;
  code: string;
  name: string;
  partyType?: string;
  active: boolean;
}

export interface ExternalPartyListResponse {
  data: ExternalPartyOption[];
  meta: ListMeta;
}

/** Cuerpo de `POST /extinguishers/:id/adjustments`. */
export interface AdjustMovementPayload {
  placementType: AdjustmentPlacement;
  locationId?: string;
  externalPartyId?: string;
  movedAt: string;
  authorizedBy: string;
  reason: string;
  documentRef: string;
  correctsMovementId?: string;
  notes?: string;
  rowVersion: number;
}

export interface MovementAvailability {
  available: boolean;
  reasonKey: TranslationKey | null;
}

function isOperationalType(value: string): value is OperationalMovementType {
  return (OPERATIONAL_MOVEMENT_TYPES as readonly string[]).includes(value);
}

export function toOperationalType(
  value: string | null,
): OperationalMovementType | null {
  return value !== null && isOperationalType(value) ? value : null;
}

/**
 * Tipo de ubicación admitido como destino. El servidor vuelve a validarlo;
 * esta función solo evita ofrecer opciones que serán rechazadas.
 */
export function destinationLocationType(
  type: OperationalMovementType,
  originType: LocationType | null,
): LocationType | null {
  if (type === 'SALIDA') {
    return 'AREA';
  }
  if (type === 'RETORNO_ALMACEN') {
    return 'ALMACEN';
  }
  return originType === 'ALMACEN' || originType === 'AREA'
    ? originType
    : null;
}

/** Reglas de disponibilidad espejo de `validateOperationalMovement`. */
export function movementAvailability(
  type: OperationalMovementType,
  item: ExtinguisherDetail,
): MovementAvailability {
  if (item.logisticsStatus === 'DADO_DE_BAJA') {
    return {
      available: false,
      reasonKey: 'movement.unavailable.retired',
    };
  }
  if (item.logisticsStatus === 'EN_MANTENIMIENTO') {
    return {
      available: false,
      reasonKey: 'movement.unavailable.maintenance',
    };
  }
  if (item.placementType !== 'INTERNAL' || item.currentLocation === null) {
    return {
      available: false,
      reasonKey: 'movement.unavailable.external',
    };
  }

  const originType = item.currentLocation.type;
  const inWarehouse =
    item.logisticsStatus === 'EN_ALMACEN' && originType === 'ALMACEN';
  const assignedToArea =
    item.logisticsStatus === 'ASIGNADO' && originType === 'AREA';

  if (type === 'SALIDA' && !inWarehouse) {
    return {
      available: false,
      reasonKey: 'movement.unavailable.salida',
    };
  }
  if (type === 'TRASLADO' && !inWarehouse && !assignedToArea) {
    return {
      available: false,
      reasonKey: 'movement.unavailable.traslado',
    };
  }
  if (type === 'RETORNO_ALMACEN' && !assignedToArea) {
    return {
      available: false,
      reasonKey: 'movement.unavailable.retorno',
    };
  }

  if (
    item.technicalCondition === 'NO_OPERATIVO' &&
    destinationLocationType(type, originType) === 'AREA'
  ) {
    return {
      available: false,
      reasonKey: 'movement.unavailable.condition',
    };
  }

  return { available: true, reasonKey: null };
}

/**
 * Reglas de baja espejo de `validateRetirement`: no se puede dar de baja un
 * activo ya retirado, con una orden de mantenimiento activa o fuera de una
 * ubicación interna.
 */
export function retirementAvailability(
  item: ExtinguisherDetail,
): MovementAvailability {
  if (item.logisticsStatus === 'DADO_DE_BAJA') {
    return {
      available: false,
      reasonKey: 'retirement.unavailable.retired',
    };
  }
  if (item.openMaintenanceOrder !== null) {
    return {
      available: false,
      reasonKey: 'retirement.unavailable.maintenance',
    };
  }
  if (
    (item.logisticsStatus !== 'EN_ALMACEN' &&
      item.logisticsStatus !== 'ASIGNADO') ||
    item.placementType !== 'INTERNAL' ||
    item.currentLocation === null
  ) {
    return {
      available: false,
      reasonKey: 'retirement.unavailable.placement',
    };
  }
  return { available: true, reasonKey: null };
}
