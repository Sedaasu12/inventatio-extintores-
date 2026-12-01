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
import { LocationTreeResponse } from '../../extinguishers/extinguisher.models';
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import { ExternalPartyListResponse } from '../../movements/movements.models';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderFilters,
  MaintenanceOrderListResponse,
  MaintenanceOrderSummary,
} from '../maintenance.models';
import { MaintenanceListPage } from './maintenance-list-page';

const ORDER: MaintenanceOrderSummary = {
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
};

const LIST_RESPONSE: MaintenanceOrderListResponse = {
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
      name: 'Otro proveedor',
      partyType: 'PROVEEDOR',
      active: true,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
};

class MaintenanceApiStub {
  list = vi.fn<
    (filters: MaintenanceOrderFilters) => Observable<MaintenanceOrderListResponse>
  >();
}

class ExtinguishersApiStub {
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class ExternalPartiesApiStub {
  listActive = vi.fn<() => Observable<ExternalPartyListResponse>>();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

function setup(params: Record<string, string> = {}): {
  fixture: ComponentFixture<MaintenanceListPage>;
  page: MaintenanceListPage;
  api: MaintenanceApiStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const parties = new ExternalPartiesApiStub();
  parties.listActive.mockReturnValue(of(PARTIES_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceListPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ExternalPartiesApi, useValue: parties },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MaintenanceListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MaintenanceListPage', () => {
  it('lee los filtros de la URL y muestra las órdenes', () => {
    const { fixture, api } = setup({
      status: 'EN_PROVEEDOR',
      assetCode: 'EXT-000001',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'EN_PROVEEDOR',
        assetCode: 'EXT-000001',
        page: 2,
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Proveedor Técnico (PRV-001)');
    expect(content).toContain('En proveedor');
    expect(content).toContain('Mostrando 1 de 1 órdenes.');
  });

  it('solo ofrece proveedores de mantenimiento y talleres internos', () => {
    const { fixture, page } = setup();
    fixture.detectChanges();

    expect(page.providers().map((party) => party.id)).toEqual(['prv-1']);
    expect(page.workshops().map((workshop) => workshop.id)).toEqual([
      'workshop-1',
    ]);
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      status: 'CERRADA',
      assetCode: '  EXT-9 ',
      providerId: 'prv-1',
      workshopLocationId: '',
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
          sort: 'openedAt',
        },
      }),
    );
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.list.mockReturnValue(
      throwError(
        () => new ApiClientError(500, 'INTERNAL_ERROR', 'Fallo interno'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El servidor no pudo completar la operación',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'button.site-button--secondary',
      ),
    ).not.toBeNull();
  });

  it('enlaza la orden de mantenimiento', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/mantenimiento/order-1"]'),
    ).not.toBeNull();
  });
});
