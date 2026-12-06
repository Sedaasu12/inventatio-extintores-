import { SYNC_WINDOW_MS, computeSyncWindow } from './sync-window';

describe('computeSyncWindow', () => {
  const createdAt = new Date('2026-01-01T12:00:00.000Z');

  it('usa lastSyncAt como ancla cuando existe', () => {
    const lastSyncAt = new Date('2026-01-10T12:00:00.000Z');
    const window = computeSyncWindow({
      lastSyncAt,
      createdAt,
      now: new Date('2026-01-12T12:00:00.000Z'),
    });

    expect(window.anchorAt).toEqual(lastSyncAt);
    expect(window.expiresAt).toEqual(
      new Date(lastSyncAt.getTime() + SYNC_WINDOW_MS),
    );
    expect(window.withinWindow).toBe(true);
    expect(window.remainingMs).toBe(5 * 24 * 60 * 60 * 1000);
  });

  it('usa createdAt cuando el dispositivo nunca sincronizó', () => {
    const window = computeSyncWindow({
      lastSyncAt: null,
      createdAt,
      now: new Date('2026-01-02T12:00:00.000Z'),
    });

    expect(window.anchorAt).toEqual(createdAt);
    expect(window.expiresAt).toEqual(
      new Date(createdAt.getTime() + SYNC_WINDOW_MS),
    );
    expect(window.withinWindow).toBe(true);
  });

  it('mantiene la ventana abierta en el instante exacto de vencimiento', () => {
    const expiresAt = new Date(createdAt.getTime() + SYNC_WINDOW_MS);
    const window = computeSyncWindow({
      lastSyncAt: null,
      createdAt,
      now: expiresAt,
    });

    expect(window.withinWindow).toBe(true);
    expect(window.remainingMs).toBe(0);
  });

  it('rechaza un milisegundo después del vencimiento', () => {
    const expiresAt = new Date(createdAt.getTime() + SYNC_WINDOW_MS);
    const window = computeSyncWindow({
      lastSyncAt: null,
      createdAt,
      now: new Date(expiresAt.getTime() + 1),
    });

    expect(window.withinWindow).toBe(false);
    expect(window.remainingMs).toBe(0);
  });
});
