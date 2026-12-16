import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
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
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import { ExternalPartyListResponse } from '../../movements/movements.models';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOperationResponse,
  SendToMaintenancePayload,
} from '../maintenance.models';
import { MaintenanceSendPage } from './maintenance-send-page';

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
  logisticsStatus: 'ASIGNADO',
  technicalCondition: 'OPERATIVO',
  placementType: 'INTERNAL',
  currentLocation: {
    id: 'loc-1',
    code: 'UBI-000003',
    name: 'Área de Desarrollo',
    type: 'AREA',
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
  movementCount: 2,
  lastInspection: null,
  openMaintenanceOrder: null,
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
          id: 'workshop-1',
          code: 'UBI-000004',
          name: 'Taller Central',
          type: 'TALLER',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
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
      ],
    },
  ],
};

const PARTIES_RESPONSE: ExternalPartyListResponse = {
  data: [
    {
      id: 'prv-1',
      code: 'PRV-001',
      name: 'Proveedor Técnico',
      partyType: 'PROVEEDOR_MANTENIMIENTO',
      active: true,
    },
    {
      id: 'prv-2',
      code: 'PRV-002',
      name: 'Otro proveedor',
      partyType: 'PROVEEDOR',
      active: true,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
};

const OPERATION: MaintenanceOperationResponse = {
  maintenanceOrder: {
    id: 'order-1',
    extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
    provider: null,
    workshopLocation: {
      id: 'workshop-1',
      code: 'UBI-000004',
      name: 'Taller Central',
      type: 'TALLER',
    },
    status: 'EN_PROVEEDOR',
    sentMovementId: 'mov-1',
    returnMovementId: null,
    openedAt: '2026-11-25T15:00:00.000Z',
    expectedReturnDate: '2026-12-01',
    closedAt: null,
    reason: 'Mantenimiento anual',
    authorizedBy: null,
    documentRef: null,
    notes: null,
    createdBy: null,
    createdAt: '2026-11-25T15:00:00.000Z',
    updatedAt: '2026-11-25T15:00:00.000Z',
  },
  movement: {
    id: 'mov-1',
    extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
    assetSequence: 3,
    type: 'ENVIO_MANTENIMIENTO',
    entrySource: null,
    origin: {
      kind: 'LOCATION',
      locationId: 'loc-1',
      externalPartyId: null,
      label: 'Área de Desarrollo (UBI-000003)',
    },
    destination: {
      kind: 'LOCATION',
      locationId: 'workshop-1',
      externalPartyId: null,
      label: 'Taller Central (UBI-000004)',
    },
    movedAt: '2026-11-25T15:00:00.000Z',
    createdAt: '2026-11-25T15:00:00.000Z',
    requestedBy: null,
    authorizedBy: null,
    deliveredBy: 'Ana',
    receivedBy: null,
    reason: 'Mantenimiento anual',
    documentRef: null,
    notes: null,
    correctsMovementId: null,
    createdBy: null,
    captureMode: 'ONLINE',
    batch: null,
  },
  extinguisher: DETAIL,
};

class MaintenanceApiStub {
  send = vi.fn<
    (
      id: string,
      payload: SendToMaintenancePayload,
      key: string,
    ) => Observable<MaintenanceOperationResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class ExternalPartiesApiStub {
  listActive = vi.fn<() => Observable<ExternalPartyListResponse>>();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

class OfflineDraftStub {
  save = vi.fn<(input: SaveDraftInput) => Promise<SaveDraftResult>>();
}

function setup(
  options: {
    detail?: ExtinguisherDetail;
    parties?: ExternalPartyListResponse;
  } = {},
): {
  fixture: ComponentFixture<MaintenanceSendPage>;
  page: MaintenanceSendPage;
  api: MaintenanceApiStub;
  offline: OfflineDraftStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.send.mockReturnValue(of(OPERATION));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(options.detail ?? DETAIL));
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const parties = new ExternalPartiesApiStub();
  parties.listActive.mockReturnValue(of(options.parties ?? PARTIES_RESPONSE));

  const offline = new OfflineDraftStub();
  offline.save.mockResolvedValue({
    ok: true,
    clientUuid: 'draft-1',
    deviceId: 'device-1',
  });

  const route = {
    snapshot: { paramMap: convertToParamMap({ id: 'ext-1' }) },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceSendPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ExternalPartiesApi, useValue: parties },
      { provide: OfflineDraftService, useValue: offline },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceSendPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, offline, router };
}

function text(fixture: ComponentFixture<MaintenanceSendPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fillInternal(page: MaintenanceSendPage): void {
  page.form.setValue({
    destinationKind: 'INTERNAL',
    providerId: '',
    workshopLocationId: 'workshop-1',
    expectedReturnDate: '2026-12-01',
    movedAt: '2026-11-25T10:00:00',
    authorizedBy: 'Jefatura',
    deliveredBy: 'Ana Torres',
    reason: 'Mantenimiento anual del extintor',
    documentRef: '',
    notes: '',
  });
}

describe('MaintenanceSendPage', () => {
  it('muestra la ficha y solo ofrece proveedores de mantenimiento', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Área de Desarrollo (UBI-000003)');
    expect(content).toContain('Asignado');
    expect(page.providers().map((party) => party.id)).toEqual(['prv-1']);
    expect(page.workshops().map((workshop) => workshop.id)).toEqual([
      'workshop-1',
    ]);
  });

  it('exige referencia documental para un proveedor externo', () => {
    const { page } = setup();

    page.form.setValue({
      destinationKind: 'EXTERNAL',
      providerId: 'prv-1',
      workshopLocationId: '',
      expectedReturnDate: '',
      movedAt: '2026-11-25T10:00:00',
      authorizedBy: '',
      deliveredBy: 'Ana Torres',
      reason: 'Mantenimiento anual del extintor',
      documentRef: '',
      notes: '',
    });

    expect(page.form.controls.documentRef.invalid).toBe(true);
    page.requestConfirmation();
    expect(page.confirmOpen()).toBe(false);
  });

  it('envía a un taller interno y abre la orden creada', () => {
    const { page, api, router } = setup();
    fillInternal(page);

    page.requestConfirmation();
    expect(page.confirmOpen()).toBe(true);
    page.confirm();

    expect(api.send).toHaveBeenCalledTimes(1);
    const [id, payload] = api.send.mock.calls[0];
    expect(id).toBe('ext-1');
    expect(payload).toMatchObject({
      workshopLocationId: 'workshop-1',
      deliveredBy: 'Ana Torres',
      reason: 'Mantenimiento anual del extintor',
      expectedReturnDate: '2026-12-01',
      rowVersion: 3,
    });
    expect(payload.providerId).toBeUndefined();
    expect(Number.isNaN(new Date(payload.movedAt).getTime())).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/mantenimiento', 'order-1'],
      { queryParams: { created: 'true' } },
    );
  });

  it('no duplica el envío si se confirma dos veces', () => {
    const pending = new Subject<MaintenanceOperationResponse>();
    const { page, api } = setup();
    api.send.mockReturnValue(pending.asObservable());
    fillInternal(page);

    page.submit();
    page.submit();

    expect(api.send).toHaveBeenCalledTimes(1);
  });

  it('bloquea el envío cuando el activo ya tiene una orden activa', () => {
    const { fixture } = setup({
      detail: {
        ...DETAIL,
        logisticsStatus: 'EN_MANTENIMIENTO',
        openMaintenanceOrder: {
          id: 'order-1',
          status: 'EN_PROVEEDOR',
          providerId: 'prv-1',
          workshopLocationId: null,
          openedAt: '2026-11-05T09:00:00.000Z',
          expectedReturnDate: null,
        },
      },
    });

    expect(text(fixture)).toContain(
      'El extintor ya tiene una orden de mantenimiento activa.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
  });

  it('arranca en taller interno cuando no hay proveedores', () => {
    const { page } = setup({
      parties: {
        data: [
          {
            id: 'prv-2',
            code: 'PRV-002',
            name: 'Otro proveedor',
            partyType: 'PROVEEDOR',
            active: true,
          },
        ],
        meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      },
    });

    expect(page.providers()).toEqual([]);
    expect(page.destinationKind()).toBe('INTERNAL');
    expect(page.form.controls.workshopLocationId.valid).toBe(false);
  });

  it('muestra el error traducido al fallar el envío', () => {
    const { page, api } = setup();
    api.send.mockReturnValue(
      throwError(
        () => new ApiClientError(422, 'PROVIDER_INVALID', 'Proveedor inválido'),
      ),
    );
    fillInternal(page);

    page.submit();

    expect(page.submitError()).toBe(
      'El proveedor o taller seleccionado no es válido para mantenimiento.',
    );
  });

  it('guarda un borrador de envío sin crear la orden en el servidor', async () => {
    const { fixture, page, api, offline } = setup();
    fillInternal(page);

    await page.saveDraft();
    fixture.detectChanges();

    expect(api.send).not.toHaveBeenCalled();
    expect(offline.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'MAINTENANCE_SEND',
        extinguisherId: 'ext-1',
        permission: 'maintenance.manage',
        payload: expect.objectContaining({
          workshopLocationId: 'workshop-1',
          deliveredBy: 'Ana Torres',
          rowVersion: 3,
        }),
      }),
    );
    expect(text(fixture)).toContain(
      'Borrador guardado cifrado en este dispositivo.',
    );
  });
});
