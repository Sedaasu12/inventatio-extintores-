import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { AlertsApi } from './alerts.api';
import { AlertFilters, defaultAlertFilters } from './alerts.models';

function filters(overrides: Partial<AlertFilters> = {}): AlertFilters {
  return { ...defaultAlertFilters(), ...overrides };
}

function setup(): {
  service: AlertsApi;
  get: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
} {
  const get = vi.fn(() => of({ data: [], meta: {} }));
  const put = vi.fn(() => of({}));
  TestBed.configureTestingModule({
    providers: [AlertsApi, { provide: ApiClient, useValue: { get, put } }],
  });
  return { service: TestBed.inject(AlertsApi), get, put };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('AlertsApi', () => {
  it('envía paginación y solo los filtros informados', () => {
    const { service, get } = setup();

    subscribe(
      service.list(
        filters({ eventType: 'INSPECCION', assetCode: 'EXT-1', page: 2 }),
      ),
    );

    expect(get).toHaveBeenCalledWith('/alerts', {
      params: {
        page: 2,
        pageSize: 20,
        eventType: 'INSPECCION',
        status: undefined,
        locationId: undefined,
        assetCode: 'EXT-1',
        includeRetired: undefined,
        sort: 'dueDate',
      },
    });
  });

  it('envía estado, ubicación y bajas incluidas', () => {
    const { service, get } = setup();

    subscribe(
      service.list(
        filters({
          status: 'VENCIDO',
          locationId: 'loc-1',
          includeRetired: true,
          sort: '-daysRemaining',
        }),
      ),
    );

    expect(get).toHaveBeenCalledWith('/alerts', {
      params: expect.objectContaining({
        status: 'VENCIDO',
        locationId: 'loc-1',
        includeRetired: 'true',
        sort: '-daysRemaining',
      }),
    });
  });

  it('el resumen omite el estado para conservar la distribución completa', () => {
    const { service, get } = setup();

    subscribe(service.summary(filters({ status: 'VENCIDO', eventType: 'EQUIPO' })));

    expect(get).toHaveBeenCalledWith('/alerts/summary', {
      params: expect.not.objectContaining({ status: expect.anything() }),
    });
    expect(get).toHaveBeenCalledWith('/alerts/summary', {
      params: expect.objectContaining({ eventType: 'EQUIPO' }),
    });
  });

  it('consulta la configuración de umbrales', () => {
    const { service, get } = setup();

    subscribe(service.getSettings());

    expect(get).toHaveBeenCalledWith('/alert-settings');
  });

  it('actualiza un umbral con su categoría en la ruta', () => {
    const { service, put } = setup();

    subscribe(
      service.updateSetting('PRUEBA_HIDROSTATICA', {
        daysBefore: null,
        enabled: false,
      }),
    );

    expect(put).toHaveBeenCalledWith(
      '/alert-settings/PRUEBA_HIDROSTATICA',
      { daysBefore: null, enabled: false },
    );
  });
});
