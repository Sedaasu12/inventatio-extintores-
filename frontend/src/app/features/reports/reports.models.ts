import type { TranslationKey } from '../../core/i18n/es-PE';
import type {
  ExtinguisherFilters,
  ExtinguisherListResponse,
  InspectionResult,
  ListMeta,
} from '../extinguishers/extinguisher.models';
import type { InspectionFilters, InspectionListResponse } from '../inspections/inspections.models';
import type {
  MaintenanceOrderDetail,
  MaintenanceOrderFilters,
} from '../maintenance/maintenance.models';
import type { MovementFilters, MovementListResponse } from '../movements/movements.models';

/**
 * Tipos de reporte admitidos por `GET /reports/:type` y
 * `GET /reports/:type/export` (fase 7C). El orden se usa en las pestañas.
 */
export const REPORT_TYPES = [
  'inventory',
  'movements',
  'maintenance',
  'inspections',
  'retired',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

/** Formatos de descarga admitidos por `GET /reports/:type/export`. */
export const REPORT_EXPORT_FORMATS = ['csv', 'pdf', 'xlsx'] as const;

export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

/** Segmento de ruta y clave de traducción de cada reporte. */
export const REPORT_TYPE_ROUTES: Record<ReportType, string> = {
  inventory: 'inventario',
  movements: 'movimientos',
  maintenance: 'mantenimiento',
  inspections: 'inspecciones',
  retired: 'bajas',
};

export const REPORT_TYPE_LABEL_KEYS: Record<ReportType, TranslationKey> = {
  inventory: 'reports.tabs.inventory',
  movements: 'reports.tabs.movements',
  maintenance: 'reports.tabs.maintenance',
  inspections: 'reports.tabs.inspections',
  retired: 'reports.tabs.retired',
};

export const REPORT_TYPE_TITLE_KEYS: Record<ReportType, TranslationKey> = {
  inventory: 'reports.inventory.title',
  movements: 'reports.movements.title',
  maintenance: 'reports.maintenance.title',
  inspections: 'reports.inspections.title',
  retired: 'reports.retired.title',
};

export function routeForReport(type: ReportType): string[] {
  return ['/app/reportes', REPORT_TYPE_ROUTES[type]];
}

export const REPORT_PAGE_SIZE = 20;

/** Reutiliza el contrato del listado operativo de inventario. */
export type InventoryReportResponse = ExtinguisherListResponse;

/** Reutiliza el contrato del historial de movimientos. */
export type MovementsReportResponse = MovementListResponse;

/** Reutiliza el contrato de inspecciones. */
export type InspectionsReportResponse = InspectionListResponse;

/** El reporte de bajas devuelve movimientos `BAJA` y `AJUSTE`. */
export type RetiredReportResponse = MovementListResponse;

/** `GET /reports/maintenance` devuelve cada orden con su arreglo `services`. */
export interface MaintenanceReportResponse {
  data: MaintenanceOrderDetail[];
  meta: ListMeta;
}

/**
 * El reporte de mantenimiento añade el rango de retorno previsto a los filtros
 * del listado operativo.
 */
export interface MaintenanceReportFilters extends MaintenanceOrderFilters {
  expectedReturnFrom: string;
  expectedReturnTo: string;
}

export function defaultMaintenanceReportFilters(): MaintenanceReportFilters {
  return {
    status: '',
    assetCode: '',
    providerId: '',
    workshopLocationId: '',
    expectedReturnFrom: '',
    expectedReturnTo: '',
    sort: '-openedAt',
    page: 1,
  };
}

export const RETIRED_REPORT_SORTS = [
  '-movedAt',
  'movedAt',
  '-createdAt',
  'createdAt',
] as const;

export type RetiredReportSort = (typeof RETIRED_REPORT_SORTS)[number];

export const RETIRED_REPORT_SORT_LABEL_KEYS: Record<
  RetiredReportSort,
  TranslationKey
> = {
  '-movedAt': 'reports.sort.movedAtDesc',
  movedAt: 'reports.sort.movedAtAsc',
  '-createdAt': 'reports.sort.createdAtDesc',
  createdAt: 'reports.sort.createdAtAsc',
};

export const RETIRED_MOVEMENT_TYPES = ['BAJA', 'AJUSTE'] as const;

export type RetiredMovementType = (typeof RETIRED_MOVEMENT_TYPES)[number];

export function isRetiredReportSort(
  value: string,
): value is RetiredReportSort {
  return (RETIRED_REPORT_SORTS as readonly string[]).includes(value);
}

export function isRetiredMovementType(
  value: string,
): value is RetiredMovementType {
  return (RETIRED_MOVEMENT_TYPES as readonly string[]).includes(value);
}

export interface RetiredReportFilters {
  assetCode: string;
  type: RetiredMovementType | '';
  from: string;
  to: string;
  sort: RetiredReportSort;
  page: number;
}

export function defaultRetiredReportFilters(): RetiredReportFilters {
  return {
    assetCode: '',
    type: '',
    from: '',
    to: '',
    sort: '-movedAt',
    page: 1,
  };
}

/** Filtros de inventario del reporte: los mismos del listado operativo. */
export type InventoryReportFilters = ExtinguisherFilters;
export type MovementsReportFilters = MovementFilters;
export type InspectionsReportFilters = InspectionFilters;

export const INSPECTION_RESULT_OPTIONS: readonly InspectionResult[] = [
  'APROBADO',
  'APROBADO_CON_OBSERVACIONES',
  'RECHAZADO',
];
