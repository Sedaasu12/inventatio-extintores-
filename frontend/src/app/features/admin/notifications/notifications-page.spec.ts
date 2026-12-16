import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { PermissionService } from '../../../core/permissions/permission.service';
import { NotificationsApi } from './notifications.api';
import {
  EmailDigestRunResponse,
  EmailDigestSettings,
  EmailDigestSettingsResponse,
  EmailOutboxFilters,
  EmailOutboxResponse,
  EmailOutboxRow,
  EmailTestResponse,
  UpdateEmailDigestSettingsPayload,
} from './notifications.models';
import { NotificationsPage } from './notifications-page';

const SETTINGS: EmailDigestSettings = {
  id: 'setting-1',
  enabled: false,
  sendHour: 7,
  sendMinute: 0,
  includeExpired: true,
  includeDueSoon: true,
  lastRunDate: null,
  lastRunAt: null,
  lastRunStatus: null,
  lastError: null,
  updatedAt: null,
  updatedBy: null,
};

const LAST_RUN: EmailDigestSettings = {
  ...SETTINGS,
  enabled: true,
  lastRunDate: '2026-12-14',
  lastRunAt: '2026-12-14T12:00:05.000Z',
  lastRunStatus: 'SENT',
};

const OUTBOX_ROW: EmailOutboxRow = {
  id: 'outbox-1',
  digestDate: '2026-12-14',
  recipientUserId: 'user-1',
  recipientEmail: 'admin@site.local',
  recipientName: 'Administrador',
  subject: 'Resumen diario de alertas - 14/12/2026',
  itemCount: 3,
  status: 'SENT',
  attempts: 1,
  lastError: null,
  sentAt: '2026-12-14T12:00:05.000Z',
  createdAt: '2026-12-14T12:00:00.000Z',
  updatedAt: '2026-12-14T12:00:05.000Z',
};

