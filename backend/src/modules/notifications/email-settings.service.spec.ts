import { dateInTimeZone, timeInTimeZone } from '../../common/time/calendar';
import {
  EMAIL_DIGEST_DEFAULT_HOUR,
  EMAIL_DIGEST_DEFAULT_MINUTE,
  effectiveEmailSettings,
} from './email-settings.service';

describe('EmailSettingsService - valores efectivos (fase 5)', () => {
  it('T-MAIL-01: sin fila usa 07:00, VENCIDO/POR_VENCER y desactivado', () => {
    const settings = effectiveEmailSettings(null);

    expect(settings.id).toBeNull();
    expect(settings.enabled).toBe(false);
    expect(settings.sendHour).toBe(EMAIL_DIGEST_DEFAULT_HOUR);
    expect(settings.sendMinute).toBe(EMAIL_DIGEST_DEFAULT_MINUTE);
    expect(settings.includeExpired).toBe(true);
    expect(settings.includeDueSoon).toBe(true);
    expect(settings.lastRunDate).toBeNull();
    expect(settings.lastRunStatus).toBeNull();
  });
});

describe('Hora local del resumen (T-MAIL-13)', () => {
  it('usa America/Lima y no el UTC del servidor', () => {
    const instant = new Date('2026-12-14T12:00:00.000Z');

    expect(timeInTimeZone(instant, 'America/Lima')).toEqual({
      hour: 7,
      minute: 0,
    });
    expect(dateInTimeZone(instant, 'America/Lima')).toBe('2026-12-14');
  });

  it('cruza la medianoche local sin cambiar de día en UTC', () => {
    const instant = new Date('2026-12-14T04:30:00.000Z');

    expect(timeInTimeZone(instant, 'America/Lima')).toEqual({
      hour: 23,
      minute: 30,
    });
    expect(dateInTimeZone(instant, 'America/Lima')).toBe('2026-12-13');
  });
});
