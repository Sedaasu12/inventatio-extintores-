import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherFilters,
  ExtinguisherListResponse,
  ExtinguisherSummary,
  ExtinguisherTypeListResponse,
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { ReportsApi } from '../reports.api';
import { InventoryReportPage } from './inventory-report-page';

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:test'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

const ITEM: ExtinguisherSummary = {
  id: 'ext-1',
  assetCode: 'EXT-000001',
  serialNumber: 'SER-1',
  type: {
    id: 'type-1',
    code: 'PQS',
    name: 'Polvo químico seco',
    agent: 'PQS',
    nominalCapacity: '6.00',
    capacityUnit: 'KG',
    usefulLifeYears: 10,
  },
  brand: null,
  model: null,
  capacityValue: '6.00',
  capacityUnit: 'KG',
  manufactureDate: null,
  acquiredAt: null,
  commissionedAt: null,
  manufacturerExpiryDate: null,
  logisticsStatus: 'ASIGNADO',
  technicalCondition: 'OPERATIVO',
  placementType: 'INTERNAL',
  currentLocation: {
    id: 'area-1',
    code: 'UBI-000003',
    name: 'Oficina 1',
    type: 'AREA',
    parentId: 'sede-1',
  },
  currentExternalParty: null,
  currentSince: '2026-11-01T10:00:00.000Z',
  retiredAt: null,
  notes: null,
  rowVersion: 1,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
};

const LIST_RESPONSE: ExtinguisherListResponse = {
  data: [ITEM],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

const TYPES_RESPONSE: ExtinguisherTypeListResponse = {
  data: [
    {
      id: 'type-1',
      code: 'PQS',
      name: 'Polvo químico seco',
      nominalCapacity: '6.00',
      capacityUnit: 'KG',
      usefulLifeYears: 10,
      active: true,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
};

const LOCATIONS_RESPONSE: LocationTreeResponse = {
  data: [
    {
      id: 'sede-1',
      code: 'UBI-000001',
      name: 'Sede Central',
      type: 'SEDE',
      parentId: null,
      address: null,
      active: true,
      children: [],
    },
  ],
};

class ReportsApiStub {
  listInventory = vi.fn<
    (
      filters: ExtinguisherFilters,
      includeDescendants: boolean,
    ) => Observable<ExtinguisherListResponse>
  >();
  exportInventory = vi.fn();
}

class ExtinguishersApiStub {
  types = vi.fn<() => Observable<ExtinguisherTypeListResponse>>();
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['catalogs.read', 'locations.read', 'reports.export'],
): {
  fixture: ComponentFixture<InventoryReportPage>;
  page: InventoryReportPage;
  api: ReportsApiStub;
  router: Router;
} {
  const api = new ReportsApiStub();
  api.listInventory.mockReturnValue(of(LIST_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.types.mockReturnValue(of(TYPES_RESPONSE));
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [InventoryReportPage],
    providers: [
      provideRouter([]),
      { provide: ReportsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(InventoryReportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<InventoryReportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('InventoryReportPage', () => {
  it('lee los filtros de la URL y muestra el inventario', () => {
    const { fixture, api } = setup({
      q: 'EXT',
      logisticsStatus: 'ASIGNADO',
      includeDescendants: 'false',
      page: '2',
    });

    expect(api.listInventory).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'EXT',
        logisticsStatus: 'ASIGNADO',
        page: 2,
      }),
      false,
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Oficina 1 (UBI-000003)');
    expect(content).toContain('Asignado');
    expect(content).toContain('Mostrando 1 de 1 registros.');
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      q: '  EXT-9 ',
      typeId: 'type-1',
      locationId: 'sede-1',
      logisticsStatus: 'EN_ALMACEN',
      technicalCondition: 'OBSERVADO',
      includeDescendants: false,
      includeRetired: true,
      sort: 'serialNumber',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          q: 'EXT-9',
          typeId: 'type-1',
          locationId: 'sede-1',
          logisticsStatus: 'EN_ALMACEN',
          technicalCondition: 'OBSERVADO',
          includeRetired: 'true',
          sort: 'serialNumber',
          includeDescendants: 'false',
        },
      }),
    );
  });

  it('exporta el CSV con los filtros aplicados', () => {
    const { page, api } = setup({ q: 'EXT' });
    api.exportInventory.mockReturnValue(
      of({ blob: new Blob(['a,b']), filename: 'reporte.csv' }),
    );

    page.exportReport('csv');

    expect(api.exportInventory).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'EXT' }),
      true,
      'csv',
    );
    expect(page.exporting()).toBe(false);
  });

  it('exporta el PDF con los filtros aplicados', () => {
    const { page, api } = setup({ q: 'EXT' });
    api.exportInventory.mockReturnValue(
      of({ blob: new Blob(['%PDF-']), filename: 'reporte.pdf' }),
    );

    page.exportReport('pdf');

    expect(api.exportInventory).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'EXT' }),
      true,
      'pdf',
    );
    expect(page.exporting()).toBe(false);
  });

  it('exporta el Excel con los filtros aplicados', () => {
    const { page, api } = setup({ q: 'EXT' });
    api.exportInventory.mockReturnValue(
      of({ blob: new Blob(['PK']), filename: 'reporte.xlsx' }),
    );

    page.exportReport('xlsx');

    expect(api.exportInventory).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'EXT' }),
      true,
      'xlsx',
    );
    expect(page.exporting()).toBe(false);
  });

  it('oculta la exportación sin el permiso reports.export', () => {
    const { fixture } = setup({}, ['locations.read']);
    const host = fixture.nativeElement as HTMLElement;
    const labels = Array.from(host.querySelectorAll('button')).map(
      (button) => button.textContent?.trim(),
    );

    expect(labels).not.toContain('Exportar CSV');
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.listInventory.mockReturnValue(
      throwError(
        () => new ApiClientError(500, 'INTERNAL_ERROR', 'Fallo interno'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El servidor no pudo completar la operación',
    );
  });
});