const OUTBOX: EmailOutboxResponse = {
  data: [OUTBOX_ROW],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

const EMPTY_OUTBOX: EmailOutboxResponse = {
  data: [],
  meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
};

class NotificationsApiStub {
  getSettings =
    vi.fn<() => Observable<EmailDigestSettingsResponse>>();
  updateSettings =
    vi.fn<
      (
        payload: UpdateEmailDigestSettingsPayload,
      ) => Observable<EmailDigestSettingsResponse>
    >();
  listOutbox =
    vi.fn<(filters: EmailOutboxFilters) => Observable<EmailOutboxResponse>>();
  sendTest = vi.fn<() => Observable<EmailTestResponse>>();
  run = vi.fn<() => Observable<EmailDigestRunResponse>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

interface Harness {
  fixture: ComponentFixture<NotificationsPage>;
  page: NotificationsPage;
  api: NotificationsApiStub;
}

function text(fixture: ComponentFixture<NotificationsPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function setup(): Harness {
  const api = new NotificationsApiStub();
  api.getSettings.mockReturnValue(of({ data: SETTINGS }));
  api.updateSettings.mockImplementation((payload) =>
    of({ data: { ...SETTINGS, ...payload } }),
  );
  api.listOutbox.mockReturnValue(of(OUTBOX));
  api.sendTest.mockReturnValue(
    of({ data: { sent: true, recipient: 'admin@site.local', itemCount: 3 } }),
  );
  api.run.mockReturnValue(
    of({
      data: {
        digestDate: '2026-12-14',
        status: 'SENT',
        totalItems: 3,
        recipients: 4,
        created: 4,
        sent: 4,
        failed: 0,
        pending: 0,
      },
    }),
  );

  TestBed.configureTestingModule({
    imports: [NotificationsPage],
    providers: [
      provideRouter([]),
      { provide: NotificationsApi, useValue: api },
      {
        provide: PermissionService,
        useValue: new PermissionsStub(['alerts.settings']),
      },
    ],
  });

  const fixture = TestBed.createComponent(NotificationsPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

describe('NotificationsPage', () => {
  it('carga la configuración y la cola de salida', () => {
    const { fixture, api } = setup();

    expect(api.getSettings).toHaveBeenCalled();
    expect(api.listOutbox).toHaveBeenCalledWith({
      status: '',
      digestDate: '',
      page: 1,
    });

    const content = text(fixture);
    expect(content).toContain('Notificaciones por correo');
    expect(content).toContain('Todavía no se ha ejecutado el resumen.');
    expect(content).toContain('14/12/2026');
    expect(content).toContain('Administrador');
    expect(content).toContain('admin@site.local');
    expect(content).toContain('Enviado');
    expect(content).toContain('Mostrando 1 de 1 correos.');
  });

  it('muestra el resultado de la última ejecución y su error acotado', () => {
    const { fixture, api } = setup();
    api.getSettings.mockReturnValue(
      of({
        data: {
          ...LAST_RUN,
          lastError: 'Uno o más correos no se pudieron entregar.',
        },
      }),
    );

    const { page } = { page: fixture.componentInstance };
    page.retry();
    fixture.detectChanges();

    const content = text(fixture);
    expect(content).toContain('Ejecutado el 14/12/2026 07:00');
    expect(content).toContain('para el día 14/12/2026.');
    expect(content).toContain('Último error:');
  });

  it('guarda la configuración con la hora convertida a hora y minuto', () => {
    const { fixture, page, api } = setup();

    page.settingsForm.patchValue({
      enabled: true,
      sendTime: '08:30',
      includeDueSoon: false,
    });
    page.save();
    fixture.detectChanges();

    expect(api.updateSettings).toHaveBeenCalledWith({
      enabled: true,
      sendHour: 8,
      sendMinute: 30,
      includeExpired: true,
      includeDueSoon: false,
    });
    expect(page.dirty()).toBe(false);
    expect(text(fixture)).toContain('Configuración guardada.');
  });

  it('rechaza una hora inválida sin llamar al servidor', () => {
    const { fixture, page, api } = setup();

    page.settingsForm.patchValue({ sendTime: '99:99' });
    page.save();
    fixture.detectChanges();

    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Indica una hora válida entre 00:00 y 23:59.',
    );
  });

  it('envía el correo de prueba solo al actor y muestra el resultado', () => {
    const { fixture, page, api } = setup();

    page.sendTest();
    fixture.detectChanges();

    expect(api.sendTest).toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Correo de prueba enviado a admin@site.local con 3 alertas.',
    );
  });

  it('no permite ejecutar el resumen mientras esté desactivado', () => {
    const { fixture, page, api } = setup();

    expect(page.canRun()).toBe(false);
    page.run();
    expect(api.run).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Activa y guarda el resumen diario para poder ejecutarlo.',
    );
  });

  it('ejecuta el resumen, muestra el resultado y refresca la cola', () => {
    const { fixture, page, api } = setup();
    api.getSettings.mockReturnValue(of({ data: LAST_RUN }));

    page.retry();
    fixture.detectChanges();
    expect(page.canRun()).toBe(true);

    const outboxCalls = api.listOutbox.mock.calls.length;
    page.run();
    fixture.detectChanges();

    expect(api.run).toHaveBeenCalled();
    expect(api.listOutbox.mock.calls.length).toBeGreaterThan(outboxCalls);
    expect(text(fixture)).toContain(
      'Resultado Enviado: 3 alertas, 4 destinatarios, 4 enviados, 0 fallidos y 0 pendientes.',
    );
  });

  it('aplica filtros de estado y día, pagina y limpia', () => {
    const { page, api } = setup();

    page.outboxForm.setValue({ status: 'FAILED', digestDate: '2026-12-10' });
    page.applyOutboxFilters();
    expect(api.listOutbox).toHaveBeenLastCalledWith({
      status: 'FAILED',
      digestDate: '2026-12-10',
      page: 1,
    });

    page.changePage(2);
    expect(api.listOutbox).toHaveBeenLastCalledWith({
      status: 'FAILED',
      digestDate: '2026-12-10',
      page: 2,
    });

    page.clearOutboxFilters();
    expect(api.listOutbox).toHaveBeenLastCalledWith({
      status: '',
      digestDate: '',
      page: 1,
    });
  });

  it('distingue una cola vacía con filtros de una sin filtros', () => {
    const { fixture, page, api } = setup();
    api.listOutbox.mockReturnValue(of(EMPTY_OUTBOX));

    page.outboxForm.setValue({ status: 'FAILED', digestDate: '' });
    page.applyOutboxFilters();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No hay correos que coincidan con los filtros seleccionados.',
    );

    page.clearOutboxFilters();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Todavía no se ha generado ningún correo.');
  });

  it('traduce el error de correo deshabilitado y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.getSettings.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            503,
            'EMAIL_TRANSPORT_UNAVAILABLE',
            'El correo no está disponible.',
          ),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('El correo no está disponible.');

    api.getSettings.mockReturnValue(of({ data: SETTINGS }));
    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Configuración del resumen diario');
  });
});
