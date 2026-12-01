import type { TranslationKey } from '../../core/i18n/es-PE';
import type { StatusTone } from '../../shared/components/status-chip/status-chip';
import type {
  DueDateEventType,
  ListMeta,
} from '../extinguishers/extinguisher.models';
import {
  ALERT_STATUSES,
  ALERT_STATUS_LABEL_KEYS,
  type AlertStatus,
  type AlertStatusCounts,
  type DashboardEventTypeSummary,
} from '../dashboard/dashboard.models';

export {
  ALERT_STATUSES,
  ALERT_STATUS_LABEL_KEYS,
  type AlertStatus,
  type AlertStatusCounts,
};

/** Categorías que el motor de alertas calcula (D-11). */
export const ALERT_EVENT_TYPES = [
  'EQUIPO',
  'INSPECCION',
  'MANTENIMIENTO',
  'RECARGA',
  'PRUEBA_HIDROSTATICA',
] as const satisfies readonly DueDateEventType[];

export function isAlertStatus(value: string): value is AlertStatus {
  return (ALERT_STATUSES as readonly string[]).includes(value);
}

export function isAlertEventType(value: string): value is DueDateEventType {
  return (ALERT_EVENT_TYPES as readonly string[]).includes(value);
}

export const ALERT_SORTS = [
  'dueDate',
  '-dueDate',
  'daysRemaining',
  '-daysRemaining',
  'assetCode',
  '-assetCode',
  'status',
  '-status',
] as const;

export type AlertSort = (typeof ALERT_SORTS)[number];

export const ALERT_SORT_LABEL_KEYS: Record<AlertSort, TranslationKey> = {
  dueDate: 'alerts.sort.dueDateAsc',
  '-dueDate': 'alerts.sort.dueDateDesc',
  daysRemaining: 'alerts.sort.daysRemainingAsc',
  '-daysRemaining': 'alerts.sort.daysRemainingDesc',
  assetCode: 'alerts.sort.assetCodeAsc',
  '-assetCode': 'alerts.sort.assetCodeDesc',
  status: 'alerts.sort.statusAsc',
  '-status': 'alerts.sort.statusDesc',
};

export function isAlertSort(value: string): value is AlertSort {
  return (ALERT_SORTS as readonly string[]).includes(value);
}

const ALERT_TONES: Record<AlertStatus, StatusTone> = {
  VENCIDO: 'danger',
  POR_VENCER: 'warning',
  VIGENTE: 'success',
  SIN_FECHA_CONFIGURADA: 'neutral',
};

export function alertStatusTone(status: AlertStatus): StatusTone {
  return ALERT_TONES[status];
}

/** Fila calculada por `GET /alerts`; nunca se persiste (D-11). */
export interface AlertRow {
  extinguisherId: string;
  assetCode: string;
  location: { id: string; code: string; name: string } | null;
  externalParty: { id: string; code: string; name: string } | null;
  eventType: DueDateEventType;
  dueDate: string | null;
  status: AlertStatus;
  daysRemaining: number | null;
  sourceType: string | null;
  sourceId: string | null;
  thresholdDays: number | null;
  thresholdConfigured: boolean;
}

export interface AlertListResponse {
  data: AlertRow[];
  meta: ListMeta;
}

export interface AlertSummaryResponse {
  data: DashboardEventTypeSummary[];
  totals: AlertStatusCounts;
}

export interface AlertFilters {
  eventType: DueDateEventType | '';
  status: AlertStatus | '';
  locationId: string;
  assetCode: string;
  includeRetired: boolean;
  sort: AlertSort;
  page: number;
}

export function defaultAlertFilters(): AlertFilters {
  return {
    eventType: '',
    status: '',
    locationId: '',
    assetCode: '',
    includeRetired: false,
    sort: 'dueDate',
    page: 1,
  };
}

export interface AlertSetting {
  eventType: DueDateEventType;
  daysBefore: number | null;
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

export interface AlertSettingsResponse {
  data: AlertSetting[];
}

export interface UpdateAlertSettingPayload {
  daysBefore: number | null;
  enabled: boolean;
}

/** Ubicación o entidad externa de la fila; vacío si no tiene colocación. */
export function alertPlacement(row: AlertRow): string {
  if (row.location !== null) {
    return `${row.location.name} (${row.location.code})`;
  }
  if (row.externalParty !== null) {
    return `${row.externalParty.name} (${row.externalParty.code})`;
  }
  return '';
}
