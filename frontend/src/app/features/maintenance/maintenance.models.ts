import type { TranslationKey } from '../../core/i18n/es-PE';
import type { StatusTone } from '../../shared/components/status-chip/status-chip';
import type {
  ExtinguisherDetail,
  ListMeta,
  LocationType,
  MaintenanceOrderStatus,
} from '../extinguishers/extinguisher.models';
import type { Movement } from '../movements/movements.models';

/** Estados de una orden; los valores son los del enum del backend. */
export const MAINTENANCE_ORDER_STATUSES = [
  'ABIERTA',
  'EN_PROVEEDOR',
  'CERRADA',
  'CANCELADA',
] as const;

export function isMaintenanceOrderStatus(
  value: string,
): value is MaintenanceOrderStatus {
  return (MAINTENANCE_ORDER_STATUSES as readonly string[]).includes(value);
}

export const MAINTENANCE_ORDER_SORTS = [
  '-openedAt',
  'openedAt',
  '-expectedReturnDate',
  'expectedReturnDate',
  '-createdAt',
  'createdAt',
] as const;

export type MaintenanceOrderSort = (typeof MAINTENANCE_ORDER_SORTS)[number];

export function isMaintenanceOrderSort(
  value: string,
): value is MaintenanceOrderSort {
  return (MAINTENANCE_ORDER_SORTS as readonly string[]).includes(value);
}

export const MAINTENANCE_ORDER_SORT_LABEL_KEYS: Record<
  MaintenanceOrderSort,
  TranslationKey
> = {
  '-openedAt': 'maintenance.sort.openedAtDesc',
  openedAt: 'maintenance.sort.openedAtAsc',
  '-expectedReturnDate': 'maintenance.sort.expectedReturnDateDesc',
  expectedReturnDate: 'maintenance.sort.expectedReturnDateAsc',
  '-createdAt': 'maintenance.sort.createdAtDesc',
  createdAt: 'maintenance.sort.createdAtAsc',
};

export const SERVICE_TYPES = [
  'MANTENIMIENTO',
  'RECARGA',
  'REPARACION',
  'PRUEBA_HIDROSTATICA',
] as const;

export type MaintenanceServiceType = (typeof SERVICE_TYPES)[number];

export function isServiceType(value: string): value is MaintenanceServiceType {
  return (SERVICE_TYPES as readonly string[]).includes(value);
}

export const SERVICE_TYPE_LABEL_KEYS: Record<
  MaintenanceServiceType,
  TranslationKey
> = {
  MANTENIMIENTO: 'maintenance.serviceType.MANTENIMIENTO',
  RECARGA: 'maintenance.serviceType.RECARGA',
  REPARACION: 'maintenance.serviceType.REPARACION',
  PRUEBA_HIDROSTATICA: 'maintenance.serviceType.PRUEBA_HIDROSTATICA',
};

export const SERVICE_RESULTS = [
  'APROBADO',
  'APROBADO_CON_OBSERVACIONES',
  'RECHAZADO',
] as const;

export type MaintenanceServiceResult = (typeof SERVICE_RESULTS)[number];

export function isServiceResult(
  value: string,
): value is MaintenanceServiceResult {
  return (SERVICE_RESULTS as readonly string[]).includes(value);
}

export const SERVICE_RESULT_LABEL_KEYS: Record<
  MaintenanceServiceResult,
  TranslationKey
> = {
  APROBADO: 'maintenance.serviceResult.APROBADO',
  APROBADO_CON_OBSERVACIONES:
    'maintenance.serviceResult.APROBADO_CON_OBSERVACIONES',
  RECHAZADO: 'maintenance.serviceResult.RECHAZADO',
};

/** Contrapartes que el backend acepta como destino de un envío. */
export const MAINTENANCE_PARTY_TYPES = [
  'PROVEEDOR_MANTENIMIENTO',
  'TALLER',
] as const;

export type MaintenancePartyType = (typeof MAINTENANCE_PARTY_TYPES)[number];

export function isMaintenancePartyType(
  value: string | undefined,
): value is MaintenancePartyType {
  return (
    value !== undefined &&
    (MAINTENANCE_PARTY_TYPES as readonly string[]).includes(value)
  );
}

export interface MaintenancePartyReference {
  id: string;
  code: string;
  name: string;
}

export interface MaintenanceWorkshopReference {
  id: string;
  code: string;
  name: string;
  type: LocationType;
}

export interface MaintenanceUserReference {
  id: string;
  fullName: string;
}

