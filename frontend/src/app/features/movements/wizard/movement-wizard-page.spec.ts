import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import {
  OfflineDraftService,
  SaveDraftInput,
  SaveDraftResult,
} from '../../../core/offline/offline-draft.service';
import { CachedScope } from '../../../core/offline/offline-store.service';
import { SyncScopeView } from '../../../core/offline/sync.models';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import {
  CreateMovementPayload,
  Movement,
  MovementOperationResponse,
} from '../movements.models';
import { MovementWizardPage } from './movement-wizard-page';

const DETAIL: ExtinguisherDetail = {
  id: 'ext-1',
  assetCode: 'EXT-000001',
  serialNumber: 'SN-001',
  type: {
    id: 'type-1',
    code: 'PQS-6',
    name: 'Polvo químico seco 6 kg',
    agent: 'PQS',
    nominalCapacity: '6.00',
    capacityUnit: 'KG',
    usefulLifeYears: 10,
  },
  brand: 'Marca',
  model: 'Modelo',
  capacityValue: '6.00',
  capacityUnit: 'KG',
  manufactureDate: null,
  acquiredAt: null,
  commissionedAt: null,
  manufacturerExpiryDate: null,
  logisticsStatus: 'EN_ALMACEN',
  technicalCondition: 'OPERATIVO',
  placementType: 'INTERNAL',
  currentLocation: {
    id: 'loc-1',
    code: 'UBI-000002',
    name: 'Almacén Central',
    type: 'ALMACEN',
    parentId: 'sede-1',
  },
  currentExternalParty: null,
  currentSince: '2026-11-01T12:00:00.000Z',
  retiredAt: null,
  notes: null,
  rowVersion: 3,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-02T12:00:00.000Z',
  dueDates: [],
  movementCount: 1,
  lastInspection: null,
  openMaintenanceOrder: null,
};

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
  movedAt: '2026-11-20T15:30:00.000Z',
  createdAt: '2026-11-20T15:31:00.000Z',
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
        {
          id: 'loc-3',
          code: 'UBI-000004',
          name: 'Área de Producción',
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

class OfflineDraftStub {
  loadScope = vi.fn<() => Promise<CachedScope | null>>();
  save = vi.fn<(input: SaveDraftInput) => Promise<SaveDraftResult>>();
}

function cachedScope(detail: ExtinguisherDetail): CachedScope {
  const scope: SyncScopeView = {
    serverTime: '2026-12-04T15:00:00.000Z',
    user: {
      id: 'user-1',
      email: 'almacen@site.local',
      fullName: 'Encargado',
      roles: ['ALMACEN'],
      permissions: ['movements.create'],
    },
    device: {
      id: 'device-1',
      code: 'DIS-000001',
      label: 'Tablet',
      active: true,
      lastSyncAt: null,
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
      syncWindow: {
        windowDays: 7,
        anchorAt: '2026-12-01T08:00:00.000Z',
        expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
        remainingMs: 6 * 24 * 60 * 60 * 1000,
        withinWindow: true,
      },
    },
    syncWindow: {
      windowDays: 7,
      anchorAt: '2026-12-01T08:00:00.000Z',
      expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
      remainingMs: 6 * 24 * 60 * 60 * 1000,
      withinWindow: true,
    },
    locations: [
      {
        id: 'sede-1',
        code: 'UBI-000001',
        name: 'Sede Central',
        type: 'SEDE',
        parentId: null,
        active: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
      {
        id: 'loc-1',
        code: 'UBI-000002',
        name: 'Almacén Central',
        type: 'ALMACEN',
        parentId: 'sede-1',
        active: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
      {
        id: 'loc-2',
        code: 'UBI-000003',
        name: 'Área de Desarrollo',
        type: 'AREA',
        parentId: 'sede-1',
        active: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
    ],
    extinguisherTypes: [],
    externalParties: [],
    extinguishers: [
      {
        id: detail.id,
        assetCode: detail.assetCode,
        serialNumber: detail.serialNumber,
        type: {
          id: detail.type.id,
          code: detail.type.code,
          name: detail.type.name,
          agent: detail.type.agent,
          nominalCapacity: detail.type.nominalCapacity,
          capacityUnit: detail.type.capacityUnit,
        },
        brand: detail.brand,
        model: detail.model,
        capacityValue: detail.capacityValue,
        capacityUnit: detail.capacityUnit,
        logisticsStatus: detail.logisticsStatus,
        technicalCondition: detail.technicalCondition,
        placementType: detail.placementType,
        currentLocation: detail.currentLocation,
        currentExternalParty: detail.currentExternalParty,
        currentSince: detail.currentSince,
        retiredAt: detail.retiredAt,
        rowVersion: detail.rowVersion,
        updatedAt: detail.updatedAt,
      },
    ],
  };
  return {
    scope,
    deviceId: 'device-1',
    serverTime: '2026-12-04T15:00:00.000Z',
    lastSyncAt: null,
    savedAt: '2026-12-04T15:00:00.000Z',
    expiresAt: scope.syncWindow.expiresAt,
  };
}

function setup(
  detail: ExtinguisherDetail = DETAIL,
  tipo = 'SALIDA',
): {
  fixture: ComponentFixture<MovementWizardPage>;
  page: MovementWizardPage;
  api: MovementsApiStub;
  extinguishers: ExtinguishersApiStub;
  offline: OfflineDraftStub;
  router: Router;
} {
  const api = new MovementsApiStub();
  api.create.mockReturnValue(
    of({ movement: MOVEMENT, extinguisher: DETAIL }),
  );

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(detail));
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const offline = new OfflineDraftStub();
  offline.loadScope.mockResolvedValue(cachedScope(detail));
  offline.save.mockResolvedValue({
    ok: true,
    clientUuid: 'draft-1',
    deviceId: 'device-1',
  });

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: detail.id, tipo }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementWizardPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: OfflineDraftService, useValue: offline },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MovementWizardPage);
  fixture.detectChanges();

  return {
    fixture,
    page: fixture.componentInstance,
    api,
    extinguishers,
    offline,
    router,
  };
}

