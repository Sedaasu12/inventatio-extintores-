import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { LocationsApi } from './locations.api';
import { defaultLocationFilters, parentOptions } from './locations.models';

interface ApiStub {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
}

function setup(): { service: LocationsApi; api: ApiStub } {
  const api: ApiStub = {
    get: vi.fn(() => of({})),
    post: vi.fn(() => of({})),
    patch: vi.fn(() => of({})),
  };
  TestBed.configureTestingModule({
    providers: [LocationsApi, { provide: ApiClient, useValue: api }],
  });
  return { service: TestBed.inject(LocationsApi), api };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('LocationsApi', () => {
  it('lista ubicaciones con filtros de servidor y paginación', () => {
    const { service, api } = setup();

    subscribe(
      service.list({
        search: 'planta',
        type: 'ALMACEN',
        active: 'true',
        page: 2,
      }),
    );

    expect(api.get).toHaveBeenCalledWith('/locations', {
      params: {
        search: 'planta',
        type: 'ALMACEN',
        active: 'true',
        page: 2,
        pageSize: 20,
      },
    });
  });

  it('omite los filtros vacíos del listado', () => {
    const { service, api } = setup();

    subscribe(service.list(defaultLocationFilters()));

    expect(api.get).toHaveBeenCalledWith('/locations', {
      params: {
        search: undefined,
        type: undefined,
        active: undefined,
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('consulta solo sedes activas para el selector de padre', () => {
    const { service, api } = setup();

    subscribe(service.tree());

    expect(api.get).toHaveBeenCalledWith('/locations', {
      params: { tree: true, active: 'true' },
    });
  });

  it('crea, actualiza y desactiva ubicaciones', () => {
    const { service, api } = setup();

    subscribe(
      service.create({
        name: 'Almacén central',
        type: 'ALMACEN',
        parentId: 'sede-1',
      }),
    );
    subscribe(service.update('loc-1', { name: 'Almacén principal' }));
    subscribe(service.deactivate('loc-1'));

    expect(api.post).toHaveBeenCalledWith('/locations', {
      name: 'Almacén central',
      type: 'ALMACEN',
      parentId: 'sede-1',
    });
    expect(api.patch).toHaveBeenCalledWith('/locations/loc-1', {
      name: 'Almacén principal',
    });
    expect(api.post).toHaveBeenCalledWith(
      '/locations/loc-1/deactivate',
      {},
    );
  });

  it('extrae solo los datos de padre del árbol', () => {
    const options = parentOptions([
      {
        id: 'sede-1',
        code: 'UBI-001',
        name: 'Sede Lima',
        type: 'SEDE',
        parentId: null,
        address: null,
        active: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        parent: null,
        counts: { children: 2, extinguishers: 0 },
        children: [],
      },
    ]);

    expect(options).toEqual([
      { id: 'sede-1', code: 'UBI-001', name: 'Sede Lima', type: 'SEDE' },
    ]);
  });
});