export interface MaintenanceOrderSummary {
  id: string;
  extinguisher: { id: string; assetCode: string };
  provider: MaintenancePartyReference | null;
  workshopLocation: MaintenanceWorkshopReference | null;
  status: MaintenanceOrderStatus;
  sentMovementId: string;
  returnMovementId: string | null;
  openedAt: string;
  expectedReturnDate: string | null;
  closedAt: string | null;
  reason: string;
  authorizedBy: string | null;
  documentRef: string | null;
  notes: string | null;
  createdBy: MaintenanceUserReference | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceService {
  id: string;
  extinguisherId: string;
  maintenanceOrderId: string | null;
  serviceType: MaintenanceServiceType;
  performedAt: string;
  performedOn: string;
  performedByUser: MaintenanceUserReference | null;
  provider: MaintenancePartyReference | null;
  result: MaintenanceServiceResult;
  certificateNo: string | null;
  certificateDate: string | null;
  nextDueDate: string | null;
  cost: string | null;
  currency: string | null;
  notes: string | null;
  documentRef: string | null;
  correctsId: string | null;
  correctionId: string | null;
  createdBy: MaintenanceUserReference | null;
  createdAt: string;
}

export interface MaintenanceOrderDetail extends MaintenanceOrderSummary {
  services: MaintenanceService[];
}

export interface MaintenanceOrderListResponse {
  data: MaintenanceOrderSummary[];
  meta: ListMeta;
}

export interface MaintenanceOrderFilters {
  status: MaintenanceOrderStatus | '';
  assetCode: string;
  providerId: string;
  workshopLocationId: string;
  sort: MaintenanceOrderSort;
  page: number;
}

export function defaultMaintenanceOrderFilters(): MaintenanceOrderFilters {
  return {
    status: '',
    assetCode: '',
    providerId: '',
    workshopLocationId: '',
    sort: '-openedAt',
    page: 1,
  };
}

export type MaintenanceDestinationChoice = 'EXTERNAL' | 'INTERNAL';

export interface SendToMaintenancePayload {
  providerId?: string;
  workshopLocationId?: string;
  expectedReturnDate?: string;
  movedAt: string;
  authorizedBy?: string;
  deliveredBy: string;
  reason: string;
  documentRef?: string;
  notes?: string;
  rowVersion: number;
}

export interface CreateServicePayload {
  serviceType: MaintenanceServiceType;
  performedAt: string;
  performedByUserId?: string;
  providerId?: string;
  result: MaintenanceServiceResult;
  certificateNo?: string;
  certificateDate?: string;
  nextDueDate?: string;
  cost?: number;
  currency?: string;
  notes?: string;
  documentRef?: string;
}

export interface ReturnFromMaintenancePayload {
  destinationLocationId: string;
  movedAt: string;
  deliveredBy?: string;
  receivedBy: string;
  authorizedBy?: string;
  reason: string;
  documentRef?: string;
  notes?: string;
  rowVersion: number;
}

/**
 * Corrección de un servicio. No incluye proveedor, ejecutor ni orden: el
 * servidor conserva los del registro original.
 */
export interface CorrectServicePayload {
  serviceType: MaintenanceServiceType;
  performedAt: string;
  result: MaintenanceServiceResult;
  certificateNo?: string;
  certificateDate?: string;
  nextDueDate?: string;
  cost?: number;
  currency?: string;
  notes?: string;
  documentRef?: string;
  reason: string;
}

export interface MaintenanceOperationResponse {
  maintenanceOrder: MaintenanceOrderSummary;
  movement: Movement;
  extinguisher: ExtinguisherDetail;
}

export function maintenanceDestinationLabel(
  order: Pick<MaintenanceOrderSummary, 'provider' | 'workshopLocation'>,
): string {
  if (order.provider !== null) {
    return `${order.provider.name} (${order.provider.code})`;
  }
  if (order.workshopLocation !== null) {
    return `${order.workshopLocation.name} (${order.workshopLocation.code})`;
  }
  return '—';
}

export type MaintenanceDestinationKind = 'EXTERNAL' | 'INTERNAL' | 'NONE';

export function maintenanceDestinationKind(
  order: Pick<MaintenanceOrderSummary, 'provider' | 'workshopLocation'>,
): MaintenanceDestinationKind {
  if (order.provider !== null) {
    return 'EXTERNAL';
  }
  return order.workshopLocation !== null ? 'INTERNAL' : 'NONE';
}

export function maintenanceStatusTone(
  status: MaintenanceOrderStatus,
): StatusTone {
  switch (status) {
    case 'EN_PROVEEDOR':
      return 'warning';
    case 'CERRADA':
      return 'success';
    case 'CANCELADA':
      return 'neutral';
    default:
      return 'info';
  }
}

export function serviceResultTone(
  result: MaintenanceServiceResult,
): StatusTone {
  switch (result) {
    case 'APROBADO':
      return 'success';
    case 'APROBADO_CON_OBSERVACIONES':
      return 'warning';
    case 'RECHAZADO':
      return 'danger';
  }
}

export interface MaintenanceSendAvailability {
  available: boolean;
  reasonKey: TranslationKey | null;
}

/**
 * Reglas espejo de `sendToMaintenance`: no se envía un activo retirado, con una
 * orden activa o que ya figura en mantenimiento. El backend vuelve a validar.
 */
export function maintenanceSendAvailability(
  item: ExtinguisherDetail,
): MaintenanceSendAvailability {
  if (item.logisticsStatus === 'DADO_DE_BAJA') {
    return {
      available: false,
      reasonKey: 'maintenance.send.unavailable.retired',
    };
  }
  if (item.openMaintenanceOrder !== null) {
    return {
      available: false,
      reasonKey: 'maintenance.send.unavailable.active',
    };
  }
  if (item.logisticsStatus === 'EN_MANTENIMIENTO') {
    return {
      available: false,
      reasonKey: 'maintenance.send.unavailable.maintenance',
    };
  }
  return { available: true, reasonKey: null };
}

export function isActiveOrder(order: Pick<MaintenanceOrderSummary, 'status'>): boolean {
  return order.status === 'ABIERTA' || order.status === 'EN_PROVEEDOR';
}
