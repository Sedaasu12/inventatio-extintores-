import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../../core/api/api-error';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { CatalogsApi } from '../catalogs.api';
import {
  ExternalPartyFilters,
  ExternalPartyListResponse,
  ExternalPartyView,
} from '../catalogs.models';
import { ExternalPartiesListPage } from './external-parties-list-page';

const TALLER: ExternalPartyView = {
  id: 'party-1',
  code: 'PRV-001',
  name: 'Taller Central',
  partyType: 'TALLER',
  taxId: '20123456789',
  contactName: 'Ana Torres',
  phone: '999888777',
  email: 'ana@taller.pe',
  address: 'Av. Industrial 45',
  notes: null,
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  extinguisherCount: 2,
  maintenanceOrderCount: 1,
};

const PROVEEDOR: ExternalPartyView = {
  id: 'party-2',
  code: 'PRV-002',
  name: 'Proveedor Norte',
  partyType: 'PROVEEDOR',
  taxId: null,
  contactName: null,
  phone: null,
  email: null,
  address: null,
  notes: null,
  active: false,
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  extinguisherCount: 0,
  maintenanceOrderCount: 0,
};

const LIST_RESPONSE: ExternalPartyListResponse = {
  data: [TALLER, PROVEEDOR],
  meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};

class CatalogsApiStub {
  listParties =
    vi.fn<(filters: ExternalPartyFilters) => Observable<ExternalPartyListResponse>>();
  updateParty =
    vi.fn<(id: string, payload: { active: boolean }) => Observable<unknown>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['catalogs.read', 'catalogs.manage'],
): {
  fixture: ComponentFixture<ExternalPartiesListPage>;
  page: ExternalPartiesListPage;
  api: CatalogsApiStub;
  router: Router;
} {
  const api = new CatalogsApiStub();
  api.listParties.mockReturnValue(of(LIST_RESPONSE));
  api.updateParty.mockReturnValue(of({}));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [ExternalPartiesListPage],
    providers: [
      provideRouter([]),
      { provide: CatalogsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(ExternalPartiesListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<ExternalPartiesListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('ExternalPartiesListPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it('lee los filtros de la URL y lista las contrapartes', () => {
    const { fixture, api } = setup({
      search: 'taller',
      active: 'false',
      partyType: 'TALLER',
      page: '2',
    });

    expect(api.listParties).toHaveBeenCalledWith({
      search: 'taller',
      active: 'false',
      partyType: 'TALLER',
      page: 2,
    });

    const content = text(fixture);
    expect(content).toContain('Taller Central');
    expect(content).toContain('Taller');
    expect(content).toContain('Ana Torres');
    expect(content).toContain('2 extintores · 1 órdenes');
    expect(content).toContain('Proveedor Norte');
    expect(content).toContain('Sin contacto');
    expect(content).toContain('Mostrando 2 de 2 contrapartes.');
  });

  it('aplica el formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      search: '  taller  ',
      active: 'true',
      partyType: 'PROVEEDOR',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          search: 'taller',
          active: 'true',
          partyType: 'PROVEEDOR',
        },
      }),
    );
  });

  it('desactiva y reactiva una contraparte', () => {
    const { page, api } = setup();

    page.openDeactivate(TALLER);
    expect(page.deactivateTarget()?.id).toBe('party-1');

    page.confirmDeactivate();
    expect(api.updateParty).toHaveBeenCalledWith('party-1', { active: false });
    expect(page.deactivateTarget()).toBeNull();

    page.reactivate(PROVEEDOR);
    expect(api.updateParty).toHaveBeenCalledWith('party-2', { active: true });
  });

  it('no ofrece desactivar una contraparte ya inactiva', () => {
    const { page } = setup();

    page.openDeactivate(PROVEEDOR);

    expect(page.deactivateTarget()).toBeNull();
  });

  it('muestra el motivo del servidor al fallar la acción', () => {
    const { fixture, page, api } = setup();
    api.updateParty.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'CONFLICT',
            'No se puede desactivar: la contraparte tiene órdenes abiertas.',
          ),
      ),
    );

    page.openDeactivate(TALLER);
    page.confirmDeactivate();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No se puede desactivar: la contraparte tiene órdenes abiertas.',
    );
  });

  it('oculta las acciones sin el permiso catalogs.manage', () => {
    const { fixture } = setup({}, ['catalogs.read']);
    const host = fixture.nativeElement as HTMLElement;

    expect(text(fixture)).not.toContain('Nueva contraparte');
    expect(host.querySelectorAll('.admin__action-button').length).toBe(0);
    expect(host.querySelectorAll('.admin__action-link').length).toBe(0);
  });

  it('cambia de página conservando los filtros', () => {
    const { page, router } = setup({ search: 'taller' });

    page.changePage(3);

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { search: 'taller', page: '3' },
      }),
    );
  });
});
