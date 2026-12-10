import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AlertsApi } from '../alerts.api';
import {
  AlertSetting,
  AlertSettingsResponse,
  UpdateAlertSettingPayload,
} from '../alerts.models';
import { AlertSettingsPage } from './alert-settings-page';

const SETTINGS: AlertSetting[] = [
  {
    eventType: 'EQUIPO',
    daysBefore: 60,
    enabled: true,
    updatedAt: '2026-11-20T15:00:00.000Z',
    updatedBy: { id: 'user-1', fullName: 'Ana Admin' },
  },
  {
    eventType: 'INSPECCION',
    daysBefore: null,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  },
  {
    eventType: 'MANTENIMIENTO',
    daysBefore: null,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  },
  {
    eventType: 'RECARGA',
    daysBefore: null,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  },
  {
    eventType: 'PRUEBA_HIDROSTATICA',
    daysBefore: null,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  },
  {
    eventType: 'RETORNO_MANTENIMIENTO',
    daysBefore: null,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  },
];

class AlertsApiStub {
  getSettings = vi.fn<() => Observable<AlertSettingsResponse>>();
  updateSetting = vi.fn<
    (
      eventType: string,
      payload: UpdateAlertSettingPayload,
    ) => Observable<unknown>
  >();
}

function setup(settings: AlertSetting[] = SETTINGS): {
  fixture: ComponentFixture<AlertSettingsPage>;
  page: AlertSettingsPage;
  api: AlertsApiStub;
} {
  const api = new AlertsApiStub();
  api.getSettings.mockReturnValue(of({ data: settings }));
  api.updateSetting.mockReturnValue(of({}));

  TestBed.configureTestingModule({
    imports: [AlertSettingsPage],
    providers: [
      provideRouter([]),
      { provide: AlertsApi, useValue: api },
    ],
  });

  const fixture = TestBed.createComponent(AlertSettingsPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<AlertSettingsPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('AlertSettingsPage', () => {
  it('lista las seis categorías con su configuración guardada', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(page.rows().map((row) => row.eventType)).toEqual([
      'EQUIPO',
      'INSPECCION',
      'MANTENIMIENTO',
      'RECARGA',
      'PRUEBA_HIDROSTATICA',
      'RETORNO_MANTENIMIENTO',
    ]);
    expect(content).toContain('Vencimiento del equipo');
    expect(content).toContain('Retorno de mantenimiento pendiente');
    expect(content).toContain('Ana Admin');
    expect(content).toContain('Sin cambios registrados');

    const equipo = page.rows()[0];
    expect(equipo.form.controls.daysBefore.value).toBe(60);
    const inspeccion = page.rows()[1];
    expect(inspeccion.form.controls.daysBefore.value).toBe('');
  });

  it('guarda los días y el estado de la categoría modificada', () => {
    const { fixture, page, api } = setup();
    const inspeccion = page.rows()[1];

    inspeccion.form.controls.daysBefore.setValue('30');
    inspeccion.form.controls.enabled.setValue(false);
    expect(page.isDirty('INSPECCION')).toBe(true);

    page.save(inspeccion);
    fixture.detectChanges();

    expect(api.updateSetting).toHaveBeenCalledWith('INSPECCION', {
      daysBefore: 30,
      enabled: false,
    });
    expect(page.isDirty('INSPECCION')).toBe(false);
    expect(text(fixture)).toContain('Configuración guardada.');
  });

  it('envía null cuando el umbral queda vacío', () => {
    const { page, api } = setup();
    const equipo = page.rows()[0];

    equipo.form.controls.daysBefore.setValue('');
    page.save(equipo);

    expect(api.updateSetting).toHaveBeenCalledWith('EQUIPO', {
      daysBefore: null,
      enabled: true,
    });
  });

  it('acepta el número que entrega un campo de tipo number', () => {
    const { page, api } = setup();
    const inspeccion = page.rows()[1];

    inspeccion.form.controls.daysBefore.setValue(21);
    page.save(inspeccion);

    expect(api.updateSetting).toHaveBeenCalledWith('INSPECCION', {
      daysBefore: 21,
      enabled: true,
    });
  });

  it('rechaza días no válidos sin llamar a la API', () => {
    const { fixture, page, api } = setup();
    const equipo = page.rows()[0];

    equipo.form.controls.daysBefore.setValue('treinta');
    page.save(equipo);
    fixture.detectChanges();

    expect(api.updateSetting).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Ingresa un número entero mayor o igual a cero',
    );
  });

  it('muestra el error del servidor y conserva el formulario', () => {
    const { fixture, page, api } = setup();
    api.updateSetting.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'VALIDATION_ERROR',
            'Revisa los días indicados.',
          ),
      ),
    );
    const equipo = page.rows()[0];

    equipo.form.controls.daysBefore.setValue('45');
    page.save(equipo);
    fixture.detectChanges();

    expect(text(fixture)).toContain('Revisa los días indicados.');
    expect(page.isDirty('EQUIPO')).toBe(true);
  });
});
