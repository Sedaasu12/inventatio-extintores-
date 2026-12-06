import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import {
  DraftQueueService,
  DraftSyncOutcome,
} from '../../core/offline/draft-queue.service';
import {
  CachedScope,
  OfflineStoreService,
} from '../../core/offline/offline-store.service';
import { SyncApiService } from '../../core/offline/sync-api.service';
import {
  ScopeExtinguisherView,
  StoredDraft,
  SyncDeviceView,
  SyncDraft,
  SyncScopeView,
  SyncStatusView,
  SyncWindowView,
} from '../../core/offline/sync.models';
import { SyncPage } from './sync-page';

const USER_ID = 'user-1';
const DEVICE_ID = 'device-1';
const DAY_MS = 24 * 60 * 60 * 1000;

function windowView(overrides: Partial<SyncWindowView> = {}): SyncWindowView {
  const anchor = new Date(Date.now() - DAY_MS);
  const expires = new Date(Date.now() + 6 * DAY_MS);
  return {
    windowDays: 7,
    anchorAt: anchor.toISOString(),
    expiresAt: expires.toISOString(),
    remainingMs: 6 * DAY_MS,
    withinWindow: true,
    ...overrides,
  };
}

function device(overrides: Partial<SyncDeviceView> = {}): SyncDeviceView {
  return {
    id: DEVICE_ID,
    code: 'DIS-000001',
    label: 'Tablet del almacén',
    active: true,
    lastSyncAt: '2026-12-04T14:00:00.000Z',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-04T14:00:00.000Z',
    syncWindow: windowView(),
    ...overrides,
  };
}

function statusView(overrides: Partial<SyncStatusView> = {}): SyncStatusView {
  const current = device(overrides.device ?? {});
  return {
    serverTime: '2026-12-04T15:00:00.000Z',
    device: current,
    syncWindow: overrides.syncWindow ?? current.syncWindow,
    canSync: true,
    ...overrides,
  };
}

function extinguisher(
  overrides: Partial<ScopeExtinguisherView> = {},
): ScopeExtinguisherView {
  return {
    id: 'ext-1',
    assetCode: 'EXT-000001',
    serialNumber: 'SN-1',
    type: {
      id: 'type-1',
      code: 'PQS',
      name: 'Polvo químico seco',
      agent: 'PQS',
      nominalCapacity: '6.00',
      capacityUnit: 'KG',
    },
    brand: 'Marca',
    model: 'Modelo',
    capacityValue: '6.00',
    capacityUnit: 'KG',
    logisticsStatus: 'ASIGNADO',
    technicalCondition: 'OPERATIVO',
    placementType: 'FIJO',
    currentLocation: {
      id: 'loc-1',
      code: 'UBI-000002',
      name: 'Almacén central',
      type: 'AREA',
      parentId: 'sede-1',
    },
    currentExternalParty: null,
    currentSince: '2026-12-04T14:00:00.000Z',
    retiredAt: null,
    rowVersion: 1,
    updatedAt: '2026-12-04T14:00:00.000Z',
    ...overrides,
  };
}

function scopeView(overrides: Partial<SyncScopeView> = {}): SyncScopeView {
  return {
    serverTime: '2026-12-04T15:00:00.000Z',
    user: {
      id: USER_ID,
      email: 'almacen@site.local',
      fullName: 'Encargado de almacén',
      roles: ['ALMACEN'],
      permissions: ['extinguishers.read', 'locations.read'],
    },
    device: device(),
    syncWindow: windowView(),
    locations: [
      {
        id: 'loc-1',
        code: 'UBI-000002',
        name: 'Almacén central',
        type: 'AREA',
        parentId: 'sede-1',
        active: true,
        updatedAt: '2026-12-04T14:00:00.000Z',
      },
    ],
    extinguisherTypes: [],
    externalParties: [],
    extinguishers: [
      extinguisher(),
      extinguisher({
        id: 'ext-2',
        assetCode: 'EXT-000002',
        serialNumber: 'SN-2',
        logisticsStatus: 'EN_ALMACEN',
        technicalCondition: 'OBSERVADO',
      }),
    ],
    ...overrides,
  };
}

