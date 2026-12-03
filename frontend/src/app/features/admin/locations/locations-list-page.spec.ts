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
import { LocationsApi } from './locations.api';
import {
  LocationFilters,
  LocationListResponse,
  LocationView,
} from './locations.models';
import { LocationsListPage } from './locations-list-page';

const SEDE: LocationView = {
  id: 'loc-1',
  code: 'UBI-001',
  name: 'Sede Lima',
  type: 'SEDE',
  parentId: null,
  address: 'Av. Siempre Viva 123',
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  parent: null,
  counts: { children: 2, extinguishers: 0 },
};

const ALMACEN: LocationView = {
  id: 'loc-2',
  code: 'UBI-002',
  name: 'Almacén central',
  type: 'ALMACEN',
  parentId: 'loc-1',
  address: null,
  active: true,
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  parent: { id: 'loc-1', code: 'UBI-001', name: 'Sede Lima', type: 'SEDE' },
  counts: { children: 0, extinguishers: 0 },
};

const WITH_ASSETS: LocationView = {
  ...ALMACEN,
  id: 'loc-3',
  code: 'UBI-003',
  name: 'Área de producción',
  type: 'AREA',
  active: false,
  counts: { children: 0, extinguishers: 3 },
};

const LIST_RESPONSE: LocationListResponse = {
  data: [SEDE, ALMACEN, WITH_ASSETS],
  meta: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
};

class LocationsApiStub {
  list = vi.fn<(filters: LocationFilters) => Observable<LocationListResponse>>();
  deactivate = vi.fn<(id: string) => Observable<void>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['locations.read', 'locations.manage'],
): {
  fixture: ComponentFixture<LocationsListPage>;
  page: LocationsListPage;
  api: LocationsApiStub;
  router: Router;
} {
  const api = new LocationsApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));
  api.deactivate.mockReturnValue(of(undefined));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [LocationsListPage],
    providers: [
      provideRouter([]),
      { provide: LocationsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(LocationsListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<LocationsListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('LocationsListPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it('lee los filtros de la URL y lista las ubicaciones', () => {
    const { fixture, api } = setup({
      search: 'sede',
      type: 'ALMACEN',
      active: 'true',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith({
      search: 'sede',
      type: 'ALMACEN',
      active: 'true',
      page: 2,
    });

    const content = text(fixture);
    expect(content).toContain('Sede Lima');
    expect(content).toContain('Almacén central');
    expect(content).toContain('Sin padre');
    expect(content).toContain('Sede Lima (UBI-001)');
    expect(content).toContain('3 extintores · 0 sububicaciones');
    expect(content).toContain('Mostrando 3 de 3 ubicaciones.');
  });

  it('aplica el formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      search: '  taller  ',
      type: 'TALLER',
      active: 'false',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { search: 'taller', type: 'TALLER', active: 'false' },
      }),
    );
  });

  it('no ofrece desactivar ubicaciones con extintores', () => {
    const { page, api } = setup();

    expect(page.canDeactivate(WITH_ASSETS)).toBe(false);

    page.openDeactivate(WITH_ASSETS);
    expect(page.deactivateTarget()).toBeNull();

    page.openDeactivate(ALMACEN);
    expect(page.deactivateTarget()?.id).toBe('loc-2');

    page.confirmDeactivate();
    expect(api.deactivate).toHaveBeenCalledWith('loc-2');
    expect(page.deactivateTarget()).toBeNull();
  });

  it('muestra el motivo del servidor al no poder desactivar', () => {
    const { fixture, page, api } = setup();
    api.deactivate.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'CONFLICT',
            'No se puede desactivar: la sede tiene ubicaciones activas.',
          ),
      ),
    );

    page.openDeactivate(ALMACEN);
    page.confirmDeactivate();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No se puede desactivar: la sede tiene ubicaciones activas.',
    );
  });

  it('oculta las acciones sin el permiso locations.manage', () => {
    const { fixture } = setup({}, ['locations.read']);
    const host = fixture.nativeElement as HTMLElement;

    expect(text(fixture)).not.toContain('Nueva ubicación');
    expect(host.querySelectorAll('.admin__action-button').length).toBe(0);
    expect(host.querySelectorAll('.admin__action-link').length).toBe(0);
  });

  it('cambia de página conservando los filtros', () => {
    const { page, router } = setup({ search: 'sede' });

    page.changePage(3);

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { search: 'sede', page: '3' },
      }),
    );
  });
});
