import { Injectable, inject } from '@angular/core';
import { OfflineCryptoService, EncryptedEnvelope } from './offline-crypto.service';
import { openOfflineDatabase, withStore } from './offline-db';
import {
  StoredDraft,
  StoredDraftStatus,
  SyncDraft,
  SyncDraftKind,
  SyncScopeView,
} from './sync.models';

interface SnapshotRecord {
  userId: string;
  deviceId: string;
  serverTime: string;
  lastSyncAt: string | null;
  savedAt: string;
  expiresAt: string;
  envelope: EncryptedEnvelope;
}

interface DraftRecord {
  clientUuid: string;
  userId: string;
  deviceId: string;
  kind: SyncDraftKind;
  status: StoredDraftStatus;
  createdAt: string;
  updatedAt: string;
  envelope: EncryptedEnvelope;
  conflictCode?: string;
  conflictMessage?: string;
  resourceType?: StoredDraft['resourceType'];
  resourceId?: string;
}

export interface CachedScope {
  scope: SyncScopeView;
  deviceId: string;
  serverTime: string;
  lastSyncAt: string | null;
  savedAt: string;
  expiresAt: string;
}

/**
 * Almacén local cifrado del alcance y la cola de borradores.
 *
 * La metadata mínima para listar la cola (tipo, estado y fechas) queda legible;
 * el contenido del borrador y la ficha completa se guardan cifrados.
 */
@Injectable({ providedIn: 'root' })
export class OfflineStoreService {
  private readonly crypto = inject(OfflineCryptoService);

  async saveScope(
    userId: string,
    deviceId: string,
    scope: SyncScopeView,
  ): Promise<void> {
    const envelope = await this.crypto.encrypt(
      userId,
      scope,
      this.scopeContext(userId, deviceId),
    );
    const record: SnapshotRecord = {
      userId,
      deviceId,
      serverTime: scope.serverTime,
      lastSyncAt: scope.device.lastSyncAt,
      savedAt: new Date().toISOString(),
      expiresAt: scope.syncWindow.expiresAt,
      envelope,
    };

    const db = await openOfflineDatabase();
    try {
      await withStore(db, 'snapshots', 'readwrite', (store) =>
        store.put(record),
      );
    } finally {
      db.close();
    }
  }

  async loadScope(userId: string): Promise<CachedScope | null> {
    const db = await openOfflineDatabase();
    try {
      const record = (await withStore(db, 'snapshots', 'readonly', (store) =>
        store.get(userId),
      )) as SnapshotRecord | undefined;
      if (record === undefined) {
        return null;
      }

      try {
        const scope = await this.crypto.decrypt<SyncScopeView>(
          userId,
          record.envelope,
          this.scopeContext(userId, record.deviceId),
        );
        return {
          scope,
          deviceId: record.deviceId,
          serverTime: record.serverTime,
          lastSyncAt: record.lastSyncAt,
          savedAt: record.savedAt,
          expiresAt: record.expiresAt,
        };
      } catch {
        // Clave eliminada o dato corrupto: no es utilizable.
        await this.deleteSnapshot(userId);
        return null;
      }
    } finally {
      db.close();
    }
  }

  async deleteSnapshot(userId: string): Promise<void> {
    const db = await openOfflineDatabase();
    try {
      await withStore(db, 'snapshots', 'readwrite', (store) =>
        store.delete(userId),
      );
    } finally {
      db.close();
    }
  }

  async saveDraft(
    userId: string,
    deviceId: string,
    draft: SyncDraft,
  ): Promise<void> {
    const now = new Date().toISOString();
    const db = await openOfflineDatabase();
    try {
      const existing = (await withStore(db, 'drafts', 'readonly', (store) =>
        store.get(draft.clientUuid),
      )) as DraftRecord | undefined;
      const envelope = await this.crypto.encrypt(
        userId,
        draft,
        this.draftContext(userId, draft.clientUuid),
      );
      const record: DraftRecord = {
        clientUuid: draft.clientUuid,
        userId,
        deviceId,
        kind: draft.kind,
        status: 'PENDING',
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        envelope,
      };
      await withStore(db, 'drafts', 'readwrite', (store) => store.put(record));
    } finally {
      db.close();
    }
  }