function cachedScope(overrides: Partial<CachedScope> = {}): CachedScope {
  return {
    scope: scopeView(),
    deviceId: DEVICE_ID,
    serverTime: '2026-12-04T15:00:00.000Z',
    lastSyncAt: '2026-12-04T15:00:00.000Z',
    savedAt: '2026-12-04T15:05:00.000Z',
    expiresAt: new Date(Date.now() + 6 * DAY_MS).toISOString(),
    ...overrides,
  };
}

class SyncApiStub {
  listMine = vi.fn<() => Observable<{ data: SyncDeviceView[] }>>();
  status = vi.fn<(deviceId: string) => Observable<SyncStatusView>>();
  scope = vi.fn<(deviceId: string) => Observable<SyncScopeView>>();
  submitDrafts =
    vi.fn<(deviceId: string, drafts: SyncDraft[]) => Observable<unknown>>();
}

class OfflineStoreStub {
  loadScope = vi.fn<(userId: string) => Promise<CachedScope | null>>();
  saveScope =
    vi.fn<(userId: string, deviceId: string, scope: SyncScopeView) => Promise<void>>();
  deleteDraft = vi.fn<(clientUuid: string) => Promise<void>>();
}

class DraftQueueStub {
  list = vi.fn<(userId: string) => Promise<StoredDraft[]>>();
  pendingCount = vi.fn<(userId: string) => Promise<number>>();
  sync =
    vi.fn<
      (
        userId: string,
        options?: { clientUuids?: readonly string[] },
      ) => Promise<DraftSyncOutcome>
    >();
}

function storedDraft(overrides: Partial<StoredDraft> = {}): StoredDraft {
  const clientUuid = overrides.clientUuid ?? 'draft-1';
  return {
    clientUuid,
    userId: USER_ID,
    deviceId: DEVICE_ID,
    kind: 'MOVEMENT',
    status: 'PENDING',
    createdAt: '2026-12-04T15:10:00.000Z',
    updatedAt: '2026-12-04T15:10:00.000Z',
    draft: {
      clientUuid,
      kind: 'MOVEMENT',
      extinguisherId: 'ext-1',
      clientClockAt: '2026-12-04T15:10:00.000Z',
      payload: {},
    },
    ...overrides,
  };
}

function outcome(overrides: Partial<DraftSyncOutcome> = {}): DraftSyncOutcome {
  return {
    attempted: 1,
    confirmed: 1,
    duplicate: 0,
    rejected: 0,
    unprocessed: 0,
    offline: false,
    ...overrides,
  };
}

interface SetupOptions {
  devices?: SyncDeviceView[];
  status?: SyncStatusView;
  cached?: CachedScope | null;
  drafts?: StoredDraft[];
  listError?: unknown;
  statusError?: unknown;
  syncError?: unknown;
  syncOutcome?: DraftSyncOutcome;
}

async function setup(options: SetupOptions = {}): Promise<{
  fixture: ComponentFixture<SyncPage>;
  page: SyncPage;
  api: SyncApiStub;
  store: OfflineStoreStub;
  queue: DraftQueueStub;
}> {
  const api = new SyncApiStub();
  api.listMine.mockReturnValue(
    options.listError === undefined
      ? of({ data: options.devices ?? [device()] })
      : throwError(() => options.listError),
  );
  api.status.mockReturnValue(
    options.statusError === undefined
      ? of(options.status ?? statusView())
      : throwError(() => options.statusError),
  );
  api.scope.mockReturnValue(of(scopeView()));

  const store = new OfflineStoreStub();
  store.loadScope.mockResolvedValue(options.cached ?? null);
  store.saveScope.mockResolvedValue(undefined);
  store.deleteDraft.mockResolvedValue(undefined);

  const queue = new DraftQueueStub();
  queue.list.mockResolvedValue(options.drafts ?? []);
  queue.pendingCount.mockResolvedValue(0);
  queue.sync.mockImplementation(() =>
    options.syncError === undefined
      ? Promise.resolve(options.syncOutcome ?? outcome())
      : Promise.reject(options.syncError),
  );

  TestBed.configureTestingModule({
    imports: [SyncPage],
    providers: [
      { provide: SyncApiService, useValue: api },
      { provide: OfflineStoreService, useValue: store },
      { provide: DraftQueueService, useValue: queue },
      { provide: AuthService, useValue: { user: () => ({ id: USER_ID }) } },
    ],
  });

  const fixture = TestBed.createComponent(SyncPage);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, store, queue };
}

