import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LocationNode,
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import {
  CreateMovementBatchPayload,
  MovementBatch,
  MovementBatchItemResult,
  MovementBatchOperationResponse,
} from '../movements.models';
import { BulkMovementPage } from './bulk-movement-page';

function location(
  id: string,
  code: string,
  name: string,
  type: LocationNode['type'],
  children: LocationNode[] = [],
): LocationNode {
  return {
    id,
    code,
    name,
    type,
    parentId: type === 'SEDE' ? null : 'sede-1',
    address: null,
    active: true,
    children,
  };
}

const WAREHOUSE_A = location('wh-a', 'UBI-000002', 'Almacén A', 'ALMACEN');
const WAREHOUSE_B = location('wh-b', 'UBI-000004', 'Almacén B', 'ALMACEN');
const AREA_A = location('area-a', 'UBI-000003', 'Área A', 'AREA');
const SEDE = location('sede-1', 'UBI-000001', 'Sede Central', 'SEDE', [
  WAREHOUSE_A,
  AREA_A,
  WAREHOUSE_B,
]);

const LOCATIONS: LocationTreeResponse = { data: [SEDE] };

function asset(
  id: string,
  assetCode: string,
  status: ExtinguisherDetail['logisticsStatus'],
  currentLocation: LocationNode,
  condition: ExtinguisherDetail['technicalCondition'] = 'OPERATIVO',
): ExtinguisherDetail {
  return {
    id,
    assetCode,
    serialNumber: null,
    type: {
      id: 'type-1',
      code: 'PQS-6',
      name: 'Polvo químico seco 6 kg',
      agent: 'PQS',
      nominalCapacity: '6.00',
      capacityUnit: 'KG',
      usefulLifeYears: 10,
    },
    brand: null,
    model: null,
    capacityValue: '6.00',
    capacityUnit: 'KG',
    manufactureDate: null,
    acquiredAt: null,
    commissionedAt: null,
    manufacturerExpiryDate: null,
    logisticsStatus: status,
    technicalCondition: condition,
    placementType: 'INTERNAL',
    currentLocation,
    currentExternalParty: null,
    currentSince: '2026-11-01T12:00:00.000Z',
    retiredAt: null,
    notes: null,
    rowVersion: 4,
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-02T12:00:00.000Z',
    dueDates: [],
    movementCount: 1,
    lastInspection: null,
    openMaintenanceOrder: null,
  };
}

function batchFor(
  payload: CreateMovementBatchPayload,
  id = 'batch-1',
  code = 'LOTE-000001',
): MovementBatch {
  return {
    id,
    code,
    type: payload.type,
    movedAt: payload.movedAt,
    documentRef: payload.documentRef,
    reason: payload.reason,
    notes: payload.notes ?? null,
    requestedBy: payload.requestedBy ?? null,
    authorizedBy: payload.authorizedBy ?? null,
    deliveredBy: payload.deliveredBy,
    receivedBy: payload.receivedBy,
    createdBy: { id: 'user-1', fullName: 'Ana Admin' },
    createdAt: '2026-11-20T15:31:00.000Z',
    itemCount: payload.items.length,
  };
}

function successResults(
  payload: CreateMovementBatchPayload,
  items: ExtinguisherDetail[],
): MovementBatchItemResult[] {
  return payload.items.map((item) => ({
    extinguisherId: item.extinguisherId,
    assetCode:
      items.find((candidate) => candidate.id === item.extinguisherId)
        ?.assetCode ?? 'EXT-000000',
    ok: true,
    movementId: `mov-${item.extinguisherId}`,
    assetSequence: 2,
  }));
}