  async listDrafts(userId: string): Promise<StoredDraft[]> {
    const db = await openOfflineDatabase();
    let records: DraftRecord[];
    try {
      records = (await withStore(db, 'drafts', 'readonly', (store) =>
        store.index('byUser').getAll(userId),
      )) as DraftRecord[];
    } finally {
      db.close();
    }

    const drafts: StoredDraft[] = [];
    for (const record of records) {
      try {
        const draft = await this.crypto.decrypt<SyncDraft>(
          userId,
          record.envelope,
          this.draftContext(userId, record.clientUuid),
        );
        drafts.push({
          clientUuid: record.clientUuid,
          userId: record.userId,
          deviceId: record.deviceId,
          kind: record.kind,
          status: record.status,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          draft,
          conflictCode: record.conflictCode,
          conflictMessage: record.conflictMessage,
          resourceType: record.resourceType,
          resourceId: record.resourceId,
        });
      } catch {
        await this.deleteDraft(record.clientUuid);
      }
    }

    return drafts.sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt),
    );
  }

  async countPending(userId: string): Promise<number> {
    const drafts = await this.listDrafts(userId);
    return drafts.filter((draft) => draft.status !== 'CONFLICT').length;
  }

  async markSyncing(clientUuid: string, userId: string): Promise<void> {
    await this.patchDraft(userId, clientUuid, (record) => ({
      ...record,
      status: 'SYNCING',
      updatedAt: new Date().toISOString(),
    }));
  }

  async markConflict(
    clientUuid: string,
    userId: string,
    code: string,
    message: string,
  ): Promise<void> {
    await this.patchDraft(userId, clientUuid, (record) => ({
      ...record,
      status: 'CONFLICT',
      conflictCode: code,
      conflictMessage: message,
      updatedAt: new Date().toISOString(),
    }));
  }

  async markPending(clientUuid: string, userId: string): Promise<void> {
    await this.patchDraft(userId, clientUuid, (record) => ({
      ...record,
      status: 'PENDING',
      conflictCode: undefined,
      conflictMessage: undefined,
      updatedAt: new Date().toISOString(),
    }));
  }

  async deleteDraft(clientUuid: string): Promise<void> {
    const db = await openOfflineDatabase();
    try {
      await withStore(db, 'drafts', 'readwrite', (store) =>
        store.delete(clientUuid),
      );
    } finally {
      db.close();
    }
  }

  /** Elimina los datos del usuario y su clave (cierre de sesión). */
  async clearUser(userId: string): Promise<void> {
    const db = await openOfflineDatabase();
    try {
      await withStore(db, 'snapshots', 'readwrite', (store) =>
        store.delete(userId),
      );
      await this.deleteDraftsByUser(db, userId);
    } finally {
      db.close();
    }
    await this.crypto.reset(userId);
  }

  private deleteDraftsByUser(
    db: IDBDatabase,
    userId: string,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', 'readwrite');
      const store = transaction.objectStore('drafts');
      const request = store.index('byUser').getAllKeys(userId);
      request.onsuccess = () => {
        for (const key of request.result) {
          store.delete(key);
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Falló la transacción.'));
      transaction.onabort = () =>
        reject(
          transaction.error ?? new Error('La transacción fue abortada.'),
        );
    });
  }

  private async patchDraft(
    userId: string,
    clientUuid: string,
    update: (record: DraftRecord) => DraftRecord,
  ): Promise<void> {
    const db = await openOfflineDatabase();
    try {
      const record = (await withStore(db, 'drafts', 'readonly', (store) =>
        store.get(clientUuid),
      )) as DraftRecord | undefined;
      if (record === undefined || record.userId !== userId) {
        return;
      }
      await withStore(db, 'drafts', 'readwrite', (store) =>
        store.put(update(record)),
      );
    } finally {
      db.close();
    }
  }

  private scopeContext(userId: string, deviceId: string): string {
    return `scope:${userId}:${deviceId}`;
  }

  private draftContext(userId: string, clientUuid: string): string {
    return `draft:${userId}:${clientUuid}`;
  }
}
