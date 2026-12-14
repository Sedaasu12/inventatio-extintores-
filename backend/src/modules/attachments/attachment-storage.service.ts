import { Inject, Injectable } from '@nestjs/common';
import { AttachmentEntityType } from '@prisma/client';
import { createReadStream, type ReadStream } from 'node:fs';
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';

/**
 * Almacenamiento local de adjuntos.
 *
 * La base de datos guarda una clave relativa generada por el servidor; nunca
 * se acepta una ruta del cliente. El directorio raíz se configura con
 * `UPLOADS_DIR` y queda fuera del repositorio.
 */
@Injectable()
export class AttachmentStorageService {
  private readonly root: string;

  constructor(@Inject(APP_ENV) env: AppEnv) {
    this.root = resolve(env.uploadsDir);
  }

  /** Clave opaca, sin extensión, para no depender del nombre del cliente. */
  createKey(entityType: AttachmentEntityType, now: Date = new Date()): string {
    const year = now.getUTCFullYear().toString();
    const month = (now.getUTCMonth() + 1).toString().padStart(2, '0');
    return `${entityType.toLowerCase()}/${year}/${month}/${randomUUID()}`;
  }

  resolvePath(storageKey: string): string {
    const normalized = storageKey.replace(/\\/g, '/');
    if (
      normalized === '' ||
      normalized.startsWith('/') ||
      normalized.includes('\0') ||
      normalized.split('/').some((part) => part === '..' || part === '')
    ) {
      throw new Error('Clave de almacenamiento inválida.');
    }

    const full = resolve(this.root, normalized);
    const rootPrefix = this.root.endsWith(sep)
      ? this.root
      : `${this.root}${sep}`;
    if (!full.startsWith(rootPrefix)) {
      throw new Error('La clave de almacenamiento sale del directorio raíz.');
    }
    return full;
  }

  /**
   * Escribe en un archivo temporal y renombra al destino final. El renombrado
   * es atómico dentro del mismo sistema de archivos: nunca se expone un archivo
   * a medio escribir.
   */
  async write(storageKey: string, content: Buffer): Promise<void> {
    const full = this.resolvePath(storageKey);
    await mkdir(dirname(full), { recursive: true });
    const temporary = `${full}.tmp-${randomUUID()}`;
    await writeFile(temporary, content, { flag: 'wx' });
    try {
      await rename(temporary, full);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  read(storageKey: string): ReadStream {
    return createReadStream(this.resolvePath(storageKey));
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      await access(this.resolvePath(storageKey));
      return true;
    } catch {
      return false;
    }
  }

  /** Solo se usa para limpiar un archivo recién escrito si falla la BD. */
  async remove(storageKey: string): Promise<void> {
    await rm(this.resolvePath(storageKey), { force: true });
  }
}
