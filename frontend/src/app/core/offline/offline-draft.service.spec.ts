import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { AuthUser } from '../auth/auth.models';
import { OfflineDraftService } from './offline-draft.service';
import { CachedScope, OfflineStoreService } from './offline-store.service';
import { SyncScopeView } from './sync.models';

const USER_ID = 'user-1';
const DEVICE_ID = 'device-1';
const DAY_MS = 24 * 60 * 60 * 1000;

function authUser(): AuthUser {
  return {
    id: USER_ID,
    email: 'almacen@site.local',
    fullName: 'Encargado de almacén',
    roles: ['ALMACEN'],
    permissions: ['movements.create', 'inspections.create'],
    mustChangePassword: false,
  };
}

function scope(overrides: Partial<SyncScopeView> = {}): SyncScopeView {
  const anchor = new Date(Date.now() - DAY_MS).toISOString();
  const expires = new Date(Date.now() + 6 * DAY_MS).toISOString();
  return {
    serverTime: new Date().toISOString(),
    user: {
      id: USER_ID,
      email: 'almacen@site.local',
      fullName: 'Encargado de almacén',
      roles: ['ALMACEN'],
      permissions: ['movements.create', 'inspections.create'],
    },
    device: {
      id: DEVICE_ID,
      code: 'DIS-000001',
      label: 'Tablet',
      active: true,
      lastSyncAt: anchor,
      createdAt: anchor,
      updatedAt: anchor,
      syncWindow: {
        windowDays: 7,
        anchorAt: anchor,
        expiresAt: expires,
        remainingMs: 6 * DAY_MS,
        withinWindow: true,
      },
    },
    syncWindow: {
      windowDays: 7,
      anchorAt: anchor,
      expiresAt: expires,
      remainingMs: 6 * DAY_MS,
      withinWindow: true,
    },
    locations: [],
    extinguisherTypes: [],
    externalParties: [],
    extinguishers: [],
    ...overrides,
  };
}

function cached(overrides: Partial<CachedScope> = {}): CachedScope {
  return {
    scope: scope(),
    deviceId: DEVICE_ID,
    serverTime: new Date().toISOString(),
    lastSyncAt: new Date(Date.now() - DAY_MS).toISOString(),
    savedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 6 * DAY_MS).toISOString(),
    ...overrides,
  };
}

class AuthStub {
  readonly user = signal<AuthUser | null>(authUser());
}

class StoreStub {
  loadScope = vi.fn<(userId: string) => Promise<CachedScope | null>>();
  saveDraft =
    vi.fn<(userId: string, deviceId: string, draft: unknown) => Promise<void>>();
}

async function setup(): Promise<{
  service: OfflineDraftService;
  auth: AuthStub;
  store: StoreStub;
}> {
  const auth = new AuthStub();
  const store = new StoreStub();
  store.loadScope.mockResolvedValue(cached());
  store.saveDraft.mockResolvedValue(undefined);

  TestBed.configureTestingModule({
    providers: [
      OfflineDraftService,
      { provide: AuthService, useValue: auth },
      { provide: OfflineStoreService, useValue: store },
    ],
  });

  return {
    service: TestBed.inject(OfflineDraftService),
    auth,
    store,
  };
}

const movement = {
  kind: 'MOVEMENT' as const,
  extinguisherId: 'ext-1',
  payload: { type: 'TRASLADO' },
  permission: 'movements.create',
};

describe('OfflineDraftService', () => {
  it('guarda el borrador cifrado con el dispositivo de la copia local', async () => {
    const { service, store } = await setup();

    const result = await service.save(movement);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.deviceId).toBe(DEVICE_ID);
    expect(store.saveDraft).toHaveBeenCalledWith(
      USER_ID,
      DEVICE_ID,
      expect.objectContaining({
        clientUuid: result.clientUuid,
        kind: 'MOVEMENT',
        extinguisherId: 'ext-1',
        payload: { type: 'TRASLADO' },
      }),
    );
    expect(
      new Date(
        (store.saveDraft.mock.calls[0][2] as { clientClockAt: string })
          .clientClockAt,
      ).getTime(),
    ).not.toBeNaN();
  });

  it('rechaza guardar sin usuario autenticado', async () => {
    const { service, auth } = await setup();
    auth.user.set(null);

    const result = await service.save(movement);

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.user',
    });
  });

  it('rechaza guardar sin copia local del alcance', async () => {
    const { service, store } = await setup();
    store.loadScope.mockResolvedValue(null);

    const result = await service.save(movement);

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.noScope',
    });
  });

  it('rechaza guardar con la ventana vencida', async () => {
    const { service, store } = await setup();
    store.loadScope.mockResolvedValue(
      cached({ expiresAt: new Date(Date.now() - DAY_MS).toISOString() }),
    );

    const result = await service.save(movement);

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.windowClosed',
    });
  });

  it('rechaza guardar con el dispositivo inactivo', async () => {
    const { service, store } = await setup();
    store.loadScope.mockResolvedValue(
      cached({
        scope: scope({
          device: { ...scope().device, active: false },
        }),
      }),
    );

    const result = await service.save(movement);

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.device',
    });
  });

  it('rechaza guardar sin el permiso correspondiente', async () => {
    const { service } = await setup();

    const result = await service.save({
      ...movement,
      permission: 'maintenance.manage',
    });

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.permission',
    });
  });

  it('informa si el almacenamiento cifrado falla', async () => {
    const { service, store } = await setup();
    store.saveDraft.mockRejectedValue(new Error('IndexedDB falló'));

    const result = await service.save(movement);

    expect(result).toEqual({
      ok: false,
      errorKey: 'offline.capture.error.storage',
    });
  });
});
