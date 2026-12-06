import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { OfflineCryptoService } from './offline-crypto.service';

const USER_A = 'user-a';
const USER_B = 'user-b';
const CONTEXT = 'scope:user-a:device-1';

describe('OfflineCryptoService', () => {
  let service: OfflineCryptoService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(OfflineCryptoService);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cifra y descifra un objeto sin exponer el texto plano', async () => {
    const value = { assetCode: 'EXT-000123', location: 'Almacén central' };

    const envelope = await service.encrypt(USER_A, value, CONTEXT);

    expect(envelope.v).toBe(1);
    expect(envelope.iv).not.toBe('');
    expect(envelope.data).not.toBe('');
    expect(envelope.data).not.toContain('EXT-000123');
    await expect(service.decrypt(USER_A, envelope, CONTEXT)).resolves.toEqual(
      value,
    );
  });

  it('falla si el sobre se manipula', async () => {
    const envelope = await service.encrypt(USER_A, { ok: true }, CONTEXT);
    const tampered = { ...envelope, data: btoa('datos alterados') };

    await expect(
      service.decrypt(USER_A, tampered, CONTEXT),
    ).rejects.toThrow();
  });

  it('falla si el contexto asociado no coincide', async () => {
    const envelope = await service.encrypt(USER_A, { ok: true }, CONTEXT);

    await expect(
      service.decrypt(USER_A, envelope, 'scope:user-a:device-2'),
    ).rejects.toThrow();
  });

  it('aísla las claves por usuario', async () => {
    const envelope = await service.encrypt(USER_A, { ok: true }, CONTEXT);

    await expect(
      service.decrypt(USER_B, envelope, CONTEXT),
    ).rejects.toThrow();
  });

  it('rechaza una versión de cifrado desconocida', async () => {
    const envelope = await service.encrypt(USER_A, { ok: true }, CONTEXT);

    await expect(
      service.decrypt(
        USER_A,
        { ...envelope, v: 2 as unknown as 1 },
        CONTEXT,
      ),
    ).rejects.toThrow('Versión de cifrado no soportada.');
  });

  it('descarta la clave al reiniciar, de modo que lo anterior ya no se descifra', async () => {
    const envelope = await service.encrypt(USER_A, { ok: true }, CONTEXT);

    await service.reset(USER_A);

    await expect(
      service.decrypt(USER_A, envelope, CONTEXT),
    ).rejects.toThrow();
  });

  it('reutiliza la misma clave entre operaciones del mismo usuario', async () => {
    const value = { cycle: 1 };
    const first = await service.encrypt(USER_A, value, CONTEXT);
    const second = await service.encrypt(USER_A, value, CONTEXT);

    expect(second.data).not.toBe(first.data);
    await expect(service.decrypt(USER_A, first, CONTEXT)).resolves.toEqual(
      value,
    );
    await expect(service.decrypt(USER_A, second, CONTEXT)).resolves.toEqual(
      value,
    );
  });
});
