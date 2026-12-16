import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, Subject, of } from 'rxjs';
import {
  OfflineDraftService,
  SaveDraftInput,
  SaveDraftResult,
} from '../../../core/offline/offline-draft.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOperationResponse,
  MaintenanceOrderDetail,
  MaintenanceService,
  ReturnFromMaintenancePayload,
} from '../maintenance.models';
import { MaintenanceReturnPage } from './maintenance-return-page';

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
  manufactureDate: '2024-01-15',
  acquiredAt: '2024-02-01',
  commissionedAt: '2024-02-10',
  manufacturerExpiryDate: '2034-01-15',
  logisticsStatus: 'EN_MANTENIMIENTO',
  technicalCondition: 'OPERATIVO',
  placementType: 'EXTERNAL',
  currentLocation: null,
  currentExternalParty: {
    id: 'prv-1',
    code: 'PRV-001',
    name: 'Proveedor Técnico',
  },
  currentSince: '2026-11-20T15:00:00.000Z',
  retiredAt: null,
  notes: null,
  rowVersion: 4,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-20T15:00:00.000Z',
  dueDates: [],
  movementCount: 3,
  lastInspection: null,
  openMaintenanceOrder: {
    id: 'order-1',
    status: 'EN_PROVEEDOR',
    providerId: 'prv-1',
    workshopLocationId: null,
    openedAt: '2026-11-20T15:00:00.000Z',
    expectedReturnDate: null,
  },
};

const SERVICE: MaintenanceService = {
  id: 'service-1',
  extinguisherId: 'ext-1',
  maintenanceOrderId: 'order-1',
  serviceType: 'MANTENIMIENTO',
  performedAt: '2026-11-21T15:00:00.000Z',
  performedOn: '2026-11-21',
  performedByUser: null,
  provider: { id: 'prv-1', code: 'PRV-001', name: 'Proveedor Técnico' },
  result: 'APROBADO',
  certificateNo: null,
  certificateDate: null,
  nextDueDate: null,
  cost: null,
  currency: null,
  notes: null,
  documentRef: null,
  correctsId: null,
  correctionId: null,
  createdBy: null,
  createdAt: '2026-11-21T15:05:00.000Z',
};

const EXTERNAL_ORDER: MaintenanceOrderDetail = {
  id: 'order-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  provider: { id: 'prv-1', code: 'PRV-001', name: 'Proveedor Técnico' },
  workshopLocation: null,
  status: 'EN_PROVEEDOR',
  sentMovementId: 'mov-1',
  returnMovementId: null,
  openedAt: '2026-11-20T15:00:00.000Z',
  expectedReturnDate: '2026-12-01',
  closedAt: null,
  reason: 'Mantenimiento anual',
  authorizedBy: null,
  documentRef: 'OC-1',
  notes: null,
  createdBy: null,
  createdAt: '2026-11-20T15:01:00.000Z',
  updatedAt: '2026-11-20T15:01:00.000Z',
  services: [SERVICE],
};

const INTERNAL_ORDER: MaintenanceOrderDetail = {
  ...EXTERNAL_ORDER,
  provider: null,
  workshopLocation: {
    id: 'workshop-1',
    code: 'UBI-000004',
    name: 'Taller Central',
    type: 'TALLER',
  },
  documentRef: null,
};

const CLOSED_ORDER: MaintenanceOrderDetail = {
  ...EXTERNAL_ORDER,
  status: 'CERRADA',
  returnMovementId: 'mov-2',
  closedAt: '2026-11-25T15:00:00.000Z',
};

const NO_SERVICE_ORDER: MaintenanceOrderDetail = {
  ...EXTERNAL_ORDER,
  services: [],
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
          id: 'store-1',
          code: 'UBI-000002',
          name: 'Almacén Central',
          type: 'ALMACEN',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
        {
          id: 'area-1',
          code: 'UBI-000003',
          name: 'Área de Desarrollo',
          type: 'AREA',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
        {
          id: 'workshop-1',
          code: 'UBI-000004',
          name: 'Taller Central',
          type: 'TALLER',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
      ],
    },
  ],
};

const OPERATION: MaintenanceOperationResponse = {
  maintenanceOrder: EXTERNAL_ORDER,
  movement: {
    id: 'mov-2',
    extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
    assetSequence: 4,
    type: 'RETORNO_MANTENIMIENTO',
    entrySource: null,
    origin: {
      kind: 'EXTERNAL_PARTY',
      locationId: null,
      externalPartyId: 'prv-1',
      label: 'Proveedor Técnico (PRV-001)',
    },
    destination: {
      kind: 'LOCATION',
      locationId: 'store-1',
      externalPartyId: null,
      label: 'Almacén Central (UBI-000002)',
    },
    movedAt: '2026-11-25T15:00:00.000Z',
    createdAt: '2026-11-25T15:00:00.000Z',
    requestedBy: null,
    authorizedBy: null,
    deliveredBy: null,
    receivedBy: 'Ana',
    reason: 'Retorno conforme',
    documentRef: 'OC-1',
    notes: null,
    correctsMovementId: null,
    createdBy: null,
    captureMode: 'ONLINE',
    batch: null,
  },
  extinguisher: DETAIL,
};