function text(fixture: ComponentFixture<SyncPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function findButton(
  fixture: ComponentFixture<SyncPage>,
  label: string,
): HTMLButtonElement | undefined {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
  ).find((button) => (button.textContent ?? '').includes(label));
}

describe('SyncPage', () => {
  it('lista los dispositivos, selecciona el primero y muestra la ventana', async () => {
    const { fixture, api } = await setup();

    expect(api.listMine).toHaveBeenCalled();
    expect(api.status).toHaveBeenCalledWith(DEVICE_ID);
    expect(text(fixture)).toContain('Tablet del almacén');
    expect(text(fixture)).toContain('DIS-000001');
    expect(text(fixture)).toContain('Ventana de 7 días');
    expect(text(fixture)).toContain(
      'La ventana de sincronización está vigente.',
    );
  });

  it('descarga el alcance y lo guarda cifrado para el usuario', async () => {
    const { fixture, page, api, store } = await setup();
    store.loadScope.mockResolvedValue(cachedScope());

    await page.downloadScope();
    fixture.detectChanges();

    expect(api.scope).toHaveBeenCalledWith(DEVICE_ID);
    expect(store.saveScope).toHaveBeenCalledWith(
      USER_ID,
      DEVICE_ID,
      expect.objectContaining({
        device: expect.objectContaining({ id: DEVICE_ID }),
      }),
    );
    expect(text(fixture)).toContain(
      'Alcance de 2 extintores guardado y cifrado.',
    );
    expect(text(fixture)).toContain('EXT-000001');
  });

  it('usa la copia local cuando no hay conexión con el servidor', async () => {
    const { fixture } = await setup({
      listError: new ApiClientError(0, 'NETWORK_ERROR', 'Sin conexión'),
      cached: cachedScope(),
    });

    const content = text(fixture);
    expect(content).toContain('Sin conexión con el servidor');
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Almacén central (UBI-000002)');
    expect(content).toContain('Asignado');
    expect(content).toContain('Operativo');
  });

  it('oculta la copia local vencida y pide sincronizar de nuevo', async () => {
    const { fixture } = await setup({
      listError: new ApiClientError(0, 'NETWORK_ERROR', 'Sin conexión'),
      cached: cachedScope({
        expiresAt: new Date(Date.now() - DAY_MS).toISOString(),
      }),
    });

    const content = text(fixture);
    expect(content).toContain('La copia local venció');
    expect(content).not.toContain('EXT-000001');
  });

  it('filtra la copia local por código, tipo o ubicación', async () => {
    const { fixture, page } = await setup({ cached: cachedScope() });

    page.onSearch({
      target: { value: 'EXT-000002' },
    } as unknown as Event);
    fixture.detectChanges();

    const content = text(fixture);
    expect(content).toContain('Mostrando 1 de 1 extintores.');
    expect(content).toContain('EXT-000002');
    expect(content).not.toContain('EXT-000001');

    page.onSearch({
      target: { value: 'almacén' },
    } as unknown as Event);
    fixture.detectChanges();

    expect(text(fixture)).toContain('Mostrando 2 de 2 extintores.');
  });

  it('avisa cuando el usuario no tiene dispositivos asignados', async () => {
    const { fixture } = await setup({ devices: [] });

    expect(text(fixture)).toContain('No tienes dispositivos asignados.');
  });

  it('bloquea la descarga y la sincronización con la ventana vencida', async () => {
    const expired = windowView({ withinWindow: false, remainingMs: 0 });
    const { fixture, page, api } = await setup({
      status: statusView({
        device: device({ syncWindow: expired }),
        syncWindow: expired,
        canSync: false,
      }),
    });

    const download = findButton(fixture, 'Descargar alcance');
    expect(download?.disabled).toBe(true);
    expect(text(fixture)).toContain('La ventana de 7 días venció');

    await page.downloadScope();
    fixture.detectChanges();

    expect(api.scope).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('No se puede descargar');
  });

  it('lista pendientes y conflictos con su mensaje', async () => {
    const { fixture } = await setup({
      drafts: [
        storedDraft(),
        storedDraft({
          clientUuid: 'draft-2',
          kind: 'INSPECTION',
          status: 'CONFLICT',
          conflictCode: 'ORIGIN_MISMATCH',
          conflictMessage: 'El origen ya cambió.',
        }),
      ],
    });

    const content = text(fixture);
    expect(content).toContain('Borradores sin conexión');
    expect(content).toContain('Movimiento');
    expect(content).toContain('Inspección');
    expect(content).toContain('Pendiente');
    expect(content).toContain('Conflicto');
    expect(content).toContain('1 pendientes');
    expect(content).toContain('1 con conflicto');
    expect(content).toContain(
      'El origen cambió en el servidor. Revisa la ficha y corrige el borrador.',
    );
    expect(findButton(fixture, 'Reintentar')).toBeDefined();
    expect(findButton(fixture, 'Descartar')).toBeDefined();
  });

  it('sincroniza los pendientes y muestra el resumen del servidor', async () => {
    const { fixture, page, queue } = await setup({
      drafts: [storedDraft()],
      syncOutcome: outcome({ attempted: 2, confirmed: 1, duplicate: 1 }),
    });
    queue.list.mockResolvedValue([]);

    await page.syncDrafts();
    fixture.detectChanges();

    expect(queue.sync).toHaveBeenCalledWith(USER_ID);
    expect(text(fixture)).toContain(
      'Borradores sincronizados: 1 confirmados, 1 duplicados y 0 con conflicto.',
    );
    expect(text(fixture)).toContain('No hay borradores guardados.');
  });

  it('mantiene el borrador y avisa cuando no hay conexión al sincronizar', async () => {
    const drafts = [storedDraft()];
    const { fixture, page, queue } = await setup({
      drafts,
      syncError: new ApiClientError(0, 'NETWORK_ERROR', 'Sin conexión'),
    });

    await page.syncDrafts();
    fixture.detectChanges();

    expect(queue.list).toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'Sin conexión: los borradores siguen guardados y se enviarán cuando vuelvas a conectarte.',
    );
    expect(page.drafts()).toEqual(drafts);
  });

  it('reintenta solo el borrador en conflicto', async () => {
    const conflict = storedDraft({
      status: 'CONFLICT',
      conflictCode: 'ORIGIN_MISMATCH',
    });
    const { fixture, page, queue } = await setup({
      drafts: [conflict],
      syncOutcome: outcome({ attempted: 1, confirmed: 1, rejected: 0 }),
    });
    queue.list.mockResolvedValue([]);

    await page.retryDraft(conflict);
    fixture.detectChanges();

    expect(queue.sync).toHaveBeenCalledWith(USER_ID, {
      clientUuids: ['draft-1'],
    });
    expect(text(fixture)).toContain('Borrador reenviado.');
  });

  it('descarta un borrador solo tras la confirmación', async () => {
    const draft = storedDraft();
    const { page, store, queue } = await setup({ drafts: [draft] });

    page.openDiscard(draft);
    expect(page.discardTarget()).toEqual(draft);
    page.cancelDiscard();
    expect(page.discardTarget()).toBeNull();

    page.openDiscard(draft);
    queue.list.mockResolvedValue([]);
    await page.confirmDiscard();

    expect(store.deleteDraft).toHaveBeenCalledWith('draft-1');
    expect(page.discardTarget()).toBeNull();
  });
});