function text(fixture: ComponentFixture<MovementWizardPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementWizardPage', () => {
  it('ofrece solo destinos del tipo correcto y excluye el origen', () => {
    const { fixture, page } = setup();
    const host = fixture.nativeElement as HTMLElement;
    const options = Array.from(
      host.querySelectorAll<HTMLOptionElement>(
        '#destinationLocationId option',
      ),
    )
      .map((option) => option.value)
      .filter((value) => value !== '');

    expect(page.destinationType()).toBe('AREA');
    expect(options).toEqual(['loc-2', 'loc-3']);
    expect(text(fixture)).toContain('Almacén Central (UBI-000002)');
  });

  it('registra el movimiento con rowVersion y clave de idempotencia', () => {
    const { page, api, router } = setup();

    page.form.setValue({
      destinationLocationId: 'loc-2',
      movedAt: '2026-11-20T10:30',
      requestedBy: 'Jefatura',
      authorizedBy: '',
      deliveredBy: 'Almacén',
      receivedBy: 'Área',
      reason: 'Asignación operativa',
      documentRef: '',
      notes: '',
    });
    page.submit();

    expect(api.create).toHaveBeenCalledWith(
      'ext-1',
      expect.objectContaining({
        type: 'SALIDA',
        originLocationId: 'loc-1',
        destinationLocationId: 'loc-2',
        movedAt: new Date('2026-11-20T10:30').toISOString(),
        requestedBy: 'Jefatura',
        deliveredBy: 'Almacén',
        receivedBy: 'Área',
        reason: 'Asignación operativa',
        rowVersion: 3,
      }),
      expect.any(String),
    );
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/movimientos', 'mov-1'],
      { queryParams: { created: 'true' } },
    );
  });

  it('bloquea el asistente cuando el activo está en mantenimiento', () => {
    const { fixture, page } = setup({
      ...DETAIL,
      logisticsStatus: 'EN_MANTENIMIENTO',
    });

    expect(page.unavailableMessage()).not.toBeNull();
    expect(text(fixture)).toContain(
      'El extintor está en mantenimiento. Registra el retorno antes de moverlo.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
  });

  it('rechaza un tipo que no pertenece al asistente operativo', () => {
    const { fixture, extinguishers } = setup(DETAIL, 'BAJA');

    expect(text(fixture)).toContain(
      'El tipo de movimiento solicitado no es válido para el asistente.',
    );
    expect(extinguishers.get).not.toHaveBeenCalled();
  });

  it('guarda un borrador explícito sin enviar el movimiento al servidor', async () => {
    const { fixture, page, api, offline } = setup();
    page.form.setValue({
      destinationLocationId: 'loc-2',
      movedAt: '2026-11-20T10:30',
      requestedBy: 'Jefatura',
      authorizedBy: '',
      deliveredBy: 'Almacén',
      receivedBy: 'Área',
      reason: 'Asignación operativa',
      documentRef: '',
      notes: '',
    });

    await page.saveDraft();
    fixture.detectChanges();

    expect(api.create).not.toHaveBeenCalled();
    expect(offline.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'MOVEMENT',
        extinguisherId: 'ext-1',
        permission: 'movements.create',
        payload: expect.objectContaining({
          destinationLocationId: 'loc-2',
          originLocationId: 'loc-1',
          rowVersion: 3,
        }),
      }),
    );
    expect(text(fixture)).toContain(
      'Borrador guardado cifrado en este dispositivo.',
    );
  });

  it('carga la ficha y las ubicaciones de la copia local sin red', async () => {
    const { fixture, page, extinguishers } = setup();
    extinguishers.get.mockReturnValue(
      throwError(() => new ApiClientError(0, 'NETWORK_ERROR', 'Sin red')),
    );

    page.retry();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(page.offlineLoaded()).toBe(true);
    expect(text(fixture)).toContain(
      'Sin conexión: los datos se cargaron de la copia local cifrada.',
    );
    expect(text(fixture)).toContain('Almacén Central (UBI-000002)');
  });
});
