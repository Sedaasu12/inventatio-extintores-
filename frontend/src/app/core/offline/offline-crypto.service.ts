import { Injectable } from '@angular/core';
import {
  OfflineStoreName,
  openOfflineDatabase,
  transactionDone,
} from './offline-db';

/**
 * Cifrado local del alcance y los borradores (D-14 / BR-194).
 *
 * La clave AES-GCM de 256 bits se genera en el navegador y se guarda como
 * `CryptoKey` no extraíble en IndexedDB: ni siquiera el JavaScript de la
 * aplicación puede exportarla. Cada usuario tiene su propia clave; al cerrar
 * sesión se elimina junto con sus datos.
 */
export interface EncryptedEnvelope {
  v: 1;
  iv: string;
  data: string;
}

const KEY_STORE: OfflineStoreName = 'keys';
const IV_BYTES = 12;

interface KeyRecord {
  id: string;
  key: CryptoKey;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

@Injectable({ providedIn: 'root' })
export class OfflineCryptoService {
  /** Evita generar dos claves a la vez para el mismo usuario. */
  private readonly keys = new Map<string, Promise<CryptoKey>>();

  async encrypt(
    userId: string,
    value: unknown,
    context: string,
  ): Promise<EncryptedEnvelope> {
    const key = await this.getKey(userId);
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const plaintext = new TextEncoder().encode(JSON.stringify(value));
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(context),
      },
      key,
      plaintext,
    );

    return {
      v: 1,
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(ciphertext)),
    };
  }

  async decrypt<T>(
    userId: string,
    envelope: EncryptedEnvelope,
    context: string,
  ): Promise<T> {
    if (envelope.v !== 1) {
      throw new Error('Versión de cifrado no soportada.');
    }

    const key = await this.getKey(userId);
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(envelope.iv),
        additionalData: new TextEncoder().encode(context),
      },
      key,
      fromBase64(envelope.data),
    );

    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  }

  /** Elimina la clave del usuario; los sobres cifrados dejan de ser legibles. */
  async reset(userId: string): Promise<void> {
    this.keys.delete(userId);
    const db = await openOfflineDatabase();
    try {
      const transaction = db.transaction(KEY_STORE, 'readwrite');
      transaction.objectStore(KEY_STORE).delete(this.keyId(userId));
      await transactionDone(transaction);
    } finally {
      db.close();
    }
  }

  private getKey(userId: string): Promise<CryptoKey> {
    const cached = this.keys.get(userId);
    if (cached !== undefined) {
      return cached;
    }
    const promise = this.loadOrCreateKey(userId);
    this.keys.set(userId, promise);
    return promise;
  }

  private async loadOrCreateKey(userId: string): Promise<CryptoKey> {
    const db = await openOfflineDatabase();
    try {
      const existing = await this.readKey(db, this.keyId(userId));
      if (existing !== null) {
        return existing;
      }

      const key = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
      const transaction = db.transaction(KEY_STORE, 'readwrite');
      transaction
        .objectStore(KEY_STORE)
        .add({ id: this.keyId(userId), key } satisfies KeyRecord);
      await transactionDone(transaction);
      return key;
    } finally {
      db.close();
    }
  }

  private readKey(db: IDBDatabase, id: string): Promise<CryptoKey | null> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(KEY_STORE, 'readonly');
      const request = transaction.objectStore(KEY_STORE).get(id);
      request.onsuccess = () => {
        const record = request.result as KeyRecord | undefined;
        resolve(record?.key ?? null);
      };
      request.onerror = () =>
        reject(request.error ?? new Error('No se pudo leer la clave local.'));
    });
  }

  private keyId(userId: string): string {
    return `offline-key:${userId}`;
  }
}
