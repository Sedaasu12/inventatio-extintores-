import { CLOCK_TOLERANCE_MS } from '../time/instant';

/**
 * Metadatos de un borrador confirmado desde un dispositivo offline (D-14).
 * La hora del hecho (`movedAt`/`inspectedAt`) viaja en el payload; aquí se
 * conserva la hora del servidor (`syncedAt`) y el reloj declarado por el
 * dispositivo para detectar desfases.
 */
export interface OfflineCaptureContext {
  deviceId: string;
  syncedAt: Date;
  clientUuid: string;
  clientClockAt?: Date | null;
}

export interface CaptureAuditData {
  captureMode: 'OFFLINE';
  deviceId: string;
  syncedAt: string;
  clientUuid: string;
  clientClockAt: string | null;
  clockSkewSeconds: number | null;
  clockSkewWarning: boolean;
}

export function captureAuditData(
  capture: OfflineCaptureContext | undefined,
): CaptureAuditData | Record<string, never> {
  if (capture === undefined) {
    return {};
  }

  const clientClockAt = capture.clientClockAt ?? null;
  const skewMs =
    clientClockAt === null
      ? null
      : clientClockAt.getTime() - capture.syncedAt.getTime();

  return {
    captureMode: 'OFFLINE',
    deviceId: capture.deviceId,
    syncedAt: capture.syncedAt.toISOString(),
    clientUuid: capture.clientUuid,
    clientClockAt: clientClockAt === null ? null : clientClockAt.toISOString(),
    clockSkewSeconds: skewMs === null ? null : Math.round(skewMs / 1000),
    clockSkewWarning:
      skewMs === null ? false : Math.abs(skewMs) > CLOCK_TOLERANCE_MS,
  };
}
