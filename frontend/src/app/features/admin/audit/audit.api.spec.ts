import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import { AuditApi } from './audit.api';
import { defaultAuditFilters } from './audit.models';

interface ApiStub {
  get: ReturnType<typeof vi.fn>;
}

function setup(): { service: AuditApi; api: ApiStub } {
  const api: ApiStub = {
    get: vi.fn(() => of({})),
  };
  TestBed.configureTestingModule({
    providers: [AuditApi, { provide: ApiClient, useValue: api }],
  });
  return { service: TestBed.inject(AuditApi), api };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('AuditApi', () => {
  it('consulta la auditoría con los filtros vacíos omitidos y paginación', () => {
    const { service, api } = setup();

    subscribe(service.list(defaultAuditFilters()));

    expect(api.get).toHaveBeenCalledWith('/audit-logs', {
      params: {
        entityType: undefined,
        action: undefined,
        actorUserId: undefined,
        from: undefined,
        to: undefined,
        page: 1,
        pageSize: 20,
      },
    });
  });

  it('convierte las fechas de calendario al día completo en America/Lima', () => {
    const { service, api } = setup();

    subscribe(
      service.list({
        entityType: 'AUTH',
        action: 'AUTH_LOGIN_SUCCEEDED',
        actorUserId: '11111111-1111-4111-8111-111111111111',
        from: '2026-01-01',
        to: '2026-01-31',
        page: 2,
      }),
    );

    expect(api.get).toHaveBeenCalledWith('/audit-logs', {
      params: {
        entityType: 'AUTH',
        action: 'AUTH_LOGIN_SUCCEEDED',
        actorUserId: '11111111-1111-4111-8111-111111111111',
        from: '2026-01-01T00:00:00.000-05:00',
        to: '2026-01-31T23:59:59.999-05:00',
        page: 2,
        pageSize: 20,
      },
    });
  });
});
