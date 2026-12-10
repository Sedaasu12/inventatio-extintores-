import { HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { defaultExtinguisherFilters } from '../extinguishers/extinguisher.models';
import { defaultInspectionFilters } from '../inspections/inspections.models';
import { defaultMovementFilters } from '../movements/movements.models';
import { ReportsApi, attachmentFilename } from './reports.api';
import {
  defaultMaintenanceReportFilters,
  defaultRetiredReportFilters,
} from './reports.models';

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

interface BlobResponseStub {
  body: Blob;
  headers: HttpHeaders;
}

function setup(
  contentDisposition: string | null = 'attachment; filename="reporte-inventory-2026-12-01.csv"',
): {
  service: ReportsApi;
  get: ReturnType<typeof vi.fn>;
  getBlobResponse: ReturnType<typeof vi.fn>;
} {
  const get = vi.fn(() => of({ data: [], meta: {} }));
  const headers =
    contentDisposition === null
      ? new HttpHeaders()
      : new HttpHeaders({ 'Content-Disposition': contentDisposition });
  const getBlobResponse = vi.fn(
    (): Observable<BlobResponseStub> =>
      of({ body: new Blob(['a,b']), headers }),
  );
  TestBed.configureTestingModule({
    providers: [
      ReportsApi,
      { provide: ApiClient, useValue: { get, getBlobResponse } },
    ],
  });
  return { service: TestBed.inject(ReportsApi), get, getBlobResponse };
}

describe('ReportsApi', () => {
  it('envía los filtros de inventario y la paginación del reporte', () => {
    const { service, get } = setup();

    subscribe(
      service.listInventory(
        {
          ...defaultExtinguisherFilters(),
          q: 'EXT-1',
          typeId: 'tipo-1',
          locationId: 'sede-1',
          logisticsStatus: 'ASIGNADO',
          technicalCondition: 'OPERATIVO',
          includeRetired: true,
          page: 3,
        },
        true,
      ),
    );

    expect(get).toHaveBeenCalledWith('/reports/inventory', {
      params: {
        q: 'EXT-1',
        typeId: 'tipo-1',
        locationId: 'sede-1',
        includeDescendants: true,
        logisticsStatus: 'ASIGNADO',
        technicalCondition: 'OPERATIVO',
        includeRetired: true,
        sort: 'assetCode',
        page: 3,
        pageSize: 20,
      },
    });
  });

  it('no envía descendientes si no hay ubicación seleccionada', () => {
    const { service, get } = setup();

    subscribe(
      service.listInventory(defaultExtinguisherFilters(), true),
    );

    expect(get).toHaveBeenCalledWith('/reports/inventory', {
      params: {
        q: undefined,
        typeId: undefined,
        locationId: undefined,
        includeDescendants: undefined,
        logisticsStatus: undefined,
        technicalCondition: undefined,
        includeRetired: undefined,
        sort: 'assetCode',
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('envía los filtros de movimientos sin campos vacíos', () => {
    const { service, get } = setup();

    subscribe(
      service.listMovements({
        ...defaultMovementFilters(),
        assetCode: 'EXT-000002',
        type: 'TRASLADO',
        from: '2026-01-01',
        to: '2026-01-31',
      }),
    );

    expect(get).toHaveBeenCalledWith('/reports/movements', {
      params: {
        assetCode: 'EXT-000002',
        type: 'TRASLADO',
        locationId: undefined,
        from: '2026-01-01',
        to: '2026-01-31',
        sort: '-movedAt',
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('envía el rango de retorno previsto del reporte de mantenimiento', () => {
    const { service, get } = setup();

    subscribe(
      service.listMaintenance({
        ...defaultMaintenanceReportFilters(),
        status: 'EN_PROVEEDOR',
        providerId: 'proveedor-1',
        expectedReturnFrom: '2026-02-01',
        expectedReturnTo: '2026-02-28',
      }),
    );

    expect(get).toHaveBeenCalledWith('/reports/maintenance', {
      params: {
        status: 'EN_PROVEEDOR',
        assetCode: undefined,
        providerId: 'proveedor-1',
        workshopLocationId: undefined,
        expectedReturnFrom: '2026-02-01',
        expectedReturnTo: '2026-02-28',
        sort: '-openedAt',
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('envía los filtros de inspecciones y de bajas', () => {
    const { service, get } = setup();

    subscribe(
      service.listInspections({
        ...defaultInspectionFilters(),
        assetCode: 'EXT-000003',
        result: 'RECHAZADO',
        inspectedFrom: '2026-03-01',
        inspectedTo: '2026-03-31',
      }),
    );
    subscribe(
      service.listRetired({
        ...defaultRetiredReportFilters(),
        type: 'BAJA',
        from: '2026-04-01',
        to: '2026-04-30',
      }),
    );

    expect(get).toHaveBeenNthCalledWith(1, '/reports/inspections', {
      params: {
        assetCode: 'EXT-000003',
        result: 'RECHAZADO',
        inspectedFrom: '2026-03-01',
        inspectedTo: '2026-03-31',
        sort: '-inspectedAt',
        page: 1,
        pageSize: 20,
      },
    });
    expect(get).toHaveBeenNthCalledWith(2, '/reports/retired', {
      params: {
        assetCode: undefined,
        type: 'BAJA',
        from: '2026-04-01',
        to: '2026-04-30',
        sort: '-movedAt',
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('exporta el CSV con los mismos filtros y el nombre del servidor', () => {
    const { service, getBlobResponse } = setup();
    let received: { blob: Blob; filename: string } | undefined;

    service
      .exportInventory(
        { ...defaultExtinguisherFilters(), q: 'EXT-1' },
        false,
      )
      .subscribe((value) => {
        received = value;
      });

    expect(getBlobResponse).toHaveBeenCalledWith(
      '/reports/inventory/export',
      {
        params: {
          q: 'EXT-1',
          typeId: undefined,
          locationId: undefined,
          includeDescendants: undefined,
          logisticsStatus: undefined,
          technicalCondition: undefined,
          includeRetired: undefined,
          sort: 'assetCode',
          format: 'csv',
        },
      },
    );
    expect(received?.filename).toBe('reporte-inventory-2026-12-01.csv');
    expect(received?.blob.size).toBeGreaterThan(0);
  });

  it('exporta el PDF con el formato y el nombre del servidor', () => {
    const { service, getBlobResponse } = setup(
      'attachment; filename="reporte-inventory-2026-12-01.pdf"',
    );
    let received: { blob: Blob; filename: string } | undefined;

    service
      .exportInventory(
        { ...defaultExtinguisherFilters(), q: 'EXT-1' },
        false,
        'pdf',
      )
      .subscribe((value) => {
        received = value;
      });

    expect(getBlobResponse).toHaveBeenCalledWith(
      '/reports/inventory/export',
      {
        params: {
          q: 'EXT-1',
          typeId: undefined,
          locationId: undefined,
          includeDescendants: undefined,
          logisticsStatus: undefined,
          technicalCondition: undefined,
          includeRetired: undefined,
          sort: 'assetCode',
          format: 'pdf',
        },
      },
    );
    expect(received?.filename).toBe('reporte-inventory-2026-12-01.pdf');
    expect(received?.blob.size).toBeGreaterThan(0);
  });

  it('exporta el Excel con el formato y el nombre del servidor', () => {
    const { service, getBlobResponse } = setup(
      'attachment; filename="reporte-inventory-2026-12-01.xlsx"',
    );
    let received: { blob: Blob; filename: string } | undefined;

    service
      .exportInventory(
        { ...defaultExtinguisherFilters(), q: 'EXT-1' },
        false,
        'xlsx',
      )
      .subscribe((value) => {
        received = value;
      });

    expect(getBlobResponse).toHaveBeenCalledWith(
      '/reports/inventory/export',
      {
        params: {
          q: 'EXT-1',
          typeId: undefined,
          locationId: undefined,
          includeDescendants: undefined,
          logisticsStatus: undefined,
          technicalCondition: undefined,
          includeRetired: undefined,
          sort: 'assetCode',
          format: 'xlsx',
        },
      },
    );
    expect(received?.filename).toBe('reporte-inventory-2026-12-01.xlsx');
    expect(received?.blob.size).toBeGreaterThan(0);
  });

  it('usa un nombre de respaldo si falta Content-Disposition', () => {
    const { service } = setup(null);
    let filename = '';

    service
      .exportRetired(defaultRetiredReportFilters())
      .subscribe((value) => {
        filename = value.filename;
      });

    expect(filename).toBe('reporte-retired.csv');
  });

  it('usa la extensión PDF en el nombre de respaldo', () => {
    const { service } = setup(null);
    let filename = '';

    service
      .exportRetired(defaultRetiredReportFilters(), 'pdf')
      .subscribe((value) => {
        filename = value.filename;
      });

    expect(filename).toBe('reporte-retired.pdf');
  });

  it('usa la extensión XLSX en el nombre de respaldo', () => {
    const { service } = setup(null);
    let filename = '';

    service
      .exportRetired(defaultRetiredReportFilters(), 'xlsx')
      .subscribe((value) => {
        filename = value.filename;
      });

    expect(filename).toBe('reporte-retired.xlsx');
  });
});

describe('attachmentFilename', () => {
  it('extrae el nombre entre comillas', () => {
    expect(
      attachmentFilename(
        'attachment; filename="reporte-bajas-2026-12-01.csv"',
        'x',
      ),
    ).toBe('reporte-bajas-2026-12-01.csv');
  });

  it('tolera nombres sin comillas y valores vacíos', () => {
    expect(attachmentFilename('attachment; filename=reporte.csv', 'x')).toBe(
      'reporte.csv',
    );
    expect(attachmentFilename(null, 'x')).toBe('x');
  });
});
