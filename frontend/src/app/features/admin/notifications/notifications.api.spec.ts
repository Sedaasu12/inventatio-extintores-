import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { NotificationsApi } from './notifications.api';
import { defaultEmailOutboxFilters } from './notifications.models';

interface ApiStub {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
}

function setup(): { service: NotificationsApi; api: ApiStub } {
  const api: ApiStub = {
    get: vi.fn(() => of({})),
    post: vi.fn(() => of({})),
    put: vi.fn(() => of({})),
  };
  TestBed.configureTestingModule({
    providers: [NotificationsApi, { provide: ApiClient, useValue: api }],
  });
  return { service: TestBed.inject(NotificationsApi), api };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('NotificationsApi', () => {
  it('consulta la configuración del resumen', () => {
    const { service, api } = setup();

    subscribe(service.getSettings());

    expect(api.get).toHaveBeenCalledWith('/notifications/email/settings');
  });

  it('envía la configuración completa', () => {
    const { service, api } = setup();

    subscribe(
      service.updateSettings({
        enabled: true,
        sendHour: 8,
        sendMinute: 30,
        includeExpired: true,
        includeDueSoon: false,
      }),
    );

    expect(api.put).toHaveBeenCalledWith('/notifications/email/settings', {
      enabled: true,
      sendHour: 8,
      sendMinute: 30,
      includeExpired: true,
      includeDueSoon: false,
    });
  });

  it('lista la cola omitiendo filtros vacíos y usando la página', () => {
    const { service, api } = setup();

    subscribe(service.listOutbox(defaultEmailOutboxFilters()));

    expect(api.get).toHaveBeenCalledWith('/notifications/email/outbox', {
      params: {
        status: undefined,
        digestDate: undefined,
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('envía los filtros de estado, día y página', () => {
    const { service, api } = setup();

    subscribe(
      service.listOutbox({
        status: 'FAILED',
        digestDate: '2026-12-14',
        page: 3,
      }),
    );

    expect(api.get).toHaveBeenCalledWith('/notifications/email/outbox', {
      params: {
        status: 'FAILED',
        digestDate: '2026-12-14',
        page: 3,
        pageSize: 20,
      },
    });
  });

  it('envía la prueba y ejecuta el resumen sin cuerpo', () => {
    const { service, api } = setup();

    subscribe(service.sendTest());
    subscribe(service.run());

    expect(api.post).toHaveBeenNthCalledWith(
      1,
      '/notifications/email/test',
      {},
    );
    expect(api.post).toHaveBeenNthCalledWith(
      2,
      '/notifications/email/run',
      {},
    );
  });
});
