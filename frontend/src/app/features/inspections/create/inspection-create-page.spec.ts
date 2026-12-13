import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import {
  OfflineDraftService,
  SaveDraftInput,
  SaveDraftResult,
} from '../../../core/offline/offline-draft.service';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import { ExtinguisherDetail } from '../../extinguishers/extinguisher.models';
import { InspectionsApi } from '../inspections.api';
import {
  CreateInspectionPayload,
  InspectionOperationResponse,
} from '../inspections.models';
import { InspectionCreatePage } from './inspection-create-page';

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
  logisticsStatus: 'EN_ALMACEN',
  technicalCondition: 'OPERATIVO',
  placementType: 'INTERNAL',
  currentLocation: {
    id: 'store-1',
    code: 'UBI-000002',
    name: 'Almacén Central',
    type: 'ALMACEN',
    parentId: 'sede-1',
  },
  currentExternalParty: null,
  currentSince: '2026-11-20T15:00:00.000Z',
  retiredAt: null,
  notes: null,
  rowVersion: 4,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-20T15:00:00.000Z',
  dueDates: [],
  movementCount: 1,
  lastInspection: null,
  openMaintenanceOrder: null,
};

const OPERATION: InspectionOperationResponse = {
  inspection: {
    id: 'inspection-new',
    extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
    inspectedAt: '2026-11-21T15:00:00.000Z',
    inspectedOn: '2026-11-21',
    inspectorName: 'Administrador',
    inspectorUser: null,
    result: 'APROBADO',
    checklist: { presion: 'OK' },
    nextDueDate: '2027-05-10',
    notes: null,
    documentRef: 'INS-1',
    correctsId: null,
    correctionId: null,
    createdBy: null,
    createdAt: '2026-11-21T15:05:00.000Z',
  },
  extinguisher: DETAIL,
};

class InspectionsApiStub {
  create = vi.fn<
    (
      extinguisherId: string,
      payload: CreateInspectionPayload,
      key: string,
    ) => Observable<InspectionOperationResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
}

class AuthStub {
  readonly displayName = () => 'Administrador';
}

class OfflineDraftStub {
  save = vi.fn<(input: SaveDraftInput) => Promise<SaveDraftResult>>();
}

function setup(options: { detail?: ExtinguisherDetail } = {}): {
  fixture: ComponentFixture<InspectionCreatePage>;
  page: InspectionCreatePage;
  api: InspectionsApiStub;
  offline: OfflineDraftStub;
  router: Router;
} {
  const api = new InspectionsApiStub();
  api.create.mockReturnValue(of(OPERATION));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(options.detail ?? DETAIL));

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
    imports: [InspectionCreatePage],
    providers: [
      provideRouter([]),
      { provide: InspectionsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: OfflineDraftService, useValue: offline },
      { provide: AuthService, useValue: new AuthStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(InspectionCreatePage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, offline, router };
}

function text(fixture: ComponentFixture<InspectionCreatePage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fill(page: InspectionCreatePage): void {
  page.form.setValue({
    inspectedAt: '2026-11-21T10:00:00',
    inspectorName: 'Ana Torres',
    result: 'APROBADO',
    nextDueDate: '2027-05-10',
    documentRef: 'INS-1',
    notes: 'Inspección conforme.',
  });
}

describe('InspectionCreatePage', () => {
  it('precarga al usuario actual y muestra el activo y los resultados', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(page.form.controls.inspectorName.value).toBe('Administrador');
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Polvo químico seco 6 kg');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(content).toContain('Aprobado con observaciones');
    expect(content).toContain('Rechazado');
  });

  it('registra la inspección con checklist y navega al detalle', () => {
    const { page, api, router } = setup();
    fill(page);
    page.checklist.set([
      { id: 1, label: 'presion', value: 'OK' },
      { id: 2, label: 'senalizacion', value: 'Falta' },
    ]);

    page.submit();

    expect(api.create).toHaveBeenCalledTimes(1);
    const [extinguisherId, payload, key] = api.create.mock.calls[0];
    expect(extinguisherId).toBe('ext-1');
    expect(payload).toMatchObject({
      inspectorName: 'Ana Torres',
      result: 'APROBADO',
      nextDueDate: '2027-05-10',
      documentRef: 'INS-1',
      notes: 'Inspección conforme.',
      checklist: { presion: 'OK', senalizacion: 'Falta' },
    });
    expect(Number.isNaN(new Date(payload.inspectedAt).getTime())).toBe(false);
    expect(typeof key).toBe('string');
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/inspecciones', 'inspection-new'],
      { queryParams: { created: 'true' } },
    );
  });

  it('omite el checklist cuando no se agregan puntos', () => {
    const { page, api } = setup();
    fill(page);

    page.submit();

    const [, payload] = api.create.mock.calls[0];
    expect(payload.checklist).toBeUndefined();
  });

  it('rechaza puntos duplicados sin enviar', () => {
    const { fixture, page, api } = setup();
    fill(page);
    page.checklist.set([
      { id: 1, label: 'presion', value: 'OK' },
      { id: 2, label: 'PRESION', value: 'OK' },
    ]);

    page.submit();
    fixture.detectChanges();

    expect(api.create).not.toHaveBeenCalled();
    expect(page.checklistError()).toContain(
      'Cada punto del checklist debe tener un nombre distinto.',
    );
  });

  it('no permite inspeccionar un extintor dado de baja', () => {
    const { fixture, page, api } = setup({
      detail: { ...DETAIL, retiredAt: '2026-11-30T00:00:00.000Z' },
    });

    expect(text(fixture)).toContain(
      'El extintor está dado de baja y no admite inspecciones.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();

    page.submit();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor y conserva los datos', () => {
    const { fixture, page, api } = setup();
    api.create.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'PRESCRIPTION_INVALID',
            'La próxima fecha debe ser posterior a la fecha del hecho.',
          ),
      ),
    );
    fill(page);

    page.submit();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'La próxima fecha debe ser posterior a la fecha del hecho.',
    );
    expect(page.form.controls.inspectorName.value).toBe('Ana Torres');
  });

  it('no duplica la inspección si se envía dos veces', () => {
    const pending = new Subject<InspectionOperationResponse>();
    const { page, api } = setup();
    api.create.mockReturnValue(pending.asObservable());
    fill(page);

    page.submit();
    page.submit();

    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it('guarda un borrador de inspección sin enviarla al servidor', async () => {
    const { fixture, page, api, offline } = setup();
    fill(page);
    page.checklist.set([{ id: 1, label: 'presion', value: 'OK' }]);

    await page.saveDraft();
    fixture.detectChanges();

    expect(api.create).not.toHaveBeenCalled();
    expect(offline.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'INSPECTION',
        extinguisherId: 'ext-1',
        permission: 'inspections.create',
        payload: expect.objectContaining({
          inspectorName: 'Ana Torres',
          result: 'APROBADO',
          checklist: { presion: 'OK' },
        }),
      }),
    );
    expect(text(fixture)).toContain(
      'Borrador guardado cifrado en este dispositivo.',
    );
  });
});
