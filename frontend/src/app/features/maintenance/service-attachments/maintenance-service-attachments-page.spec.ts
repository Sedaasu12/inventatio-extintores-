import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AttachmentsApi } from '../../../core/attachments/attachments.api';
import { PermissionService } from '../../../core/permissions/permission.service';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderDetail,
  MaintenanceService,
} from '../maintenance.models';
import { MaintenanceServiceAttachmentsPage } from './maintenance-service-attachments-page';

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
}

class PermissionsStub {
  has = vi.fn(() => true);
}

class AttachmentsApiStub {
  list = vi.fn(() => of([]));
  upload = vi.fn();
  void = vi.fn();
  save = vi.fn();
}

function setup(options: {
  order?: MaintenanceOrderDetail;
  serviceId?: string;
  canManage?: boolean;
} = {}): {
  fixture: ComponentFixture<MaintenanceServiceAttachmentsPage>;
  page: MaintenanceServiceAttachmentsPage;
  api: MaintenanceApiStub;
  attachments: AttachmentsApiStub;
} {
  const api = new MaintenanceApiStub();
  api.get.mockReturnValue(of(options.order ?? ORDER));

  const permissions = new PermissionsStub();
  permissions.has.mockReturnValue(options.canManage ?? true);

  const attachments = new AttachmentsApiStub();

  const route = {
    snapshot: {
      paramMap: convertToParamMap({
        id: 'order-1',
        serviceId: options.serviceId ?? 'service-1',
      }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceServiceAttachmentsPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: PermissionService, useValue: permissions },
      { provide: AttachmentsApi, useValue: attachments },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(MaintenanceServiceAttachmentsPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, attachments };
}

function text(
  fixture: ComponentFixture<MaintenanceServiceAttachmentsPage>,
): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MaintenanceServiceAttachmentsPage', () => {
  it('muestra el servicio de la orden y el panel de adjuntos', () => {
    const { fixture, page, attachments } = setup();

    expect(text(fixture)).toContain('EXT-000001');
    expect(text(fixture)).toContain('Mantenimiento');
    expect(text(fixture)).toContain('Adjuntos del servicio');
    expect(attachments.list).toHaveBeenCalledWith(
      'MAINTENANCE_SERVICE',
      'service-1',
    );
    expect(page.canManage()).toBe(true);
  });

  it('habilita la gestión solo con permiso de mantenimiento', () => {
    const { page } = setup({ canManage: false });

    expect(page.canManage()).toBe(false);
  });

  it('avisa cuando el servicio no pertenece a la orden', () => {
    const { fixture, attachments } = setup({ serviceId: 'other-service' });

    expect(text(fixture)).toContain(
      'El servicio no pertenece a esta orden de mantenimiento.',
    );
    expect(attachments.list).not.toHaveBeenCalled();
  });

  it('muestra el error de la API al cargar la orden y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.get.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            404,
            'MAINTENANCE_ORDER_NOT_FOUND',
            'La orden de mantenimiento no existe.',
          ),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('La orden de mantenimiento no existe.');
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
