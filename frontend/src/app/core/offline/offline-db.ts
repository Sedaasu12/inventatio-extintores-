/**
 * Acceso mínimo a IndexedDB para el almacenamiento offline.
 *
 * La base no guarda datos legibles: las instantáneas del alcance y los
 * borradores se guardan como sobres cifrados (ver `OfflineCryptoService`).
 */
export const OFFLINE_DB_NAME = 'site-offline';
export const OFFLINE_DB_VERSION = 1;

export type OfflineStoreName = 'keys' | 'snapshots' | 'drafts';

export function openOfflineDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }

    const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('keys')) {
        db.createObjectStore('keys', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains('drafts')) {
        const drafts = db.createObjectStore('drafts', {
          keyPath: 'clientUuid',
        });
        drafts.createIndex('byUser', 'userId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir IndexedDB.'));
  });
}

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Falló la operación de IndexedDB.'));
  });
}

export function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Falló la transacción.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('La transacción fue abortada.'));
  });
}

export function withStore<T>(
  db: IDBDatabase,
  storeName: OfflineStoreName,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let request: IDBRequest<T> | void;
    try {
      request = action(store);
    } catch (error) {
      transaction.abort();
      reject(error);
      return;
    }

    transaction.oncomplete = () =>
      resolve(request === undefined ? undefined : request.result);
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Falló la transacción.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('La transacción fue abortada.'));
  });
}
