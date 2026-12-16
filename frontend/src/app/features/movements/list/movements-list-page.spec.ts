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
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import {
  Movement,
  MovementFilters,
  MovementListResponse,
} from '../movements.models';
import { MovementsListPage } from './movements-list-page';

const MOVEMENT: Movement = {
  id: 'mov-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 2,
  type: 'SALIDA',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'loc-1',
    externalPartyId: null,
    label: 'Almacén Central (UBI-000002)',
  },
  destination: {
    kind: 'LOCATION',
    locationId: 'loc-2',
    externalPartyId: null,
    label: 'Área de Desarrollo (UBI-000003)',
  },
  movedAt: '2026-11-20T15:00:00.000Z',
  createdAt: '2026-11-20T15:01:00.000Z',
  requestedBy: 'Jefatura',
  authorizedBy: null,
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  reason: 'Asignación operativa',
  documentRef: null,
  notes: null,
  correctsMovementId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  captureMode: 'ONLINE',
  batch: null,
};

const LIST_RESPONSE: MovementListResponse = {
  data: [MOVEMENT],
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
          id: 'loc-1',
          code: 'UBI-000002',
          name: 'Almacén Central',
          type: 'ALMACEN',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
        {
          id: 'loc-2',
          code: 'UBI-000003',
          name: 'Área de Desarrollo',
          type: 'AREA',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
      ],
    },
  ],
};

class MovementsApiStub {
  list = vi.fn<
    (filters: MovementFilters) => Observable<MovementListResponse>
  >();
}

class ExtinguishersApiStub {
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

function setup(params: Record<string, string> = {}): {
  fixture: ComponentFixture<MovementsListPage>;
  page: MovementsListPage;
  api: MovementsApiStub;
  router: Router;
} {
  const api = new MovementsApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementsListPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MovementsListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MovementsListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementsListPage', () => {
  it('lee los filtros de la URL y muestra los movimientos', () => {
    const { fixture, api } = setup({
      assetCode: 'EXT-000001',
      type: 'SALIDA',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        assetCode: 'EXT-000001',
        type: 'SALIDA',
        page: 2,
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Salida');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(content).toContain('Área de Desarrollo (UBI-000003)');
    expect(content).toContain('Ana Admin');
    expect(content).toContain('Mostrando 1 de 1 movimientos.');
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      assetCode: '  EXT-9 ',
      type: 'TRASLADO',
      locationId: '',
      from: '2026-11-01',
      to: '',
      sort: 'movedAt',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          assetCode: 'EXT-9',
          type: 'TRASLADO',
          from: '2026-11-01',
          sort: 'movedAt',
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

  it('enlaza el activo y el detalle del movimiento', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/extintores/ext-1"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('a[href="/app/movimientos/mov-1"]'),
    ).not.toBeNull();
  });
});
