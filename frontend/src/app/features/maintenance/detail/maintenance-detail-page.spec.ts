import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { PermissionService } from '../../../core/permissions/permission.service';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderDetail,
  MaintenanceService,
} from '../maintenance.models';
import { MaintenanceDetailPage } from './maintenance-detail-page';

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
  certificateNo: 'CERT-001',
  certificateDate: '2026-11-21',
  nextDueDate: '2027-11-21',
  cost: '150.00',
  currency: 'PEN',
  notes: 'Servicio conforme',
  documentRef: 'OC-1',
  correctsId: null,
  correctionId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-21T15:05:00.000Z',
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
  authorizedBy: 'Jefatura',
  documentRef: 'OC-1',
  notes: 'Equipo entregado completo',
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-20T15:01:00.000Z',
  updatedAt: '2026-11-20T15:01:00.000Z',
  services: [SERVICE],
};

const INTERNAL_ORDER: MaintenanceOrderDetail = {
  ...ORDER,
  provider: null,
  workshopLocation: {
    id: 'workshop-1',
    code: 'UBI-000004',
    name: 'Taller Central',
    type: 'TALLER',
  },
  services: [],
};

const CLOSED_ORDER: MaintenanceOrderDetail = {
  ...ORDER,
  status: 'CERRADA',
  returnMovementId: 'mov-2',
  closedAt: '2026-11-25T15:00:00.000Z',
};

class MaintenanceApiStub {
  get = vi.fn<(id: string) => Observable<MaintenanceOrderDetail>>();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

function setup(options: {
  id?: string;
  query?: Record<string, string>;
  order?: MaintenanceOrderDetail;
} = {}): {
  fixture: ComponentFixture<MaintenanceDetailPage>;
  page: MaintenanceDetailPage;
  api: MaintenanceApiStub;
  router: Router;
} {
  const api = new MaintenanceApiStub();
  api.get.mockReturnValue(of(options.order ?? ORDER));

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: options.id ?? 'order-1' }),
      queryParamMap: convertToParamMap(options.query ?? {}),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MaintenanceDetailPage],
    providers: [
      provideRouter([]),
      { provide: MaintenanceApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MaintenanceDetailPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MaintenanceDetailPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MaintenanceDetailPage', () => {
  it('muestra el resumen de la orden y sus servicios', () => {
    const { fixture } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Proveedor Técnico (PRV-001)');
    expect(content).toContain('En proveedor');
    expect(content).toContain('Mantenimiento anual');
    expect(content).toContain('Jefatura');
    expect(content).toContain('Mantenimiento');
    expect(content).toContain('Aprobado');
    expect(content).toContain('CERT-001');
    expect(content).toContain('S/');
  });

  it('ofrece registrar servicio y retorno cuando la orden está activa', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector(
        'a[href="/app/mantenimiento/order-1/servicios/nuevo"]',
      ),
    ).not.toBeNull();
    expect(
      host.querySelector('a[href="/app/mantenimiento/order-1/retorno"]'),
    ).not.toBeNull();
  });

  it('exige un servicio antes de permitir el retorno', () => {
    const { fixture } = setup({ order: INTERNAL_ORDER });
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/mantenimiento/order-1/retorno"]'),
    ).toBeNull();
    expect(text(fixture)).toContain(
      'Registra al menos un servicio antes de cerrar la orden.',
    );
    expect(text(fixture)).toContain('Taller Central (UBI-000004)');
  });

  it('no permite acciones sobre una orden cerrada', () => {
    const { fixture } = setup({ order: CLOSED_ORDER });
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector(
        'a[href="/app/mantenimiento/order-1/servicios/nuevo"]',
      ),
    ).toBeNull();
    expect(
      host.querySelector('a[href="/app/mantenimiento/order-1/retorno"]'),
    ).toBeNull();
    expect(text(fixture)).toContain('La orden está cerrada');
  });

  it('anuncia el alta de la orden y limpia la URL', () => {
    const { fixture, router } = setup({ query: { created: 'true' } });

    expect(text(fixture)).toContain(
      'Orden de mantenimiento registrada.',
    );
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ replaceUrl: true }),
    );
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.get.mockReturnValue(
      throwError(
        () => new ApiClientError(404, 'NOT_FOUND', 'No existe'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('El recurso solicitado no existe.');
  });

  it('rechaza un identificador vacío sin llamar a la API', () => {
    const { page, api } = setup({ id: '' });

    expect(api.get).not.toHaveBeenCalled();
    expect(page.errorMessage()).toBe(
      'La orden solicitada no es válida.',
    );
  });
});
