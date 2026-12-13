import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import type { LocationTreeResponse } from '../../extinguishers/extinguisher.models';
import {
  MaintenanceOrderDetail,
  MaintenanceService,
} from '../../maintenance/maintenance.models';
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import type { ExternalPartyListResponse } from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import type { MaintenanceReportResponse } from '../reports.models';
import { MaintenanceReportPage } from './maintenance-report-page';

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

const SERVICE: MaintenanceService = {
  id: 'srv-1',
  extinguisherId: 'ext-1',
  maintenanceOrderId: 'order-1',
  serviceType: 'RECARGA',
  performedAt: '2026-11-21T15:00:00.000Z',
  performedOn: '2026-11-21',
  performedByUser: null,
  provider: { id: 'prv-1', code: 'PRV-001', name: 'Proveedor Técnico' },
  result: 'APROBADO',
  certificateNo: null,
  certificateDate: null,
  nextDueDate: null,
  cost: null,
  currency: null,
  notes: null,
  documentRef: null,
  correctsId: null,
  correctionId: null,
  createdBy: null,
  createdAt: '2026-11-21T15:00:00.000Z',
};

const ORDER: MaintenanceOrderDetail = {
  id: 'order-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  provider: { id: 'prv-1', code: 'PRV-001', name: 'Proveedor Técnico' },
  workshopLocation: null,
  status: 'EN_PROVEEDOR',
  sentMovementId: 'mov-1',
  returnMovementId: null,
  openedAt: '2026-11-20T15:00:00.000Z',
  expectedReturnDate: '2026-12-01',
  closedAt: null,
  reason: 'Mantenimiento anual',
  authorizedBy: 'Jefatura',
  documentRef: 'OC-1',
  notes: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-20T15:01:00.000Z',
  updatedAt: '2026-11-20T15:01:00.000Z',
  services: [SERVICE],
};

const LIST_RESPONSE: MaintenanceReportResponse = {
  data: [ORDER],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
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
      children: [
        {
          id: 'workshop-1',
          code: 'UBI-000004',
          name: 'Taller Central',
          type: 'TALLER',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
      ],
    },
  ],
};

const PARTIES_RESPONSE: ExternalPartyListResponse = {
  data: [
    {
      id: 'prv-1',
      code: 'PRV-001',
      name: 'Proveedor Técnico',
      partyType: 'PROVEEDOR_MANTENIMIENTO',
      active: true,
    },
    {
      id: 'prv-2',
      code: 'PRV-002',
      name: 'Transportes',
      partyType: 'TRANSPORTISTA',
      active: true,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
};

class ReportsApiStub {
  listMaintenance = vi.fn<
    (filters: unknown) => Observable<MaintenanceReportResponse>
  >();
  exportMaintenance = vi.fn();
}

class ExtinguishersApiStub {
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class ExternalPartiesApiStub {
  listActive = vi.fn<() => Observable<ExternalPartyListResponse>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = [
    'locations.read',
    'catalogs.read',
    'reports.export',
  ],
): {
  fixture: ComponentFixture<MaintenanceReportPage>;
  page: MaintenanceReportPage;
  api: ReportsApiStub;
  router: Router;
} {
  const api = new ReportsApiStub();
  api.listMaintenance.mockReturnValue(of(LIST_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const parties = new ExternalPartiesApiStub();
  parties.listActive.mockReturnValue(of(PARTIES_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceReportPage],
    providers: [
      provideRouter([]),
      { provide: ReportsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ExternalPartiesApi, useValue: parties },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceReportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MaintenanceReportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MaintenanceReportPage', () => {
  it('lee el rango de retorno previsto y muestra los servicios', () => {
    const { fixture, api } = setup({
      status: 'EN_PROVEEDOR',
      expectedReturnFrom: '2026-12-01',
      expectedReturnTo: '2026-12-31',
    });

    expect(api.listMaintenance).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'EN_PROVEEDOR',
        expectedReturnFrom: '2026-12-01',
        expectedReturnTo: '2026-12-31',
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('En proveedor');
    expect(content).toContain('01/12/2026');
    expect(content).toContain('Mostrando 1 de 1 registros.');
  });

  it('solo ofrece proveedores de mantenimiento y talleres internos', () => {
    const { page } = setup();

    expect(page.providers().map((party) => party.id)).toEqual(['prv-1']);
    expect(page.workshops().map((workshop) => workshop.id)).toEqual([
      'workshop-1',
    ]);
  });

  it('aplica los filtros y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      status: 'CERRADA',
      assetCode: ' EXT-9 ',
      providerId: 'prv-1',
      workshopLocationId: 'workshop-1',
      expectedReturnFrom: '2026-12-01',
      expectedReturnTo: '2026-12-31',
      sort: 'openedAt',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          status: 'CERRADA',
          assetCode: 'EXT-9',
          providerId: 'prv-1',
          workshopLocationId: 'workshop-1',
          expectedReturnFrom: '2026-12-01',
          expectedReturnTo: '2026-12-31',
          sort: 'openedAt',
        },
      }),
    );
  });

  it('exporta el CSV con los filtros aplicados', () => {
    const { page, api } = setup({ status: 'EN_PROVEEDOR' });
    api.exportMaintenance.mockReturnValue(
      of({ blob: new Blob(['a,b']), filename: 'mantenimiento.csv' }),
    );

    page.exportReport('csv');

    expect(api.exportMaintenance).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EN_PROVEEDOR' }),
      'csv',
    );
  });

  it('exporta el PDF con los filtros aplicados', () => {
    const { page, api } = setup({ status: 'EN_PROVEEDOR' });
    api.exportMaintenance.mockReturnValue(
      of({ blob: new Blob(['%PDF-']), filename: 'mantenimiento.pdf' }),
    );

    page.exportReport('pdf');

    expect(api.exportMaintenance).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EN_PROVEEDOR' }),
      'pdf',
    );
  });

  it('exporta el Excel con los filtros aplicados', () => {
    const { page, api } = setup({ status: 'EN_PROVEEDOR' });
    api.exportMaintenance.mockReturnValue(
      of({ blob: new Blob(['PK']), filename: 'mantenimiento.xlsx' }),
    );

    page.exportReport('xlsx');

    expect(api.exportMaintenance).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EN_PROVEEDOR' }),
      'xlsx',
    );
  });

  it('oculta la exportación sin el permiso reports.export', () => {
    const { fixture } = setup({}, ['locations.read']);
    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).map((button) => button.textContent?.trim());

    expect(labels).not.toContain('Exportar CSV');
  });
});
