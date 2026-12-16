import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LocationTreeResponse,
} from '../../extinguishers/extinguisher.models';
import { ExternalPartiesApi } from '../external-parties.api';
import { MovementsApi } from '../movements.api';
import {
  AdjustMovementPayload,
  ExternalPartyListResponse,
  Movement,
  MovementListResponse,
  MovementOperationResponse,
} from '../movements.models';
import { AdjustmentPage } from './adjustment-page';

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
  rowVersion: 4,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-02T12:00:00.000Z',
  dueDates: [],
  movementCount: 1,
  lastInspection: null,
  openMaintenanceOrder: null,
};

const LOCATIONS: LocationTreeResponse = {
  data: [
    {
      id: 'sede-1',
      code: 'SEDE-001',
      name: 'Sede Lima',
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
          id: 'area-1',
          code: 'UBI-000003',
          name: 'Área de Producción',
          type: 'AREA',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
        {
          id: 'loc-2',
          code: 'UBI-000004',
          name: 'Almacén Norte',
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

const PARTIES: ExternalPartyListResponse = {
  data: [
    {
      id: 'party-1',
      code: 'PROV-001',
      name: 'Proveedor Técnico',
      active: true,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
};

const BAJA: Movement = {
  id: 'mov-baja',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 3,
  type: 'BAJA',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'loc-1',
    externalPartyId: null,
    label: 'UBI-000002 - Almacén Central',
  },
  destination: {
    kind: 'NONE',
    locationId: null,
    externalPartyId: null,
    label: null,
  },
  movedAt: '2026-11-10T15:30:00.000Z',
  createdAt: '2026-11-10T15:31:00.000Z',
  requestedBy: null,
  authorizedBy: 'Gerencia',
  deliveredBy: null,
  receivedBy: null,
  reason: 'Fin de vida útil',
  documentRef: 'ACTA-BAJA-1',
  notes: null,
  correctsMovementId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  captureMode: 'ONLINE',
  batch: null,
};

const ADJUSTMENT: Movement = {
  ...BAJA,
  id: 'mov-adjust',
  type: 'AJUSTE',
  reason: 'Corrección de ubicación',
  documentRef: 'ACTA-AJUSTE-1',
  correctsMovementId: 'mov-baja',
};

const BAJA_LIST: MovementListResponse = {
  data: [BAJA],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

class MovementsApiStub {
  adjust = vi.fn<
    (
      extinguisherId: string,
      payload: AdjustMovementPayload,
      idempotencyKey: string,
    ) => Observable<MovementOperationResponse>
  >();
  listByExtinguisher = vi.fn<
    (id: string, filters: unknown) => Observable<MovementListResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class ExternalPartiesApiStub {
  listActive = vi.fn<() => Observable<ExternalPartyListResponse>>();
}

interface Harness {
  fixture: ComponentFixture<AdjustmentPage>;
  page: AdjustmentPage;
  api: MovementsApiStub;
  parties: ExternalPartiesApiStub;
  router: Router;
}

function setup(detail: ExtinguisherDetail = DETAIL): Harness {
  const api = new MovementsApiStub();
  api.adjust.mockReturnValue(
    of({ movement: ADJUSTMENT, extinguisher: DETAIL }),
  );
  api.listByExtinguisher.mockReturnValue(of(BAJA_LIST));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(detail));
  extinguishers.locations.mockReturnValue(of(LOCATIONS));

  const parties = new ExternalPartiesApiStub();
  parties.listActive.mockReturnValue(of(PARTIES));

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: detail.id }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [AdjustmentPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ExternalPartiesApi, useValue: parties },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(AdjustmentPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, parties, router };
}

function text(fixture: ComponentFixture<AdjustmentPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fillValidForm(page: AdjustmentPage): void {
  page.form.patchValue({
    movedAt: '2026-11-20T10:30:00',
    authorizedBy: 'Gerencia',
    reason: 'Corrección de ubicación del activo',
    documentRef: 'ACTA-AJUSTE-1',
    notes: '',
  });
}

describe('AdjustmentPage', () => {
  it('muestra el activo y excluye la colocación actual de los destinos', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(page.hasInternalTargets()).toBe(true);

    const optionIds = page
      .locationGroups()
      .flatMap((group) => group.options.map((option) => option.id));
    expect(optionIds).toContain('area-1');
    expect(optionIds).not.toContain('loc-1');
    expect(optionIds).not.toContain('sede-1');
  });

  it('oculta las áreas cuando el extintor no es operativo', () => {
    const { page } = setup({
      ...DETAIL,
      technicalCondition: 'NO_OPERATIVO',
    });

    const optionIds = page
      .locationGroups()
      .flatMap((group) => group.options.map((option) => option.id));
    expect(optionIds).toEqual(['loc-2']);
    expect(page.conditionBlocksAreas()).toBe(true);
  });

  it('registra un ajuste interno tras confirmar y usa la versión del activo', () => {
    const { page, api, router } = setup();
    fillValidForm(page);
    page.form.patchValue({ locationId: 'area-1' });

    page.requestConfirmation();
    expect(api.adjust).not.toHaveBeenCalled();
    expect(page.confirmOpen()).toBe(true);

    page.confirm();

    expect(api.adjust).toHaveBeenCalledWith(
      'ext-1',
      {
        placementType: 'INTERNAL',
        locationId: 'area-1',
        movedAt: new Date('2026-11-20T10:30:00').toISOString(),
        authorizedBy: 'Gerencia',
        reason: 'Corrección de ubicación del activo',
        documentRef: 'ACTA-AJUSTE-1',
        rowVersion: 4,
      },
      expect.any(String),
    );
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/movimientos', 'mov-adjust'],
      { queryParams: { created: 'true' } },
    );
  });

  it('registra un ajuste externo con la contraparte elegida', () => {
    const { page, api } = setup();
    fillValidForm(page);
    page.form.patchValue({
      placementType: 'EXTERNAL',
      externalPartyId: 'party-1',
    });

    page.requestConfirmation();
    page.confirm();

    expect(api.adjust).toHaveBeenCalledWith(
      'ext-1',
      expect.objectContaining({
        placementType: 'EXTERNAL',
        externalPartyId: 'party-1',
      }),
      expect.any(String),
    );
  });

  it('exige la baja corregida al reactivar un activo dado de baja', () => {
    const { page } = setup({
      ...DETAIL,
      logisticsStatus: 'DADO_DE_BAJA',
      retiredAt: '2026-11-10T12:00:00.000Z',
    });

    expect(page.isRetired()).toBe(true);
    expect(page.form.controls.correctsMovementId.value).toBe('mov-baja');
    expect(page.form.controls.correctsMovementId.valid).toBe(true);

    page.form.patchValue({ correctsMovementId: '' });
    fillValidForm(page);
    page.requestConfirmation();

    expect(page.confirmOpen()).toBe(false);
  });

  it('muestra el error traducido y ofrece recargar ante un conflicto', () => {
    const { fixture, page, api } = setup();
    fillValidForm(page);
    page.form.patchValue({ locationId: 'area-1' });
    api.adjust.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'CONCURRENCY_CONFLICT',
            'Otro usuario modificó el registro',
          ),
      ),
    );

    page.requestConfirmation();
    page.confirm();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'Otro usuario modificó este registro. Recarga e inténtalo de nuevo.',
    );
    expect(page.showReload()).toBe(true);
  });
});
