import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { MovementsApi } from './movements.api';
import {
  CreateMovementBatchPayload,
  CreateMovementPayload,
  MovementBatchFilters,
  MovementFilters,
  defaultMovementBatchFilters,
  defaultMovementFilters,
} from './movements.models';

const CREATE_PAYLOAD: CreateMovementPayload = {
  type: 'SALIDA',
  originLocationId: 'loc-1',
  destinationLocationId: 'loc-2',
  movedAt: '2026-11-20T15:00:00.000Z',
  requestedBy: 'Jefatura',
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  reason: 'Asignación operativa',
  rowVersion: 3,
};

const CREATE_BATCH_PAYLOAD: CreateMovementBatchPayload = {
  type: 'SALIDA',
  destinationLocationId: 'loc-2',
  movedAt: '2026-11-20T15:00:00.000Z',
  requestedBy: 'Jefatura',
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  reason: 'Asignación operativa',
  documentRef: 'ACTA-LOTE-1',
  items: [
    { extinguisherId: 'ext-1', originLocationId: 'loc-1', rowVersion: 3 },
    { extinguisherId: 'ext-2', originLocationId: 'loc-1', rowVersion: 5 },
  ],
};

function filters(
  overrides: Partial<MovementFilters> = {},
): MovementFilters {
  return { ...defaultMovementFilters(), ...overrides };
}

function batchFilters(
  overrides: Partial<MovementBatchFilters> = {},
): MovementBatchFilters {
  return { ...defaultMovementBatchFilters(), ...overrides };
}

function setup(): {
  service: MovementsApi;
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
} {
  const get = vi.fn(() => of({ data: [], meta: {} }));
  const post = vi.fn(() => of({}));
  TestBed.configureTestingModule({
    providers: [
      MovementsApi,
      { provide: ApiClient, useValue: { get, post } },
    ],
  });
  return { service: TestBed.inject(MovementsApi), get, post };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('MovementsApi', () => {
  it('envía la paginación y solo los filtros informados', () => {
    const { service, get } = setup();

    subscribe(service.list(filters({ assetCode: 'EXT-1', page: 2 })));

    expect(get).toHaveBeenCalledWith('/movements', {
      params: {
        page: 2,
        pageSize: 20,
        assetCode: 'EXT-1',
        type: undefined,
        locationId: undefined,
        from: undefined,
        to: undefined,
        sort: '-movedAt',
      },
    });
  });

  it('envía tipo, ubicación, rango de fechas y orden', () => {
    const { service, get } = setup();

    subscribe(
      service.list(
        filters({
          type: 'TRASLADO',
          locationId: 'loc-1',
          from: '2026-11-01',
          to: '2026-11-30',
          sort: 'movedAt',
        }),
      ),
    );

    expect(get).toHaveBeenCalledWith('/movements', {
      params: expect.objectContaining({
        type: 'TRASLADO',
        locationId: 'loc-1',
        from: '2026-11-01',
        to: '2026-11-30',
        sort: 'movedAt',
      }),
    });
  });

  it('consulta el detalle por identificador', () => {
    const { service, get } = setup();

    subscribe(service.get('mov-1'));

    expect(get).toHaveBeenCalledWith('/movements/mov-1');
  });

  it('registra el movimiento con la clave de idempotencia', () => {
    const { service, post } = setup();

    subscribe(service.create('ext-1', CREATE_PAYLOAD, 'idem-1'));

    expect(post).toHaveBeenCalledWith(
      '/extinguishers/ext-1/movements',
      CREATE_PAYLOAD,
      { headers: { 'Idempotency-Key': 'idem-1' } },
    );
  });

  it('registra el lote en una sola llamada con idempotencia', () => {
    const { service, post } = setup();

    subscribe(service.createBatch(CREATE_BATCH_PAYLOAD, 'idem-batch-1'));

    expect(post).toHaveBeenCalledWith(
      '/movement-batches',
      CREATE_BATCH_PAYLOAD,
      { headers: { 'Idempotency-Key': 'idem-batch-1' } },
    );
  });

  it('lista lotes con paginación y solo los filtros informados', () => {
    const { service, get } = setup();

    subscribe(
      service.listBatches(
        batchFilters({ batchCode: 'LOTE-000001', page: 2 }),
      ),
    );

    expect(get).toHaveBeenCalledWith('/movement-batches', {
      params: {
        page: 2,
        pageSize: 20,
        batchCode: 'LOTE-000001',
        type: undefined,
        from: undefined,
        to: undefined,
        sort: '-movedAt',
      },
    });
  });

  it('consulta el detalle del lote por identificador', () => {
    const { service, get } = setup();

    subscribe(service.getBatch('batch-1'));

    expect(get).toHaveBeenCalledWith('/movement-batches/batch-1');
  });
});
