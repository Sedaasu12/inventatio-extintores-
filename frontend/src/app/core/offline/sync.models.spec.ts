import { SyncWindowView, isWindowOpen } from './sync.models';

const windowAt = (overrides: Partial<SyncWindowView> = {}): SyncWindowView => ({
  windowDays: 7,
  anchorAt: '2026-12-04T12:00:00.000Z',
  expiresAt: '2026-12-11T12:00:00.000Z',
  remainingMs: 7 * 24 * 60 * 60 * 1000,
  withinWindow: true,
  ...overrides,
});

const NOW = new Date('2026-12-08T12:00:00.000Z');

describe('isWindowOpen', () => {
  it('rechaza una ventana ausente', () => {
    expect(isWindowOpen(null, NOW)).toBe(false);
    expect(isWindowOpen(undefined, NOW)).toBe(false);
  });

  it('rechaza una ventana marcada como vencida por el servidor', () => {
    expect(isWindowOpen(windowAt({ withinWindow: false }), NOW)).toBe(false);
  });

  it('acepta una ventana vigente dentro del plazo de 7 días', () => {
    expect(isWindowOpen(windowAt(), NOW)).toBe(true);
  });

  it('rechaza una ventana cuyo vencimiento ya pasó aunque el indicador siga activo', () => {
    expect(
      isWindowOpen(
        windowAt({
          expiresAt: '2026-12-07T12:00:00.000Z',
          withinWindow: true,
        }),
        NOW,
      ),
    ).toBe(false);
  });

  it('considera abierta la ventana en el instante exacto de vencimiento', () => {
    expect(
      isWindowOpen(
        windowAt({ expiresAt: NOW.toISOString(), withinWindow: true }),
        NOW,
      ),
    ).toBe(true);
  });
});
