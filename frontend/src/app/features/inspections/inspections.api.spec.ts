import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { InspectionsApi } from './inspections.api';
import {
  CreateInspectionPayload,
  InspectionFilters,
  defaultInspectionFilters,
} from './inspections.models';

const CREATE_PAYLOAD: CreateInspectionPayload = {
  inspectedAt: '2026-11-21T15:00:00.000Z',
  inspectorName: 'Ana Torres',
  result: 'APROBADO',
  nextDueDate: '2027-05-10',
  checklist: { presion: 'OK' },
};

function filters(
  overrides: Partial<InspectionFilters> = {},
): InspectionFilters {
  return { ...defaultInspectionFilters(), ...overrides };
}

function setup(): {
  service: InspectionsApi;
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
} {
  const get = vi.fn(() => of({ data: [], meta: {} }));
  const post = vi.fn(() => of({}));
  TestBed.configureTestingModule({
    providers: [
      InspectionsApi,
      { provide: ApiClient, useValue: { get, post } },
    ],
  });
  return { service: TestBed.inject(InspectionsApi), get, post };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('InspectionsApi', () => {
  it('envía la paginación y solo los filtros informados', () => {
    const { service, get } = setup();

    subscribe(service.list(filters({ assetCode: 'EXT-1', page: 2 })));

    expect(get).toHaveBeenCalledWith('/inspections', {
      params: {
        page: 2,
        pageSize: 20,
        assetCode: 'EXT-1',
        result: undefined,
        inspectedFrom: undefined,
        inspectedTo: undefined,
        sort: '-inspectedAt',
      },
    });
  });

  it('envía resultado, rango de fechas y orden', () => {
    const { service, get } = setup();

    subscribe(
      service.list(
        filters({
          result: 'RECHAZADO',
          inspectedFrom: '2026-11-01',
          inspectedTo: '2026-11-30',
          sort: 'inspectedAt',
        }),
      ),
    );

    expect(get).toHaveBeenCalledWith('/inspections', {
      params: expect.objectContaining({
        result: 'RECHAZADO',
        inspectedFrom: '2026-11-01',
        inspectedTo: '2026-11-30',
        sort: 'inspectedAt',
      }),
    });
  });

  it('consulta el detalle por identificador', () => {
    const { service, get } = setup();

    subscribe(service.get('inspection-1'));

    expect(get).toHaveBeenCalledWith('/inspections/inspection-1');
  });

  it('registra la inspección con la clave de idempotencia', () => {
    const { service, post } = setup();

    subscribe(service.create('ext-1', CREATE_PAYLOAD, 'idem-1'));

    expect(post).toHaveBeenCalledWith(
      '/extinguishers/ext-1/inspections',
      CREATE_PAYLOAD,
      { headers: { 'Idempotency-Key': 'idem-1' } },
    );
  });
});
