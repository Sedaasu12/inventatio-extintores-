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
import { AuditApi } from './audit.api';
import {
  AuditFilters,
  AuditListResponse,
  AuditLogEntry,
} from './audit.models';
import { AuditPage } from './audit-page';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';

const LOGIN: AuditLogEntry = {
  id: 'audit-1',
  actorUserId: ACTOR_ID,
  actorLabel: 'Administrador',
  action: 'AUTH_LOGIN_SUCCEEDED',
  entityType: 'AUTH',
  entityId: ACTOR_ID,
  beforeData: null,
  afterData: { email: 'admin@site.local', ip: '127.0.0.1' },
  ip: '127.0.0.1',
  userAgent: 'Playwright/1.0',
  requestId: 'req-1',
  createdAt: '2026-01-15T15:30:00.000Z',
};

const USER_UPDATE: AuditLogEntry = {
  id: 'audit-2',
  actorUserId: null,
  actorLabel: 'Sistema',
  action: 'USER_UPDATED',
  entityType: 'USER',
  entityId: '22222222-2222-4222-8222-222222222222',
  beforeData: { name: 'Ana' },
  afterData: { name: 'Ana Torres' },
  ip: null,
  userAgent: null,
  requestId: null,
  createdAt: '2026-01-16T08:00:00.000Z',
};

const LIST_RESPONSE: AuditListResponse = {
  data: [LOGIN, USER_UPDATE],
  meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};

class AuditApiStub {
  list =
    vi.fn<(filters: AuditFilters) => Observable<AuditListResponse>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['audit.read'],
): {
  fixture: ComponentFixture<AuditPage>;
  page: AuditPage;
  api: AuditApiStub;
  router: Router;
} {
  const api = new AuditApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [AuditPage],
    providers: [
      provideRouter([]),
      { provide: AuditApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(AuditPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<AuditPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('AuditPage', () => {
  it('lee los filtros de la URL y lista los registros', () => {
    const { fixture, api } = setup({
      entityType: 'AUTH',
      action: 'AUTH_LOGIN_SUCCEEDED',
      actorUserId: ACTOR_ID,
      from: '2026-01-01',
      to: '2026-01-31',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith({
      entityType: 'AUTH',
      action: 'AUTH_LOGIN_SUCCEEDED',
      actorUserId: ACTOR_ID,
      from: '2026-01-01',
      to: '2026-01-31',
      page: 2,
    });

    const content = text(fixture);
    expect(content).toContain('15/01/2026 10:30');
    expect(content).toContain('Administrador');
    expect(content).toContain('AUTH_LOGIN_SUCCEEDED');
    expect(content).toContain('Autenticación');
    expect(content).toContain('Usuarios');
    expect(content).toContain('Mostrando 2 de 2 registros.');
  });

  it('ignora un tipo de entidad desconocido en la URL', () => {
    const { api } = setup({ entityType: 'DESCONOCIDO' });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: '' }),
    );
  });

  it('aplica el formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      entityType: 'AUTH',
      action: ' AUTH_LOGIN_SUCCEEDED ',
      actorUserId: ` ${ACTOR_ID} `,
      from: '2026-01-01',
      to: '2026-01-31',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          entityType: 'AUTH',
          action: 'AUTH_LOGIN_SUCCEEDED',
          actorUserId: ACTOR_ID,
          from: '2026-01-01',
          to: '2026-01-31',
        },
      }),
    );
  });

  it('rechaza un actor que no sea UUID sin consultar', () => {
    const { fixture, page, api, router } = setup();

    page.form.controls.actorUserId.setValue('no-es-uuid');
    page.applyFilters();
    fixture.detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(text(fixture)).toContain('Ingresa un UUID válido para el usuario.');
  });

  it('rechaza un rango de fechas invertido sin consultar', () => {
    const { fixture, page, router } = setup();

    page.form.controls.from.setValue('2026-02-01');
    page.form.controls.to.setValue('2026-01-01');
    page.applyFilters();
    fixture.detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'La fecha «desde» no puede ser posterior a «hasta».',
    );
  });

  it('muestra el detalle antes/después y lo cierra', () => {
    const { fixture, page } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.audit__detail')).toBeNull();

    page.select(LOGIN);
    fixture.detectChanges();

    const detail = host.querySelector('.audit__detail');
    expect(detail).not.toBeNull();
    expect(detail?.textContent).toContain('Detalle del registro');
    expect(detail?.textContent).toContain('Administrador');
    expect(detail?.textContent).toContain(ACTOR_ID);
    expect(detail?.textContent).toContain('Playwright/1.0');
    expect(detail?.textContent).toContain('Sin datos');
    expect(detail?.textContent).toContain('"email": "admin@site.local"');

    page.closeDetail();
    fixture.detectChanges();

    expect(host.querySelector('.audit__detail')).toBeNull();
  });

  it('distingue una lista vacía con filtros de una sin filtros', () => {
    const { fixture, page, api } = setup({ action: 'AUTH_LOGIN_SUCCEEDED' });
    api.list.mockReturnValue(
      of({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
    );
    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No hay registros que coincidan con los filtros seleccionados.',
    );
  });

  it('muestra el error del servidor y reintenta la consulta', () => {
    const { fixture, page, api } = setup();
    api.list.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            503,
            'AUDIT_UNAVAILABLE',
            'La auditoría no está disponible.',
          ),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('La auditoría no está disponible.');

    api.list.mockReturnValue(of(LIST_RESPONSE));
    page.retry();
    fixture.detectChanges();

    expect(api.list).toHaveBeenCalledTimes(3);
    expect(text(fixture)).toContain('AUTH_LOGIN_SUCCEEDED');
  });

  it('limpia los filtros y conserva la página al paginar', () => {
    const { page, router } = setup({
      entityType: 'AUTH',
      page: '2',
    });

    page.changePage(3);
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { entityType: 'AUTH', page: '3' },
      }),
    );

    page.clearFilters();
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {} }),
    );
  });
});
