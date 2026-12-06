import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { OfflineCryptoService } from './offline-crypto.service';
import { openOfflineDatabase, withStore } from './offline-db';
import { OfflineStoreService } from './offline-store.service';
import { SyncDraft, SyncScopeView } from './sync.models';

const USER_A = 'user-a';
const USER_B = 'user-b';
const DEVICE_ID = 'device-1';

interface SnapshotRecord {
  userId: string;
  deviceId: string;
  envelope: { v: 1; iv: string; data: string };
}

const scope = (overrides: Partial<SyncScopeView> = {}): SyncScopeView => ({
  serverTime: '2026-12-04T15:00:00.000Z',
  user: {
    id: USER_A,
    email: 'almacen@site.local',
    fullName: 'Encargado de almacén',
    roles: ['ALMACEN'],
    permissions: ['extinguishers.read', 'locations.read'],
  },
  device: {
    id: DEVICE_ID,
    code: 'DIS-000001',
    label: 'Tablet del almacén',
    active: true,
    lastSyncAt: '2026-12-04T14:00:00.000Z',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-04T14:00:00.000Z',
    syncWindow: {
      windowDays: 7,
      anchorAt: '2026-12-04T14:00:00.000Z',
      expiresAt: '2026-12-11T14:00:00.000Z',
      remainingMs: 7 * 24 * 60 * 60 * 1000,
      withinWindow: true,
    },
  },
  syncWindow: {
    windowDays: 7,
    anchorAt: '2026-12-04T14:00:00.000Z',
    expiresAt: '2026-12-11T14:00:00.000Z',
    remainingMs: 7 * 24 * 60 * 60 * 1000,
    withinWindow: true,
  },
  locations: [],
  extinguisherTypes: [],
  externalParties: [],
  extinguishers: [],
  ...overrides,
});

const draft = (overrides: Partial<SyncDraft> = {}): SyncDraft => ({
  clientUuid: '4d1e0f43-6a1e-4a5d-9f8b-7c3b2a1d0e9f',
  kind: 'MOVEMENT',
  extinguisherId: 'extinguisher-1',
  clientClockAt: '2026-12-04T15:00:00.000Z',
  payload: {
    type: 'SALIDA',
    originLocationId: 'location-1',
    destinationLocationId: 'location-2',
    movedAt: '2026-12-04T15:00:00.000Z',
    reason: 'Instalación en el área',
    rowVersion: 1,
  },
  ...overrides,
});

