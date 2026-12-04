import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { CatalogsApi } from './catalogs.api';
import { defaultPartyFilters, defaultTypeFilters } from './catalogs.models';

interface ApiStub {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
}

function setup(): { service: CatalogsApi; api: ApiStub } {
  const api: ApiStub = {
    get: vi.fn(() => of({})),
    post: vi.fn(() => of({})),
    patch: vi.fn(() => of({})),
  };
  TestBed.configureTestingModule({
    providers: [CatalogsApi, { provide: ApiClient, useValue: api }],
  });
  return { service: TestBed.inject(CatalogsApi), api };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('CatalogsApi', () => {
  it('lista tipos de extintor con filtros de servidor y paginación', () => {
    const { service, api } = setup();

    subscribe(service.listTypes({ search: 'pqs', active: 'true', page: 2 }));

    expect(api.get).toHaveBeenCalledWith('/extinguisher-types', {
      params: {
        search: 'pqs',
        active: 'true',
        page: 2,
        pageSize: 20,
      },
    });
  });

  it('omite los filtros vacíos del listado de tipos', () => {
    const { service, api } = setup();

    subscribe(service.listTypes(defaultTypeFilters()));

    expect(api.get).toHaveBeenCalledWith('/extinguisher-types', {
      params: {
        search: undefined,
        active: undefined,
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('consulta, crea y actualiza tipos de extintor', () => {
    const { service, api } = setup();

    subscribe(service.getType('type-1'));
    subscribe(
      service.createType({
        code: 'PQS-6',
        name: 'PQS 6 kg',
        agent: 'Polvo químico seco',
        nominalCapacity: 6,
        capacityUnit: 'KG',
      }),
    );
    subscribe(service.updateType('type-1', { usefulLifeYears: 20 }));

    expect(api.get).toHaveBeenCalledWith('/extinguisher-types/type-1');
    expect(api.post).toHaveBeenCalledWith('/extinguisher-types', {
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
    });
    expect(api.patch).toHaveBeenCalledWith('/extinguisher-types/type-1', {
      usefulLifeYears: 20,
    });
  });

  it('lista contrapartes externas con filtros de servidor y paginación', () => {
    const { service, api } = setup();

    subscribe(
      service.listParties({
        search: 'taller',
        active: 'false',
        partyType: 'TALLER',
        page: 3,
      }),
    );

    expect(api.get).toHaveBeenCalledWith('/external-parties', {
      params: {
        search: 'taller',
        active: 'false',
        partyType: 'TALLER',
        page: 3,
        pageSize: 20,
      },
    });
  });

  it('omite los filtros vacíos del listado de contrapartes', () => {
    const { service, api } = setup();

    subscribe(service.listParties(defaultPartyFilters()));

    expect(api.get).toHaveBeenCalledWith('/external-parties', {
      params: {
        search: undefined,
        active: undefined,
        partyType: undefined,
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('consulta, crea y actualiza contrapartes externas', () => {
    const { service, api } = setup();

    subscribe(service.getParty('party-1'));
    subscribe(
      service.createParty({
        code: 'PRV-001',
        name: 'Taller Central',
        partyType: 'TALLER',
      }),
    );
    subscribe(service.updateParty('party-1', { active: false }));

    expect(api.get).toHaveBeenCalledWith('/external-parties/party-1');
    expect(api.post).toHaveBeenCalledWith('/external-parties', {
      code: 'PRV-001',
      name: 'Taller Central',
      partyType: 'TALLER',
    });
    expect(api.patch).toHaveBeenCalledWith('/external-parties/party-1', {
      active: false,
    });
  });
});
