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
  CreateMovementPayload,
  Movement,
  MovementOperationResponse,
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

function movementFor(id: string): Movement {
  return {
    id: `mov-${id}`,
    extinguisher: { id, assetCode: `EXT-${id}` },
    assetSequence: 2,
    type: 'SALIDA',
    entrySource: null,
    origin: {
      kind: 'LOCATION',
      locationId: 'wh-a',
      externalPartyId: null,
      label: 'UBI-000002 - Almacén A',
    },
    destination: {
      kind: 'LOCATION',
      locationId: 'area-a',
      externalPartyId: null,
      label: 'UBI-000003 - Área A',
    },
    movedAt: '2026-11-20T15:30:00.000Z',
    createdAt: '2026-11-20T15:31:00.000Z',
    requestedBy: 'Jefatura',
    authorizedBy: null,
    deliveredBy: 'Almacén',
    receivedBy: 'Área',
    reason: 'Asignación masiva de prueba',
    documentRef: null,
    notes: null,
    correctsMovementId: null,
    createdBy: { id: 'user-1', fullName: 'Ana Admin' },
    captureMode: 'ONLINE',
  };
}

class MovementsApiStub {
  create = vi.fn<
    (
      extinguisherId: string,
      payload: CreateMovementPayload,
      idempotencyKey: string,
    ) => Observable<MovementOperationResponse>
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
  api.create.mockImplementation((id) =>
    of({
      movement: movementFor(id),
      extinguisher: items.find((item) => item.id === id) ?? items[0],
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
    documentRef: '',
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

  it('registra un movimiento por activo con su origen y versión', () => {
    const { page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({ destinationLocationId: 'area-a' });

    page.requestConfirmation();
    expect(api.create).not.toHaveBeenCalled();
    expect(page.confirmOpen()).toBe(true);

    page.confirm();

    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create).toHaveBeenCalledWith(
      'a',
      {
        type: 'SALIDA',
        originLocationId: 'wh-a',
        destinationLocationId: 'area-a',
        movedAt: new Date('2026-11-20T10:30:00').toISOString(),
        requestedBy: 'Jefatura E2E',
        deliveredBy: 'Almacén E2E',
        receivedBy: 'Área E2E',
        reason: 'Asignación masiva de prueba',
        rowVersion: 4,
      },
      expect.any(String),
    );
    expect(api.create).toHaveBeenCalledWith(
      'b',
      expect.objectContaining({
        originLocationId: 'wh-b',
        destinationLocationId: 'area-a',
        rowVersion: 4,
      }),
      expect.any(String),
    );
    expect(page.succeededCount()).toBe(2);
    expect(page.allDone()).toBe(true);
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

    expect(api.create).toHaveBeenCalledWith(
      'a',
      expect.not.objectContaining({ requestedBy: expect.anything() }),
      expect.any(String),
    );
  });

  it('conserva los éxitos y reintenta solo los pendientes', () => {
    const { fixture, page, api } = setup(WAREHOUSE_ITEMS);
    fillValidForm(page);
    page.form.patchValue({ destinationLocationId: 'area-a' });

    api.create.mockImplementation((id) =>
      id === 'b'
        ? throwError(
            () =>
              new ApiClientError(
                409,
                'CONCURRENCY_CONFLICT',
                'Otro usuario modificó el registro',
              ),
          )
        : of({
            movement: movementFor(id),
            extinguisher: WAREHOUSE_ITEMS[0],
          }),
    );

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

    expect(
      api.create.mock.calls.filter((call) => call[0] === 'a'),
    ).toHaveLength(1);
    expect(
      api.create.mock.calls.filter((call) => call[0] === 'b'),
    ).toHaveLength(2);
  });

  it('muestra el estado vacío sin identificadores', () => {
    const { fixture, page } = setup([], '');

    expect(page.items()).toHaveLength(0);
    expect(text(fixture)).toContain(
      'No hay extintores seleccionados. Vuelve al inventario y elige al menos uno.',
    );
  });
});