describe('OfflineStoreService', () => {
  let service: OfflineStoreService;
  let crypto: OfflineCryptoService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(OfflineStoreService);
    crypto = TestBed.inject(OfflineCryptoService);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('guarda y recupera el alcance cifrado con su metadata', async () => {
    await service.saveScope(USER_A, DEVICE_ID, scope());

    const cached = await service.loadScope(USER_A);

    expect(cached).not.toBeNull();
    expect(cached?.deviceId).toBe(DEVICE_ID);
    expect(cached?.serverTime).toBe('2026-12-04T15:00:00.000Z');
    expect(cached?.lastSyncAt).toBe('2026-12-04T14:00:00.000Z');
    expect(cached?.expiresAt).toBe('2026-12-11T14:00:00.000Z');
    expect(cached?.scope.device.code).toBe('DIS-000001');
  });

  it('devuelve null cuando el usuario no tiene alcance guardado', async () => {
    await expect(service.loadScope(USER_A)).resolves.toBeNull();
  });

  it('descarta el alcance ilegible y no lo vuelve a devolver', async () => {
    await service.saveScope(USER_A, DEVICE_ID, scope());

    const db = await openOfflineDatabase();
    try {
      const record = (await withStore(db, 'snapshots', 'readonly', (store) =>
        store.get(USER_A),
      )) as SnapshotRecord;
      await withStore(db, 'snapshots', 'readwrite', (store) =>
        store.put({
          ...record,
          envelope: { ...record.envelope, data: btoa('alterado') },
        }),
      );
    } finally {
      db.close();
    }

    await expect(service.loadScope(USER_A)).resolves.toBeNull();
    await expect(service.loadScope(USER_A)).resolves.toBeNull();
  });

  it('guarda los borradores cifrados y los lista ordenados por creación', async () => {
    const first = draft({
      clientUuid: 'aaaaaaaa-1111-4111-8111-111111111111',
    });
    const second = draft({
      clientUuid: 'bbbbbbbb-2222-4222-8222-222222222222',
      kind: 'INSPECTION',
    });

    await service.saveDraft(USER_A, DEVICE_ID, first);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await service.saveDraft(USER_A, DEVICE_ID, second);

    const stored = await service.listDrafts(USER_A);

    expect(stored.map((item) => item.clientUuid)).toEqual([
      first.clientUuid,
      second.clientUuid,
    ]);
    expect(stored[0]?.draft).toEqual(first);
    expect(stored[1]?.kind).toBe('INSPECTION');
    expect(stored.every((item) => item.status === 'PENDING')).toBe(true);
  });

  it('aísla los borradores y el alcance por usuario', async () => {
    const draftA = draft({
      clientUuid: 'aaaaaaaa-1111-4111-8111-111111111111',
    });
    const draftB = draft({
      clientUuid: 'bbbbbbbb-2222-4222-8222-222222222222',
    });
    await service.saveScope(USER_A, DEVICE_ID, scope());
    await service.saveDraft(USER_A, DEVICE_ID, draftA);
    await service.saveDraft(USER_B, DEVICE_ID, draftB);

    const draftsA = await service.listDrafts(USER_A);
    const draftsB = await service.listDrafts(USER_B);

    expect(draftsA).toHaveLength(1);
    expect(draftsB).toHaveLength(1);
    expect(draftsA[0]?.userId).toBe(USER_A);
    expect(draftsA[0]?.clientUuid).toBe(draftA.clientUuid);
    expect(draftsB[0]?.userId).toBe(USER_B);
    expect(draftsB[0]?.clientUuid).toBe(draftB.clientUuid);
    await expect(service.loadScope(USER_B)).resolves.toBeNull();
  });

  it('marca conflicto, vuelve a pendiente y cuenta solo lo pendiente', async () => {
    const first = draft({
      clientUuid: 'aaaaaaaa-1111-4111-8111-111111111111',
    });
    const second = draft({
      clientUuid: 'bbbbbbbb-2222-4222-8222-222222222222',
    });
    await service.saveDraft(USER_A, DEVICE_ID, first);
    await service.saveDraft(USER_A, DEVICE_ID, second);

    await service.markSyncing(first.clientUuid, USER_A);
    await service.markConflict(
      first.clientUuid,
      USER_A,
      'ORIGIN_MISMATCH',
      'El origen cambió en el servidor.',
    );

    const conflicted = await service.listDrafts(USER_A);
    expect(
      conflicted.find((item) => item.clientUuid === first.clientUuid),
    ).toMatchObject({
      status: 'CONFLICT',
      conflictCode: 'ORIGIN_MISMATCH',
      conflictMessage: 'El origen cambió en el servidor.',
    });
    await expect(service.countPending(USER_A)).resolves.toBe(1);

    await service.markPending(first.clientUuid, USER_A);
    const reset = await service.listDrafts(USER_A);
    expect(
      reset.find((item) => item.clientUuid === first.clientUuid),
    ).toMatchObject({
      status: 'PENDING',
      conflictCode: undefined,
      conflictMessage: undefined,
    });
    await expect(service.countPending(USER_A)).resolves.toBe(2);
  });

  it('no permite cambiar el estado de un borrador de otro usuario', async () => {
    await service.saveDraft(USER_A, DEVICE_ID, draft());

    await service.markConflict(
      draft().clientUuid,
      USER_B,
      'RULE_VIOLATION',
      'No corresponde.',
    );

    const stored = await service.listDrafts(USER_A);
    expect(stored[0]?.status).toBe('PENDING');
  });

  it('elimina un borrador concreto', async () => {
    await service.saveDraft(USER_A, DEVICE_ID, draft());

    await service.deleteDraft(draft().clientUuid);

    await expect(service.listDrafts(USER_A)).resolves.toEqual([]);
  });

  it('limpia solo los datos del usuario y descarta su clave', async () => {
    const draftA = draft({
      clientUuid: 'aaaaaaaa-1111-4111-8111-111111111111',
    });
    const draftB = draft({
      clientUuid: 'bbbbbbbb-2222-4222-8222-222222222222',
    });
    const envelope = await crypto.encrypt(USER_A, { ok: true }, 'prueba');
    await service.saveScope(USER_A, DEVICE_ID, scope());
    await service.saveDraft(USER_A, DEVICE_ID, draftA);
    await service.saveDraft(USER_B, DEVICE_ID, draftB);

    await service.clearUser(USER_A);

    await expect(service.loadScope(USER_A)).resolves.toBeNull();
    await expect(service.listDrafts(USER_A)).resolves.toEqual([]);
    const kept = await service.listDrafts(USER_B);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.clientUuid).toBe(draftB.clientUuid);
    await expect(crypto.decrypt(USER_A, envelope, 'prueba')).rejects.toThrow();
  });
});
