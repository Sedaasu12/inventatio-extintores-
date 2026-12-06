import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../api/api-error';
import { OfflineStoreService } from './offline-store.service';
import { SyncApiService } from './sync-api.service';
import { StoredDraft } from './sync.models';

/** Resumen de un intento de sincronización de la cola local. */
export interface DraftSyncOutcome {
  attempted: number;
  confirmed: number;
  duplicate: number;
  rejected: number;
  /** Borradores que el servidor no devolvió y quedaron pendientes. */
  unprocessed: number;
  /** `true` cuando falló la red antes de obtener una respuesta. */
  offline: boolean;
}

export interface DraftSyncOptions {
  /**
   * Sincroniza solo estos borradores (por ejemplo, para reintentar un
   * conflicto concreto). Sin esta opción solo se envían los pendientes.
   */
  clientUuids?: readonly string[];
}

function emptyOutcome(offline = false): DraftSyncOutcome {
  return {
    attempted: 0,
    confirmed: 0,
    duplicate: 0,
    rejected: 0,
    unprocessed: 0,
    offline,
  };
}

function isOfflineError(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    (error.status === 0 || error.code === 'NETWORK_ERROR')
  );
}

/**
 * Cola de borradores de la fase 11D.
 *
 * Envía los borradores cifrados al servidor y refleja el resultado local:
 * confirmados y duplicados se eliminan; los rechazos quedan como conflicto con
 * su código y mensaje. Un fallo de red no descarta nada: los borradores vuelven
 * a pendiente y se reintentan después.
 */
@Injectable({ providedIn: 'root' })
export class DraftQueueService {
  private readonly store = inject(OfflineStoreService);
  private readonly api = inject(SyncApiService);

  list(userId: string): Promise<StoredDraft[]> {
    return this.store.listDrafts(userId);
  }

  pendingCount(userId: string): Promise<number> {
    return this.store.countPending(userId);
  }

  async sync(
    userId: string,
    options: DraftSyncOptions = {},
  ): Promise<DraftSyncOutcome> {
    const all = await this.store.listDrafts(userId);
    const selected =
      options.clientUuids === undefined
        ? all.filter(
            (draft) =>
              draft.status === 'PENDING' || draft.status === 'SYNCING',
          )
        : all.filter((draft) =>
            options.clientUuids?.includes(draft.clientUuid),
          );

    if (selected.length === 0) {
      return emptyOutcome();
    }

    const outcome = emptyOutcome();
    const groups = new Map<string, StoredDraft[]>();
    for (const draft of selected) {
      const group = groups.get(draft.deviceId) ?? [];
      group.push(draft);
      groups.set(draft.deviceId, group);
    }

    for (const [deviceId, group] of groups) {
      const partial = await this.submitGroup(userId, deviceId, group);
      outcome.attempted += partial.attempted;
      outcome.confirmed += partial.confirmed;
      outcome.duplicate += partial.duplicate;
      outcome.rejected += partial.rejected;
      outcome.unprocessed += partial.unprocessed;
      outcome.offline = outcome.offline || partial.offline;
    }

    return outcome;
  }

  private async submitGroup(
    userId: string,
    deviceId: string,
    group: StoredDraft[],
  ): Promise<DraftSyncOutcome> {
    const outcome = emptyOutcome();
    outcome.attempted = group.length;

    for (const draft of group) {
      await this.store.markSyncing(draft.clientUuid, userId);
    }

    let response;
    try {
      response = await firstValueFrom(
        this.api.submitDrafts(
          deviceId,
          group.map((draft) => draft.draft),
        ),
      );
    } catch (error) {
      for (const draft of group) {
        await this.store.markPending(draft.clientUuid, userId);
      }
      if (isOfflineError(error)) {
        outcome.offline = true;
        outcome.unprocessed = group.length;
        return outcome;
      }
      throw error;
    }

    const byUuid = new Map(group.map((draft) => [draft.clientUuid, draft]));
    const answered = new Set<string>();

    for (const result of response.results) {
      const draft = byUuid.get(result.clientUuid);
      if (draft === undefined) {
        continue;
      }
      answered.add(result.clientUuid);

      if (result.status === 'CONFIRMED' || result.status === 'DUPLICATE') {
        await this.store.deleteDraft(result.clientUuid);
        if (result.status === 'CONFIRMED') {
          outcome.confirmed += 1;
        } else {
          outcome.duplicate += 1;
        }
        continue;
      }

      await this.store.markConflict(
        result.clientUuid,
        userId,
        result.code ?? 'RULE_VIOLATION',
        result.message ?? '',
      );
      outcome.rejected += 1;
    }

    for (const draft of group) {
      if (!answered.has(draft.clientUuid)) {
        await this.store.markPending(draft.clientUuid, userId);
        outcome.unprocessed += 1;
      }
    }

    return outcome;
  }
}
