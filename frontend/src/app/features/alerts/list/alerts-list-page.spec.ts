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
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import { LocationTreeResponse } from '../../extinguishers/extinguisher.models';
import { AlertsApi } from '../alerts.api';
import {
  AlertFilters,
  AlertListResponse,
  AlertSummaryResponse,
} from '../alerts.models';
import { AlertsListPage } from './alerts-list-page';

const LIST_RESPONSE: AlertListResponse = {
  data: [
    {
      extinguisherId: 'ext-1',
      assetCode: 'EXT-000001',
      location: { id: 'loc-1', code: 'UBI-000001', name: 'Planta' },
      externalParty: null,
      eventType: 'INSPECCION',
      dueDate: '2026-12-15',
      status: 'POR_VENCER',
      daysRemaining: 14,
      sourceType: 'INSPECTION',
      sourceId: 'insp-1',
      thresholdDays: 30,
      thresholdConfigured: true,
    },
    {
      extinguisherId: 'ext-2',
      assetCode: 'EXT-000002',
      location: null,
      externalParty: null,
      eventType: 'RECARGA',
      dueDate: null,
      status: 'SIN_FECHA_CONFIGURADA',
      daysRemaining: null,
      sourceType: null,
      sourceId: null,
      thresholdDays: null,
      thresholdConfigured: false,
    },
  ],
  meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};

const SUMMARY_RESPONSE: AlertSummaryResponse = {
  data: [
    {
      eventType: 'INSPECCION',
      counts: {
        VENCIDO: 0,
        POR_VENCER: 1,
        VIGENTE: 0,
        SIN_FECHA_CONFIGURADA: 0,
      },
      total: 1,
    },
  ],
  totals: {
    VENCIDO: 2,
    POR_VENCER: 1,
    VIGENTE: 3,
    SIN_FECHA_CONFIGURADA: 4,
  },
};

const LOCATIONS: LocationTreeResponse = {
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
          id: 'loc-1',
          code: 'UBI-000002',
          name: 'Planta',
          type: 'AREA',
          parentId: 'sede-1',
          address: null,
          active: true,
          children: [],
        },
      ],
    },
  ],
};

class AlertsApiStub {
  list = vi.fn<(filters: AlertFilters) => Observable<AlertListResponse>>();
  summary = vi.fn<(filters: AlertFilters) => Observable<AlertSummaryResponse>>();
}

class ExtinguishersApiStub {
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class PermissionsStub {
  constructor(private readonly granted: string[] = []) {}
  has = vi.fn((permission: string) => this.granted.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  granted: string[] = [
    'locations.read',
    'extinguishers.read',
    'alerts.settings',
  ],
): {
  fixture: ComponentFixture<AlertsListPage>;
  page: AlertsListPage;
  api: AlertsApiStub;
  router: Router;
} {
  const api = new AlertsApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));
  api.summary.mockReturnValue(of(SUMMARY_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.locations.mockReturnValue(of(LOCATIONS));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [AlertsListPage],
    providers: [
      provideRouter([]),
      { provide: AlertsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: PermissionService, useValue: new PermissionsStub(granted) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(AlertsListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<AlertsListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('AlertsListPage', () => {
  it('lee los filtros de la URL y muestra las filas y el resumen', () => {
    const { fixture, api } = setup({
      eventType: 'INSPECCION',
      status: 'POR_VENCER',
      assetCode: 'EXT-000001',
      includeRetired: 'true',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'INSPECCION',
        status: 'POR_VENCER',
        assetCode: 'EXT-000001',
        includeRetired: true,
        page: 2,
      }),
    );
    expect(api.summary).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'POR_VENCER' }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Planta (UBI-000001)');
    expect(content).toContain('Próxima inspección');
    expect(content).toContain('Retorno de mantenimiento pendiente');
    expect(content).toContain('Por vencer');
    expect(content).toContain('30 días');
    expect(content).toContain('Sin umbral');
    expect(content).toContain('Mostrando 2 de 2 alertas.');
  });

  it('descarta filtros y orden inválidos de la URL', () => {
    const { api } = setup({
      eventType: 'NO_EXISTE',
      status: 'OTRO',
      sort: 'inventado',
      page: '0',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: '',
        status: '',
        sort: 'dueDate',
        page: 1,
      }),
    );
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      eventType: 'EQUIPO',
      status: 'VENCIDO',
      locationId: 'loc-1',
      assetCode: '  EXT-9 ',
      includeRetired: true,
      sort: 'daysRemaining',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          eventType: 'EQUIPO',
          status: 'VENCIDO',
          locationId: 'loc-1',
          assetCode: 'EXT-9',
          includeRetired: 'true',
          sort: 'daysRemaining',
        },
      }),
    );
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.list.mockReturnValue(
      throwError(
        () => new ApiClientError(500, 'INTERNAL_ERROR', 'Fallo interno'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El servidor no pudo completar la operación',
    );
  });

  it('oculta la configuración y el enlace de ficha sin permisos', () => {
    const { fixture } = setup({}, ['alerts.read']);
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/alertas/configuracion"]'),
    ).toBeNull();
    expect(host.querySelector('a[href="/app/extintores/ext-1"]')).toBeNull();
    expect(text(fixture)).toContain('EXT-000001');
  });

  it('enlaza la ficha del activo y la configuración con permisos', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/extintores/ext-1"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('a[href="/app/alertas/configuracion"]'),
    ).not.toBeNull();
  });
});
