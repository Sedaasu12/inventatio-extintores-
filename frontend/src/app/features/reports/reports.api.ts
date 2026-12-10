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
  type ReportExportFormat,
  type ReportType,
  type RetiredReportFilters,
  type RetiredReportResponse,
} from './reports.models';

/** Archivo generado por el servidor, listo para descargar. */
export interface ReportDownload {
  blob: Blob;
  filename: string;
}

const FALLBACK_FILENAME: Record<
  ReportType,
  Record<ReportExportFormat, string>
> = {
  inventory: {
    csv: 'reporte-inventory.csv',
    pdf: 'reporte-inventory.pdf',
    xlsx: 'reporte-inventory.xlsx',
  },
  movements: {
    csv: 'reporte-movements.csv',
    pdf: 'reporte-movements.pdf',
    xlsx: 'reporte-movements.xlsx',
  },
  maintenance: {
    csv: 'reporte-maintenance.csv',
    pdf: 'reporte-maintenance.pdf',
    xlsx: 'reporte-maintenance.xlsx',
  },
  inspections: {
    csv: 'reporte-inspections.csv',
    pdf: 'reporte-inspections.pdf',
    xlsx: 'reporte-inspections.xlsx',
  },
  retired: {
    csv: 'reporte-retired.csv',
    pdf: 'reporte-retired.pdf',
    xlsx: 'reporte-retired.xlsx',
  },
};

const FALLBACK_CONTENT_TYPE: Record<ReportExportFormat, string> = {
  csv: 'text/csv',
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/**
 * Extrae `filename` de `Content-Disposition`. El backend envía un nombre ASCII
 * (`reporte-<tipo>-<fecha>.<ext>`), pero se tolera la forma sin comillas.
 */
export function attachmentFilename(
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
    format: ReportExportFormat = 'csv',
  ): Observable<ReportDownload> {
    return this.exportReport(
      'inventory',
      this.inventoryParams(filters, includeDescendants),
      format,
    );
  }

  exportMovements(
    filters: MovementFilters,
    format: ReportExportFormat = 'csv',
  ): Observable<ReportDownload> {
    return this.exportReport(
      'movements',
      this.movementsParams(filters),
      format,
    );
  }

  exportMaintenance(
    filters: MaintenanceReportFilters,
    format: ReportExportFormat = 'csv',
  ): Observable<ReportDownload> {
    return this.exportReport(
      'maintenance',
      this.maintenanceParams(filters),
      format,
    );
  }

  exportInspections(
    filters: InspectionFilters,
    format: ReportExportFormat = 'csv',
  ): Observable<ReportDownload> {
    return this.exportReport(
      'inspections',
      this.inspectionsParams(filters),
      format,
    );
  }

  exportRetired(
    filters: RetiredReportFilters,
    format: ReportExportFormat = 'csv',
  ): Observable<ReportDownload> {
    return this.exportReport('retired', this.retiredParams(filters), format);
  }

  private exportReport(
    type: ReportType,
    params: Record<string, QueryValue>,
    format: ReportExportFormat,
  ): Observable<ReportDownload> {
    return this.api
      .getBlobResponse(`/reports/${type}/export`, {
        params: { ...params, format },
      })
      .pipe(
        map((response) => ({
          blob:
            response.body ??
            new Blob([], { type: FALLBACK_CONTENT_TYPE[format] }),
          filename: attachmentFilename(
            response.headers.get('Content-Disposition'),
            FALLBACK_FILENAME[type][format],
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