class MovementsApiStub {
  createBatch = vi.fn<
    (
      payload: CreateMovementBatchPayload,
      idempotencyKey: string,
    ) => Observable<MovementBatchOperationResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

interface Harness {
  fixture: ComponentFixture<BulkMovementPage>;
  page: BulkMovementPage;
  api: MovementsApiStub;
  extinguishers: ExtinguishersApiStub;
}

function setup(
  items: ExtinguisherDetail[],
  ids = items.map((item) => item.id).join(','),
): Harness {
  const api = new MovementsApiStub();
  api.createBatch.mockImplementation((payload) =>
    of({
      batch: batchFor(payload),
      results: successResults(payload, items),
    }),
  );

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockImplementation((id) => {
    const match = items.find((item) => item.id === id);
    return match === undefined
      ? throwError(
          () =>
            new ApiClientError(
              404,
              'ASSET_NOT_FOUND',
              'No existe el extintor',
            ),
        )
      : of(match);
  });
  extinguishers.locations.mockReturnValue(of(LOCATIONS));

  const route = {
    snapshot: {
      queryParamMap: convertToParamMap(ids === '' ? {} : { ids }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [BulkMovementPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(BulkMovementPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, extinguishers };
}

function text(fixture: ComponentFixture<BulkMovementPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fillValidForm(page: BulkMovementPage): void {
  page.form.patchValue({
    movedAt: '2026-11-20T10:30:00',
    requestedBy: 'Jefatura E2E',
    deliveredBy: 'Almacén E2E',
    receivedBy: 'Área E2E',
    reason: 'Asignación masiva de prueba',
    documentRef: 'ACTA-LOTE-001',
    notes: '',
  });
}

const WAREHOUSE_ITEMS = [
  asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
  asset('b', 'EXT-000002', 'EN_ALMACEN', WAREHOUSE_B),
];

describe('BulkMovementPage', () => {
  it('carga los activos, preselecciona la salida y ofrece áreas', () => {
    const { fixture, page } = setup(WAREHOUSE_ITEMS);

    expect(page.items()).toHaveLength(2);
    expect(page.selectedType()).toBe('SALIDA');
    expect(
      page.destinationGroups().flatMap((group) =>
        group.options.map((option) => option.id),
      ),
    ).toEqual(['area-a']);

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('EXT-000002');
    expect(content).toContain('2 extintores seleccionados');
  });

  it('explica por qué no hay tipos cuando los orígenes son mixtos', () => {
    const { fixture, page } = setup([
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'ASIGNADO', AREA_A),
    ]);

    expect(page.selectedType()).toBe('');
    expect(page.noTypes()).toBe(true);
    expect(text(fixture)).toContain(
      'Ninguno de los extintores seleccionados admite un movimiento en este momento.',
    );
  });

  it('solo ofrece traslado a almacén para un no operativo', () => {
    const { page } = setup([
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A, 'NO_OPERATIVO'),
    ]);

    expect(page.selectedType()).toBe('TRASLADO');
    expect(
      page.destinationGroups().flatMap((group) =>
        group.options.map((option) => option.id),
      ),
    ).toEqual(['wh-b']);
  });

  it('exige la referencia documental antes de confirmar', () => {
    const { page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({
      destinationLocationId: 'area-a',
      documentRef: '',
    });

    page.requestConfirmation();

    expect(page.confirmOpen()).toBe(false);
    expect(api.createBatch).not.toHaveBeenCalled();
  });

  it('registra un solo lote con el origen y la versión de cada activo', () => {
    const { fixture, page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({ destinationLocationId: 'area-a' });

    page.requestConfirmation();
    expect(api.createBatch).not.toHaveBeenCalled();
    expect(page.confirmOpen()).toBe(true);

    page.confirm();
    fixture.detectChanges();

    expect(api.createBatch).toHaveBeenCalledTimes(1);
    expect(api.createBatch).toHaveBeenCalledWith(
      {
        type: 'SALIDA',
        destinationLocationId: 'area-a',
        movedAt: new Date('2026-11-20T10:30:00').toISOString(),
        requestedBy: 'Jefatura E2E',
        deliveredBy: 'Almacén E2E',
        receivedBy: 'Área E2E',
        reason: 'Asignación masiva de prueba',
        documentRef: 'ACTA-LOTE-001',
        items: [
          {
            extinguisherId: 'a',
            originLocationId: 'wh-a',
            rowVersion: 4,
          },
          {
            extinguisherId: 'b',
            originLocationId: 'wh-b',
            rowVersion: 4,
          },
        ],
      },
      expect.any(String),
    );
    expect(page.succeededCount()).toBe(2);
    expect(page.allDone()).toBe(true);
    expect(page.createdBatches()).toHaveLength(1);
    expect(text(fixture)).toContain('LOTE-000001');
  });

  it('omite requestedBy en el retorno a almacén', () => {
    const { page, api } = setup([
      asset('a', 'EXT-000001', 'ASIGNADO', AREA_A),
    ]);
    fillValidForm(page);
    page.form.controls.type.setValue('RETORNO_ALMACEN');
    page.form.patchValue({
      destinationLocationId: 'wh-a',
      requestedBy: '',
    });

    page.requestConfirmation();
    page.confirm();

    expect(api.createBatch).toHaveBeenCalledWith(
      expect.not.objectContaining({ requestedBy: expect.anything() }),
      expect.any(String),
    );
  });

  it('conserva los éxitos y reintenta solo los pendientes en un lote nuevo', () => {
    const { fixture, page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({ destinationLocationId: 'area-a' });

    let calls = 0;
    api.createBatch.mockImplementation((payload) => {
      calls += 1;
      if (calls === 1) {
        const [first, second] = payload.items;
        return of({
          batch: batchFor(payload),
          results: [
            {
              extinguisherId: first.extinguisherId,
              assetCode: 'EXT-000001',
              ok: true,
              movementId: `mov-${first.extinguisherId}`,
              assetSequence: 2,
            },
            {
              extinguisherId: second.extinguisherId,
              assetCode: 'EXT-000002',
              ok: false,
              code: 'CONCURRENCY_CONFLICT',
              message: 'Otro usuario modificó el registro',
            },
          ],
        });
      }

      return of({
        batch: batchFor(payload, 'batch-2', 'LOTE-000002'),
        results: successResults(payload, WAREHOUSE_ITEMS),
      });
    });

    page.requestConfirmation();
    page.confirm();
    fixture.detectChanges();

    expect(page.succeededCount()).toBe(1);
    expect(page.allDone()).toBe(false);
    expect(text(fixture)).toContain('1 de 2 movimientos registrados.');
    expect(text(fixture)).toContain(
      'Otro usuario modificó este registro. Recarga e inténtalo de nuevo.',
    );

    page.requestConfirmation();
    page.confirm();
    fixture.detectChanges();

    expect(api.createBatch).toHaveBeenCalledTimes(2);
    const secondPayload = api.createBatch.mock.calls[1]?.[0];
    expect(secondPayload?.items).toHaveLength(1);
    expect(secondPayload?.items[0]?.extinguisherId).toBe('b');
    expect(page.allDone()).toBe(true);
    expect(text(fixture)).toContain('LOTE-000002');
  });

  it('muestra el error por activo cuando ningún extintor se registra', () => {
    const { fixture, page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({ destinationLocationId: 'area-a' });

    api.createBatch.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'VALIDATION_ERROR',
            'Ningún extintor de la selección pudo registrarse.',
            {
              items: [
                {
                  extinguisherId: 'a',
                  assetCode: null,
                  ok: false,
                  code: 'ORIGIN_MISMATCH',
                  message: 'El origen no coincide con la ubicación actual.',
                },
                {
                  extinguisherId: 'b',
                  assetCode: null,
                  ok: false,
                  code: 'STALE_VERSION',
                  message: 'La versión del activo está desactualizada.',
                },
              ],
            },
          ),
      ),
    );

    page.requestConfirmation();
    page.confirm();
    fixture.detectChanges();

    expect(page.succeededCount()).toBe(0);
    expect(page.allDone()).toBe(false);
    expect(page.results()).toHaveLength(2);
    expect(text(fixture)).toContain(
      'Ningún extintor se registró. Revisa el motivo de cada uno y vuelve a intentarlo.',
    );
  });

  it('muestra el estado vacío sin identificadores', () => {
    const { fixture, page } = setup([], '');

    expect(page.items()).toHaveLength(0);
    expect(text(fixture)).toContain(
      'No hay extintores seleccionados. Vuelve al inventario y elige al menos uno.',
    );
  });
});
