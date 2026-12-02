import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type { ExtinguisherFilters } from '../extinguishers/extinguisher.models';
import type { InspectionFilters } from '../inspections/inspections.models';
import type { MovementFilters } from '../movements/movements.models';
import {
  REPORT_PAGE_SIZE,
  type InventoryReportResponse,
  type InspectionsReportResponse,
  type MaintenanceReportFilters,
  type MaintenanceReportResponse,
  type MovementsReportResponse,
  type ReportType,
  type RetiredReportFilters,
  type RetiredReportResponse,
} from './reports.models';

/** Archivo CSV listo para descargar, con el nombre que envía el servidor. */
export interface CsvDownload {
  blob: Blob;
  filename: string;
}

const FALLBACK_FILENAME: Record<ReportType, string> = {
  inventory: 'reporte-inventory.csv',
  movements: 'reporte-movements.csv',
  maintenance: 'reporte-maintenance.csv',
  inspections: 'reporte-inspections.csv',
  retired: 'reporte-retired.csv',
};

/**
 * Extrae `filename` de `Content-Disposition`. El backend envía un nombre ASCII
 * (`reporte-<tipo>-<fecha>.csv`), pero se tolera la forma sin comillas.
 */
export function csvFilename(
  contentDisposition: string | null,
  fallback: string,
): string {
  if (contentDisposition === null) {
    return fallback;
  }
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(
    contentDisposition,
  );
  return match?.[1]?.trim() ?? fallback;
}

/**
 * Reportes del servidor. Los filtros y la paginación viajan como están en el
 * contrato; el cliente no recalcula totales ni fechas. La exportación CSV usa
 * los mismos filtros y requiere `reports.export`.
 */
@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly api = inject(ApiClient);

  listInventory(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): Observable<InventoryReportResponse> {
    return this.api.get<InventoryReportResponse>('/reports/inventory', {
      params: {
        ...this.inventoryParams(filters, includeDescendants),
        page: filters.page,
        pageSize: REPORT_PAGE_SIZE,
      },
    });
  }

  listMovements(filters: MovementFilters): Observable<MovementsReportResponse> {
    return this.api.get<MovementsReportResponse>('/reports/movements', {
      params: {
        ...this.movementsParams(filters),
        page: filters.page,
        pageSize: REPORT_PAGE_SIZE,
      },
    });
  }

  listMaintenance(
    filters: MaintenanceReportFilters,
  ): Observable<MaintenanceReportResponse> {
    return this.api.get<MaintenanceReportResponse>('/reports/maintenance', {
      params: {
        ...this.maintenanceParams(filters),
        page: filters.page,
        pageSize: REPORT_PAGE_SIZE,
      },
    });
  }

  listInspections(
    filters: InspectionFilters,
  ): Observable<InspectionsReportResponse> {
    return this.api.get<InspectionsReportResponse>('/reports/inspections', {
      params: {
        ...this.inspectionsParams(filters),
        page: filters.page,
        pageSize: REPORT_PAGE_SIZE,
      },
    });
  }

  listRetired(
    filters: RetiredReportFilters,
  ): Observable<RetiredReportResponse> {
    return this.api.get<RetiredReportResponse>('/reports/retired', {
      params: {
        ...this.retiredParams(filters),
        page: filters.page,
        pageSize: REPORT_PAGE_SIZE,
      },
    });
  }

  exportInventory(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): Observable<CsvDownload> {
    return this.exportCsv(
      'inventory',
      this.inventoryParams(filters, includeDescendants),
    );
  }

  exportMovements(filters: MovementFilters): Observable<CsvDownload> {
    return this.exportCsv('movements', this.movementsParams(filters));
  }

  exportMaintenance(filters: MaintenanceReportFilters): Observable<CsvDownload> {
    return this.exportCsv('maintenance', this.maintenanceParams(filters));
  }

  exportInspections(filters: InspectionFilters): Observable<CsvDownload> {
    return this.exportCsv('inspections', this.inspectionsParams(filters));
  }

  exportRetired(filters: RetiredReportFilters): Observable<CsvDownload> {
    return this.exportCsv('retired', this.retiredParams(filters));
  }

  private exportCsv(
    type: ReportType,
    params: Record<string, QueryValue>,
  ): Observable<CsvDownload> {
    return this.api
      .getBlobResponse(`/reports/${type}/export`, {
        params: { ...params, format: 'csv' },
      })
      .pipe(
        map((response) => ({
          blob: response.body ?? new Blob([], { type: 'text/csv' }),
          filename: csvFilename(
            response.headers.get('Content-Disposition'),
            FALLBACK_FILENAME[type],
          ),
        })),
      );
  }

  private inventoryParams(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): Record<string, QueryValue> {
    return {
      q: filters.q === '' ? undefined : filters.q,
      typeId: filters.typeId === '' ? undefined : filters.typeId,
      locationId: filters.locationId === '' ? undefined : filters.locationId,
      includeDescendants:
        includeDescendants && filters.locationId !== '' ? true : undefined,
      logisticsStatus:
        filters.logisticsStatus === '' ? undefined : filters.logisticsStatus,
      technicalCondition:
        filters.technicalCondition === ''
          ? undefined
          : filters.technicalCondition,
      includeRetired: filters.includeRetired ? true : undefined,
      sort: filters.sort,
    };
  }

  private movementsParams(
    filters: MovementFilters,
  ): Record<string, QueryValue> {
    return {
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      type: filters.type === '' ? undefined : filters.type,
      locationId: filters.locationId === '' ? undefined : filters.locationId,
      from: filters.from === '' ? undefined : filters.from,
      to: filters.to === '' ? undefined : filters.to,
      sort: filters.sort,
    };
  }

  private maintenanceParams(
    filters: MaintenanceReportFilters,
  ): Record<string, QueryValue> {
    return {
      status: filters.status === '' ? undefined : filters.status,
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      providerId: filters.providerId === '' ? undefined : filters.providerId,
      workshopLocationId:
        filters.workshopLocationId === ''
          ? undefined
          : filters.workshopLocationId,
      expectedReturnFrom:
        filters.expectedReturnFrom === ''
          ? undefined
          : filters.expectedReturnFrom,
      expectedReturnTo:
        filters.expectedReturnTo === ''
          ? undefined
          : filters.expectedReturnTo,
      sort: filters.sort,
    };
  }

  private inspectionsParams(
    filters: InspectionFilters,
  ): Record<string, QueryValue> {
    return {
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      result: filters.result === '' ? undefined : filters.result,
      inspectedFrom:
        filters.inspectedFrom === '' ? undefined : filters.inspectedFrom,
      inspectedTo:
        filters.inspectedTo === '' ? undefined : filters.inspectedTo,
      sort: filters.sort,
    };
  }

  private retiredParams(
    filters: RetiredReportFilters,
  ): Record<string, QueryValue> {
    return {
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      type: filters.type === '' ? undefined : filters.type,
      from: filters.from === '' ? undefined : filters.from,
      to: filters.to === '' ? undefined : filters.to,
      sort: filters.sort,
    };
  }
}
