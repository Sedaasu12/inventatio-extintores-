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
  ExtinguisherTypeFilters,
  ExtinguisherTypeListResponse,
  ExtinguisherTypeView,
} from '../catalogs.models';
import { ExtinguisherTypesListPage } from './extinguisher-types-list-page';

const PQS: ExtinguisherTypeView = {
  id: 'type-1',
  code: 'PQS-6',
  name: 'PQS 6 kg',
  agent: 'Polvo químico seco',
  nominalCapacity: '6.00',
  capacityUnit: 'KG',
  usefulLifeYears: 20,
  description: 'Uso general',
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  extinguisherCount: 4,
};

const CO2: ExtinguisherTypeView = {
  id: 'type-2',
  code: 'CO2-5',
  name: 'CO2 5 lb',
  agent: 'Dióxido de carbono',
  nominalCapacity: '5.00',
  capacityUnit: 'LB',
  usefulLifeYears: null,
  description: null,
  active: false,
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  extinguisherCount: 0,
};

const LIST_RESPONSE: ExtinguisherTypeListResponse = {
  data: [PQS, CO2],
  meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};

class CatalogsApiStub {
  listTypes =
    vi.fn<
      (filters: ExtinguisherTypeFilters) => Observable<ExtinguisherTypeListResponse>
    >();
  updateType = vi.fn<(id: string, payload: { active: boolean }) => Observable<unknown>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['catalogs.read', 'catalogs.manage'],
): {
  fixture: ComponentFixture<ExtinguisherTypesListPage>;
  page: ExtinguisherTypesListPage;
  api: CatalogsApiStub;
  router: Router;
} {
  const api = new CatalogsApiStub();
  api.listTypes.mockReturnValue(of(LIST_RESPONSE));
  api.updateType.mockReturnValue(of({}));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [ExtinguisherTypesListPage],
    providers: [
      provideRouter([]),
      { provide: CatalogsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(ExtinguisherTypesListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<ExtinguisherTypesListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('ExtinguisherTypesListPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it('lee los filtros de la URL y lista los tipos de extintor', () => {
    const { fixture, api } = setup({
      search: 'pqs',
      active: 'true',
      page: '2',
    });

    expect(api.listTypes).toHaveBeenCalledWith({
      search: 'pqs',
      active: 'true',
      page: 2,
    });

    const content = text(fixture);
    expect(content).toContain('PQS 6 kg');
    expect(content).toContain('Polvo químico seco');
    expect(content).toContain('6 kg');
    expect(content).toContain('20 años');
    expect(content).toContain('CO2 5 lb');
    expect(content).toContain('Sin definir');
    expect(content).toContain('Mostrando 2 de 2 tipos.');
  });

  it('aplica el formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({ search: '  pqs  ', active: 'false' });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { search: 'pqs', active: 'false' },
      }),
    );
  });

  it('desactiva y reactiva un tipo de extintor', () => {
    const { page, api } = setup();

    page.openDeactivate(PQS);
    expect(page.deactivateTarget()?.id).toBe('type-1');

    page.confirmDeactivate();
    expect(api.updateType).toHaveBeenCalledWith('type-1', { active: false });
    expect(page.deactivateTarget()).toBeNull();

    page.reactivate(CO2);
    expect(api.updateType).toHaveBeenCalledWith('type-2', { active: true });
  });

  it('no ofrece desactivar un tipo ya inactivo', () => {
    const { page } = setup();

    page.openDeactivate(CO2);

    expect(page.deactivateTarget()).toBeNull();
  });

  it('muestra el motivo del servidor al fallar la acción', () => {
    const { fixture, page, api } = setup();
    api.updateType.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'CONFLICT',
            'No se puede desactivar: el tipo tiene extintores activos.',
          ),
      ),
    );

    page.openDeactivate(PQS);
    page.confirmDeactivate();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No se puede desactivar: el tipo tiene extintores activos.',
    );
  });

  it('oculta las acciones sin el permiso catalogs.manage', () => {
    const { fixture } = setup({}, ['catalogs.read']);
    const host = fixture.nativeElement as HTMLElement;

    expect(text(fixture)).not.toContain('Nuevo tipo');
    expect(host.querySelectorAll('.admin__action-button').length).toBe(0);
    expect(host.querySelectorAll('.admin__action-link').length).toBe(0);
  });

  it('cambia de página conservando los filtros', () => {
    const { page, router } = setup({ search: 'pqs' });

    page.changePage(3);

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { search: 'pqs', page: '3' },
      }),
    );
  });
});
