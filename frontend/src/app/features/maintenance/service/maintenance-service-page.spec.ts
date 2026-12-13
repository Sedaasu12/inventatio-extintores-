import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, Subject, of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { MaintenanceApi } from '../maintenance.api';
import {
  CreateServicePayload,
  MaintenanceOrderDetail,
  MaintenanceService,
} from '../maintenance.models';
import { MaintenanceServicePage } from './maintenance-service-page';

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
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-20T15:01:00.000Z',
  updatedAt: '2026-11-20T15:01:00.000Z',
  services: [],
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

const SERVICE: MaintenanceService = {
  id: 'service-1',
  extinguisherId: 'ext-1',
  maintenanceOrderId: 'order-1',
  serviceType: 'MANTENIMIENTO',
  performedAt: '2026-11-26T15:00:00.000Z',
  performedOn: '2026-11-26',
  performedByUser: null,
  provider: { id: 'prv-1', code: 'PRV-001', name: 'Proveedor Técnico' },
  result: 'APROBADO',
  certificateNo: null,
  certificateDate: null,
  nextDueDate: '2027-11-26',
  cost: null,
  currency: null,
  notes: null,
  documentRef: null,
  correctsId: null,
  correctionId: null,
  createdBy: null,
  createdAt: '2026-11-26T15:05:00.000Z',
};

const AUTH_USER = {
  id: 'user-1',
  email: 'ana@example.test',
  fullName: 'Ana Admin',
  roles: ['ADMIN'],
  permissions: [],
  mustChangePassword: false,
};

class MaintenanceApiStub {
  get = vi.fn<(id: string) => Observable<MaintenanceOrderDetail>>();
  registerService = vi.fn<
    (
      orderId: string,
      payload: CreateServicePayload,
      key: string,
    ) => Observable<MaintenanceService>
  >();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

class AuthStub {
  user = () => AUTH_USER;
}

function setup(options: { order?: MaintenanceOrderDetail } = {}): {
  fixture: ComponentFixture<MaintenanceServicePage>;
  page: MaintenanceServicePage;
  api: MaintenanceApiStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.get.mockReturnValue(of(options.order ?? EXTERNAL_ORDER));
  api.registerService.mockReturnValue(of(SERVICE));

  const route = {
    snapshot: { paramMap: convertToParamMap({ id: 'order-1' }) },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceServicePage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: AuthService, useValue: new AuthStub() },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceServicePage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MaintenanceServicePage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fill(page: MaintenanceServicePage): void {
  page.form.setValue({
    serviceType: 'MANTENIMIENTO',
    performedAt: '2026-11-26T10:00:00',
    result: 'APROBADO',
    certificateNo: 'CERT-001',
    certificateDate: '2026-11-26',
    nextDueDate: '2027-11-26',
    cost: '',
    currency: '',
    documentRef: '',
    notes: '',
  });
}

describe('MaintenanceServicePage', () => {
  it('muestra la orden externa y registra el servicio con su proveedor', () => {
    const { fixture, page, api, router } = setup();
    fill(page);

    expect(text(fixture)).toContain('Proveedor Técnico (PRV-001)');
    expect(page.performedByLabel()).toBe('Proveedor Técnico (PRV-001)');

    page.submit();

    expect(api.registerService).toHaveBeenCalledTimes(1);
    const [orderId, payload] = api.registerService.mock.calls[0];
    expect(orderId).toBe('order-1');
    expect(payload).toMatchObject({
      serviceType: 'MANTENIMIENTO',
      result: 'APROBADO',
      providerId: 'prv-1',
      certificateNo: 'CERT-001',
      certificateDate: '2026-11-26',
      nextDueDate: '2027-11-26',
    });
    expect(payload.performedByUserId).toBeUndefined();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/mantenimiento', 'order-1'],
      { queryParams: { serviceCreated: 'true' } },
    );
  });

  it('registra el servicio interno a nombre del usuario autenticado', () => {
    const { page, api } = setup({ order: INTERNAL_ORDER });
    fill(page);

    expect(page.performedByLabel()).toBe('Ana Admin');
    page.submit();

    const [, payload] = api.registerService.mock.calls[0];
    expect(payload.performedByUserId).toBe('user-1');
    expect(payload.providerId).toBeUndefined();
  });

  it('exige costo y moneda juntos', () => {
    const { fixture, page, api } = setup();
    fill(page);
    page.form.controls.cost.setValue('120.50');

    page.submit();
    fixture.detectChanges();

    expect(api.registerService).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Informa el costo y la moneda juntos, o deja ambos vacíos.',
    );
  });

  it('envía costo y moneda normalizada cuando ambos se informan', () => {
    const { page, api } = setup();
    fill(page);
    page.form.controls.cost.setValue('120.50');
    page.form.controls.currency.setValue('pen');

    page.submit();

    const [, payload] = api.registerService.mock.calls[0];
    expect(payload.cost).toBe(120.5);
    expect(payload.currency).toBe('PEN');
  });

  it('no duplica el servicio si se envía dos veces', () => {
    const pending = new Subject<MaintenanceService>();
    const { page, api } = setup();
    api.registerService.mockReturnValue(pending.asObservable());
    fill(page);

    page.submit();
    page.submit();

    expect(api.registerService).toHaveBeenCalledTimes(1);
  });

  it('no permite registrar servicios en una orden cerrada', () => {
    const { fixture, page } = setup({ order: CLOSED_ORDER });

    expect(text(fixture)).toContain(
      'La orden está cerrada o cancelada; no admite nuevos servicios.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
    expect(page.canSubmit()).toBe(false);
  });
});
