/**
 * Ventana máxima sin sincronizar (D-14).
 *
 * La ventana se ancla en la última sincronización exitosa del dispositivo. Si
 * nunca sincronizó, se usa su fecha de alta. No se recorta al inicio del día:
 * es una ventana móvil de siete días exactos.
 */
export const SYNC_WINDOW_DAYS = 7;
export const SYNC_WINDOW_MS = SYNC_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export interface SyncWindow {
  windowDays: number;
  anchorAt: Date;
  expiresAt: Date;
  remainingMs: number;
  withinWindow: boolean;
}

export interface SyncWindowInput {
  lastSyncAt: Date | null;
  createdAt: Date;
  now: Date;
}

export interface SyncWindowView {
  windowDays: number;
  anchorAt: string;
  expiresAt: string;
  remainingMs: number;
  withinWindow: boolean;
}

export function computeSyncWindow(input: SyncWindowInput): SyncWindow {
  const anchorAt = input.lastSyncAt ?? input.createdAt;
  const expiresAt = new Date(anchorAt.getTime() + SYNC_WINDOW_MS);
  const remainingMs = Math.max(0, expiresAt.getTime() - input.now.getTime());

  return {
    windowDays: SYNC_WINDOW_DAYS,
    anchorAt,
    expiresAt,
    remainingMs,
    withinWindow: input.now.getTime() <= expiresAt.getTime(),
  };
}

export function toSyncWindowView(window: SyncWindow): SyncWindowView {
  return {
    windowDays: window.windowDays,
    anchorAt: window.anchorAt.toISOString(),
    expiresAt: window.expiresAt.toISOString(),
    remainingMs: window.remainingMs,
    withinWindow: window.withinWindow,
  };
}
