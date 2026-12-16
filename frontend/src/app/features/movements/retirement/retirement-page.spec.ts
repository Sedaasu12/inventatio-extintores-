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
import { ExtinguisherDetail } from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import {
  Movement,
  MovementOperationResponse,
  RetireExtinguisherPayload,
} from '../movements.models';
import { RetirementPage } from './retirement-page';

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

const MOVEMENT: Movement = {
  id: 'mov-retire',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 2,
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
  movedAt: '2026-11-20T15:30:00.000Z',
  createdAt: '2026-11-20T15:31:00.000Z',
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

class MovementsApiStub {
  retire = vi.fn<
    (
      extinguisherId: string,
      payload: RetireExtinguisherPayload,
      idempotencyKey: string,
    ) => Observable<MovementOperationResponse>
  >();
}

class ExtinguishersApiStub {
  get = vi.fn<(id: string) => Observable<ExtinguisherDetail>>();
}

function setup(detail: ExtinguisherDetail = DETAIL): {
  fixture: ComponentFixture<RetirementPage>;
  page: RetirementPage;
  api: MovementsApiStub;
  router: Router;
} {
  const api = new MovementsApiStub();
  api.retire.mockReturnValue(
    of({ movement: MOVEMENT, extinguisher: DETAIL }),
  );

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.get.mockReturnValue(of(detail));

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: detail.id }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [RetirementPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(RetirementPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<RetirementPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fillValidForm(page: RetirementPage): void {
  page.form.setValue({
    movedAt: '2026-11-20T10:30:00',
    authorizedBy: 'Gerencia',
    reason: 'Fin de vida útil del extintor',
    documentRef: 'ACTA-BAJA-1',
    notes: '',
  });
}

describe('RetirementPage', () => {
  it('muestra el activo y su ubicación actual', () => {
    const { fixture } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(content).toContain('En almacén');
  });

  it('pide confirmación y registra la baja con la versión del activo', () => {
    const { page, api, router } = setup();
    fillValidForm(page);

    page.requestConfirmation();
    expect(api.retire).not.toHaveBeenCalled();
    expect(page.confirmOpen()).toBe(true);

    page.confirm();

    expect(api.retire).toHaveBeenCalledWith(
      'ext-1',
      {
        movedAt: new Date('2026-11-20T10:30:00').toISOString(),
        authorizedBy: 'Gerencia',
        reason: 'Fin de vida útil del extintor',
        documentRef: 'ACTA-BAJA-1',
        rowVersion: 4,
      },
      expect.any(String),
    );
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/movimientos', 'mov-retire'],
      { queryParams: { created: 'true' } },
    );
  });

  it('no abre la confirmación si el formulario es inválido', () => {
    const { page, api } = setup();

    page.requestConfirmation();

    expect(page.confirmOpen()).toBe(false);
    expect(api.retire).not.toHaveBeenCalled();
  });

  it('bloquea la baja de un activo ya retirado', () => {
    const { fixture, page } = setup({
      ...DETAIL,
      logisticsStatus: 'DADO_DE_BAJA',
      retiredAt: '2026-11-10T12:00:00.000Z',
    });

    expect(page.availability()?.available).toBe(false);
    expect(text(fixture)).toContain('El extintor ya está dado de baja.');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
  });

  it('bloquea la baja con una orden de mantenimiento activa', () => {
    const { fixture } = setup({
      ...DETAIL,
      logisticsStatus: 'EN_MANTENIMIENTO',
      openMaintenanceOrder: {
        id: 'order-1',
        status: 'ABIERTA',
        providerId: null,
        workshopLocationId: 'loc-9',
        openedAt: '2026-11-15T12:00:00.000Z',
        expectedReturnDate: null,
      },
    });

    expect(text(fixture)).toContain(
      'No se puede dar de baja un extintor con una orden de mantenimiento activa.',
    );
  });

  it('muestra el error traducido y ofrece recargar ante un conflicto', () => {
    const { fixture, page, api } = setup();
    fillValidForm(page);
    api.retire.mockReturnValue(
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
