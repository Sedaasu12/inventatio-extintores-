import { AttachmentEntityType } from '@prisma/client';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { AppEnv } from '../../config/env';
import { AttachmentStorageService } from './attachment-storage.service';

function storageFor(root: string): AttachmentStorageService {
  return new AttachmentStorageService({ uploadsDir: root } as AppEnv);
}

describe('AttachmentStorageService', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'site-attachments-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('genera una clave opaca dentro de la raíz y sin extensión', () => {
    const storage = storageFor(root);
    const key = storage.createKey(
      AttachmentEntityType.MAINTENANCE_SERVICE,
      new Date('2026-11-21T15:00:00.000Z'),
    );

    expect(key).toMatch(/^maintenance_service\/2026\/11\/[0-9a-f-]{36}$/);
    expect(storage.resolvePath(key)).toBe(
      resolve(root, key.split('/').join(sep)),
    );
  });

  it('escribe, lee y elimina un archivo', async () => {
    const storage = storageFor(root);
    const key = storage.createKey(AttachmentEntityType.INSPECTION);
    const content = Buffer.from('contenido de prueba', 'utf8');

    await storage.write(key, content);

    expect(await storage.exists(key)).toBe(true);
    const chunks: Buffer[] = [];
    for await (const chunk of storage.read(key)) {
      chunks.push(Buffer.from(chunk as Uint8Array));
    }
    expect(Buffer.concat(chunks).equals(content)).toBe(true);

    await storage.remove(key);
    expect(await storage.exists(key)).toBe(false);
  });

  it('no sobrescribe un archivo existente por accidente', async () => {
    const storage = storageFor(root);
    const key = storage.createKey(AttachmentEntityType.INSPECTION);
    await storage.write(key, Buffer.from('primero'));
    await expect(storage.write(key, Buffer.from('segundo'))).resolves.toBe(
      undefined,
    );
    expect(await readFile(storage.resolvePath(key), 'utf8')).toBe('segundo');
  });

  it.each([
    '../fuera.txt',
    'a/../../fuera.txt',
    '/absoluta.txt',
    'a//b.txt',
    'a/\u0000b.txt',
    '',
  ])('rechaza la clave con salida de la raíz: %p', (key) => {
    const storage = storageFor(root);
    expect(() => storage.resolvePath(key)).toThrow();
  });

  it('acepta claves anidadas generadas por el servidor', () => {
    const storage = storageFor(root);
    expect(() => storage.resolvePath('inspections/2026/12/x')).not.toThrow();
  });
});
