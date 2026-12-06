import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { TranslationKey } from '../i18n/es-PE';
import { CachedScope, OfflineStoreService } from './offline-store.service';
import { isWindowOpen, SyncDraft, SyncDraftKind } from './sync.models';

export interface SaveDraftInput {
  kind: SyncDraftKind;
  extinguisherId?: string;
  orderId?: string;
  payload: object;
  /** Permiso que el servidor exigirá al confirmar el borrador. */
  permission: string;
}

export type SaveDraftResult =
  | { ok: true; clientUuid: string; deviceId: string }
  | { ok: false; errorKey: TranslationKey };

/**
 * Guardado explícito de borradores cifrados (fase 11D).
 *
 * El formulario decide cuándo guardar: un envío en línea fallido no se
 * convierte por sí solo en borrador. Se exige una copia local vigente, el
 * dispositivo activo y el permiso correspondiente para evitar crear borradores
 * que el servidor rechazará con seguridad.
 */
@Injectable({ providedIn: 'root' })
export class OfflineDraftService {
  private readonly auth = inject(AuthService);
  private readonly store = inject(OfflineStoreService);

  async loadScope(): Promise<CachedScope | null> {
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      return null;
    }
    try {
      return await this.store.loadScope(userId);
    } catch {
      return null;
    }
  }

  async save(input: SaveDraftInput): Promise<SaveDraftResult> {
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      return { ok: false, errorKey: 'offline.capture.error.user' };
    }

    const cached = await this.loadScope();
    if (cached === null) {
      return { ok: false, errorKey: 'offline.capture.error.noScope' };
    }

    const scope = cached.scope;
    if (!scope.device.active) {
      return { ok: false, errorKey: 'offline.capture.error.device' };
    }
    if (
      !isWindowOpen(scope.syncWindow) ||
      Date.now() > new Date(cached.expiresAt).getTime()
    ) {
      return { ok: false, errorKey: 'offline.capture.error.windowClosed' };
    }
    if (!scope.user.permissions.includes(input.permission)) {
      return { ok: false, errorKey: 'offline.capture.error.permission' };
    }

    const draft: SyncDraft = {
      clientUuid: newClientUuid(),
      kind: input.kind,
      clientClockAt: new Date().toISOString(),
      payload: input.payload as Record<string, unknown>,
    };
    if (input.extinguisherId !== undefined) {
      draft.extinguisherId = input.extinguisherId;
    }
    if (input.orderId !== undefined) {
      draft.orderId = input.orderId;
    }

    try {
      await this.store.saveDraft(userId, cached.deviceId, draft);
    } catch {
      return { ok: false, errorKey: 'offline.capture.error.storage' };
    }

    return { ok: true, clientUuid: draft.clientUuid, deviceId: cached.deviceId };
  }
}

function newClientUuid(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `draft-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}
