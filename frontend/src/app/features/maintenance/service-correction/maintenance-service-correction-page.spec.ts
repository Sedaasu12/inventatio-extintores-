import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { PermissionService } from '../../../core/permissions/permission.service';
import { MaintenanceApi } from '../maintenance.api';
import {
  CorrectServicePayload,
  MaintenanceOrderDetail,
  MaintenanceService,
} from '../maintenance.models';
import { MaintenanceServiceCorrectionPage } from './maintenance-service-correction-page';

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

const CORRECTION: MaintenanceService = {
  ...SERVICE,
  id: 'service-2',
  correctsId: 'service-1',
  correctionId: null,
  result: 'APROBADO_CON_OBSERVACIONES',
  nextDueDate: '2027-12-19',
};

const ORDER: MaintenanceOrderDetail = {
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
  services: [SERVICE],
};

class MaintenanceApiStub {
  get = vi.fn<(id: string) => Observable<MaintenanceOrderDetail>>();
  correctService = vi.fn<
    (
      serviceId: string,
      payload: CorrectServicePayload,
      key: string,
    ) => Observable<MaintenanceService>
  >();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

function setup(options: {
  order?: MaintenanceOrderDetail;
  canManage?: boolean;
} = {}): {
  fixture: ComponentFixture<MaintenanceServiceCorrectionPage>;
  page: MaintenanceServiceCorrectionPage;
  api: MaintenanceApiStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.get.mockReturnValue(of(options.order ?? ORDER));
  api.correctService.mockReturnValue(of(CORRECTION));

  const permissions = new PermissionsStub();
  permissions.has.mockReturnValue(options.canManage ?? true);

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: 'order-1', serviceId: 'service-1' }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceServiceCorrectionPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: PermissionService, useValue: permissions },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceServiceCorrectionPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(
  fixture: ComponentFixture<MaintenanceServiceCorrectionPage>,
): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fill(page: MaintenanceServiceCorrectionPage): void {
  page.form.patchValue({
    serviceType: 'MANTENIMIENTO',
    performedAt: '2026-11-26T10:00:00',
    result: 'APROBADO_CON_OBSERVACIONES',
    certificateNo: 'CERT-2026-779',
    certificateDate: '2026-11-19',
    nextDueDate: '2027-12-19',
    cost: '',
    currency: '',
    documentRef: 'CERT-2026-779',
    notes: 'Se corrige la evidencia del servicio.',
    reason: 'Se corrigió el certificado adjunto',
  });
}

describe('MaintenanceServiceCorrectionPage', () => {
  it('registra la corrección sin enviar orden, proveedor ni ejecutor', () => {
    const { fixture, page, api, router } = setup();
    fill(page);

    expect(text(fixture)).toContain('Proveedor Técnico (PRV-001)');
    expect(page.canCorrect()).toBe(true);

    page.submit();

    expect(api.correctService).toHaveBeenCalledTimes(1);
    const [serviceId, payload] = api.correctService.mock.calls[0];
    expect(serviceId).toBe('service-1');
    expect(payload).toMatchObject({
      serviceType: 'MANTENIMIENTO',
      result: 'APROBADO_CON_OBSERVACIONES',
      certificateNo: 'CERT-2026-779',
      nextDueDate: '2027-12-19',
      reason: 'Se corrigió el certificado adjunto',
    });
    expect(payload).not.toHaveProperty('providerId');
    expect(payload).not.toHaveProperty('performedByUserId');
    expect(payload).not.toHaveProperty('maintenanceOrderId');
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/mantenimiento', 'order-1'],
      { queryParams: { serviceCorrected: 'true' } },
    );
  });

  it('no permite corregir un servicio ya corregido', () => {
    const { fixture, page, api } = setup({
      order: { ...ORDER, services: [{ ...SERVICE, correctionId: 'service-2' }] },
    });

    expect(page.canCorrect()).toBe(false);
    expect(text(fixture)).toContain(
      'Este servicio ya tiene una corrección registrada.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
    expect(api.correctService).not.toHaveBeenCalled();
  });

  it('exige permiso de mantenimiento para corregir', () => {
    const { fixture, page } = setup({ canManage: false });

    expect(page.canCorrect()).toBe(false);
    expect(text(fixture)).toContain(
      'No tienes permiso para corregir servicios de mantenimiento.',
    );
  });

  it('muestra un error si el servicio no pertenece a la orden', () => {
    const { fixture } = setup({
      order: { ...ORDER, services: [{ ...SERVICE, id: 'other-service' }] },
    });

    expect(text(fixture)).toContain('El servicio de mantenimiento no existe.');
  });
});