class MaintenanceApiStub {
  get = vi.fn<(id: string) => Observable<MaintenanceOrderDetail>>();
  returnFromMaintenance = vi.fn<
    (
      orderId: string,
      payload: ReturnFromMaintenancePayload,
      key: string,
    ) => Observable<MaintenanceOperationResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

class OfflineDraftStub {
  save = vi.fn<(input: SaveDraftInput) => Promise<SaveDraftResult>>();
}

function setup(options: { order?: MaintenanceOrderDetail } = {}): {
  fixture: ComponentFixture<MaintenanceReturnPage>;
  page: MaintenanceReturnPage;
  api: MaintenanceApiStub;
  offline: OfflineDraftStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.get.mockReturnValue(of(options.order ?? EXTERNAL_ORDER));
  api.returnFromMaintenance.mockReturnValue(of(OPERATION));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(DETAIL));
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const offline = new OfflineDraftStub();
  offline.save.mockResolvedValue({
    ok: true,
    clientUuid: 'draft-1',
    deviceId: 'device-1',
  });

  const route = {
    snapshot: { paramMap: convertToParamMap({ id: 'order-1' }) },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceReturnPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: OfflineDraftService, useValue: offline },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceReturnPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, offline, router };
}

function text(fixture: ComponentFixture<MaintenanceReturnPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fill(page: MaintenanceReturnPage, documentRef = 'OC-1'): void {
  page.form.setValue({
    destinationLocationId: 'store-1',
    movedAt: '2026-11-25T10:00:00',
    deliveredBy: 'Ana Torres',
    receivedBy: 'Luis Pérez',
    authorizedBy: '',
    reason: 'Retorno conforme tras el mantenimiento',
    documentRef,
    notes: '',
  });
}

describe('MaintenanceReturnPage', () => {
  it('muestra la orden y solo ofrece almacenes y áreas activas', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Proveedor Técnico (PRV-001)');
    expect(content).toContain('En proveedor');
    expect(page.destinations().map((location) => location.id)).toEqual([
      'store-1',
      'area-1',
    ]);
  });

  it('exige referencia documental en el retorno desde un proveedor externo', () => {
    const { page } = setup();
    fill(page, '');

    expect(page.form.controls.documentRef.invalid).toBe(true);
    page.requestConfirmation();
    expect(page.confirmOpen()).toBe(false);
  });

  it('registra el retorno y vuelve a la orden', () => {
    const { page, api, router } = setup();
    fill(page);

    page.requestConfirmation();
    expect(page.confirmOpen()).toBe(true);
    page.confirm();

    expect(api.returnFromMaintenance).toHaveBeenCalledTimes(1);
    const [orderId, payload] = api.returnFromMaintenance.mock.calls[0];
    expect(orderId).toBe('order-1');
    expect(payload).toMatchObject({
      destinationLocationId: 'store-1',
      receivedBy: 'Luis Pérez',
      deliveredBy: 'Ana Torres',
      reason: 'Retorno conforme tras el mantenimiento',
      documentRef: 'OC-1',
      rowVersion: 4,
    });
    expect(Number.isNaN(new Date(payload.movedAt).getTime())).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/mantenimiento', 'order-1'],
      { queryParams: { returned: 'true' } },
    );
  });

  it('no exige referencia documental en el retorno desde un taller interno', () => {
    const { page, api } = setup({ order: INTERNAL_ORDER });
    fill(page, '');

    expect(page.form.controls.documentRef.valid).toBe(true);
    page.requestConfirmation();
    page.confirm();

    const [, payload] = api.returnFromMaintenance.mock.calls[0];
    expect(payload.documentRef).toBeUndefined();
  });

  it('propone una fecha de retorno posterior al último servicio', () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { page } = setup({
      order: {
        ...EXTERNAL_ORDER,
        services: [{ ...SERVICE, performedAt: future }],
      },
    });

    const movedAt = new Date(page.form.controls.movedAt.value).getTime();
    expect(movedAt).toBeGreaterThan(new Date(future).getTime());
  });

  it('no permite cerrar una orden sin servicios', () => {
    const { fixture, page } = setup({ order: NO_SERVICE_ORDER });

    expect(text(fixture)).toContain(
      'Registra al menos un servicio antes de cerrar la orden.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
    expect(page.canReturn()).toBe(false);
  });

  it('no permite acciones sobre una orden cerrada', () => {
    const { fixture, page } = setup({ order: CLOSED_ORDER });

    expect(text(fixture)).toContain(
      'La orden está cerrada o cancelada; no admite un nuevo retorno.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
    expect(page.canReturn()).toBe(false);
  });

  it('no duplica el retorno si se confirma dos veces', () => {
    const pending = new Subject<MaintenanceOperationResponse>();
    const { page, api } = setup();
    api.returnFromMaintenance.mockReturnValue(pending.asObservable());
    fill(page);

    page.submit();
    page.submit();

    expect(api.returnFromMaintenance).toHaveBeenCalledTimes(1);
  });

  it('guarda un borrador de retorno con la orden y sin cerrarla en el servidor', async () => {
    const { fixture, page, api, offline } = setup();
    fill(page);

    await page.saveDraft();
    fixture.detectChanges();

    expect(api.returnFromMaintenance).not.toHaveBeenCalled();
    expect(offline.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'MAINTENANCE_RETURN',
        orderId: 'order-1',
        extinguisherId: 'ext-1',
        permission: 'maintenance.manage',
        payload: expect.objectContaining({
          destinationLocationId: 'store-1',
          receivedBy: 'Luis Pérez',
          rowVersion: 4,
        }),
      }),
    );
    expect(text(fixture)).toContain(
      'Borrador guardado cifrado en este dispositivo.',
    );
  });
});
