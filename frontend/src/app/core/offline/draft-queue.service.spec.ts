import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../api/api-error';
import { DraftQueueService } from './draft-queue.service';
import { OfflineStoreService } from './offline-store.service';
import { SyncApiService } from './sync-api.service';
import {
  StoredDraft,
  SubmitDraftsResponse,
  SyncDraft,
} from './sync.models';

const USER_ID = 'user-1';
const DEVICE_ID = 'device-1';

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
      payload: { type: 'TRASLADO' },
    },
    ...overrides,
  };
}

function response(
  results: SubmitDraftsResponse['results'],
): SubmitDraftsResponse {
  return {
    serverTime: '2026-12-04T16:00:00.000Z',
    device: {
      id: DEVICE_ID,
      code: 'DIS-000001',
      label: 'Tablet',
      active: true,
      lastSyncAt: '2026-12-04T16:00:00.000Z',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-04T16:00:00.000Z',
      syncWindow: {
        windowDays: 7,
        anchorAt: '2026-12-04T16:00:00.000Z',
        expiresAt: '2026-12-11T16:00:00.000Z',
        remainingMs: 7 * 24 * 60 * 60 * 1000,
        withinWindow: true,
      },
    },
    syncWindow: {
      windowDays: 7,
      anchorAt: '2026-12-04T16:00:00.000Z',
      expiresAt: '2026-12-11T16:00:00.000Z',
      remainingMs: 7 * 24 * 60 * 60 * 1000,
      withinWindow: true,
    },
    results,
    summary: { confirmed: 0, rejected: 0, duplicate: 0 },
  };
}

class StoreStub {
  listDrafts = vi.fn<(userId: string) => Promise<StoredDraft[]>>();
  markSyncing = vi.fn<(clientUuid: string, userId: string) => Promise<void>>();
  markPending = vi.fn<(clientUuid: string, userId: string) => Promise<void>>();
  markConflict =
    vi.fn<
      (
        clientUuid: string,
        userId: string,
        code: string,
        message: string,
      ) => Promise<void>
    >();
  deleteDraft = vi.fn<(clientUuid: string) => Promise<void>>();
  countPending = vi.fn<(userId: string) => Promise<number>>();
}

class ApiStub {
  submitDrafts =
    vi.fn<
      (
        deviceId: string,
        drafts: SyncDraft[],
      ) => Observable<SubmitDraftsResponse>
    >();
}

async function setup(): Promise<{
  service: DraftQueueService;
  store: StoreStub;
  api: ApiStub;
}> {
  const store = new StoreStub();
  store.listDrafts.mockResolvedValue([]);
  store.markSyncing.mockResolvedValue(undefined);
  store.markPending.mockResolvedValue(undefined);
  store.markConflict.mockResolvedValue(undefined);
  store.deleteDraft.mockResolvedValue(undefined);
  store.countPending.mockResolvedValue(0);

  const api = new ApiStub();

  TestBed.configureTestingModule({
    providers: [
      DraftQueueService,
      { provide: OfflineStoreService, useValue: store },
      { provide: SyncApiService, useValue: api },
    ],
  });

  return {
    service: TestBed.inject(DraftQueueService),
    store,
    api,
  };
}

describe('DraftQueueService', () => {
  it('no llama al servidor cuando no hay pendientes', async () => {
    const { service, api } = await setup();

    const result = await service.sync(USER_ID);

    expect(result.attempted).toBe(0);
    expect(api.submitDrafts).not.toHaveBeenCalled();
  });

  it('confirma, deduplica y deja conflicto según cada resultado', async () => {
    const { service, store, api } = await setup();
    const confirmed = storedDraft({ clientUuid: 'draft-ok' });
    const duplicate = storedDraft({ clientUuid: 'draft-dup' });
    const rejected = storedDraft({ clientUuid: 'draft-bad' });
    store.listDrafts.mockResolvedValue([confirmed, duplicate, rejected]);
    api.submitDrafts.mockReturnValue(
      of(
        response([
          { clientUuid: 'draft-ok', status: 'CONFIRMED', resourceId: 'm-1' },
          { clientUuid: 'draft-dup', status: 'DUPLICATE' },
          {
            clientUuid: 'draft-bad',
            status: 'REJECTED',
            code: 'ORIGIN_MISMATCH',
            message: 'El origen cambió.',
          },
        ]),
      ),
    );

    const result = await service.sync(USER_ID);

    expect(api.submitDrafts).toHaveBeenCalledWith(DEVICE_ID, [
      confirmed.draft,
      duplicate.draft,
      rejected.draft,
    ]);
    expect(store.markSyncing).toHaveBeenCalledTimes(3);
    expect(store.deleteDraft).toHaveBeenCalledWith('draft-ok');
    expect(store.deleteDraft).toHaveBeenCalledWith('draft-dup');
    expect(store.markConflict).toHaveBeenCalledWith(
      'draft-bad',
      USER_ID,
      'ORIGIN_MISMATCH',
      'El origen cambió.',
    );
    expect(result).toEqual({
      attempted: 3,
      confirmed: 1,
      duplicate: 1,
      rejected: 1,
      unprocessed: 0,
      offline: false,
    });
  });

  it('vuelve a pendiente y no descarta nada si falla la red', async () => {
    const { service, store, api } = await setup();
    const draft = storedDraft();
    store.listDrafts.mockResolvedValue([draft]);
    api.submitDrafts.mockReturnValue(
      throwError(() => new ApiClientError(0, 'NETWORK_ERROR', 'Sin red')),
    );

    const result = await service.sync(USER_ID);

    expect(store.markPending).toHaveBeenCalledWith('draft-1', USER_ID);
    expect(store.deleteDraft).not.toHaveBeenCalled();
    expect(result.offline).toBe(true);
    expect(result.unprocessed).toBe(1);
  });

  it('vuelve a pendiente y propaga un error que no es de red', async () => {
    const { service, store, api } = await setup();
    store.listDrafts.mockResolvedValue([storedDraft()]);
    api.submitDrafts.mockReturnValue(
      throwError(() => new ApiClientError(403, 'FORBIDDEN', 'Sin permiso')),
    );

    await expect(service.sync(USER_ID)).rejects.toBeInstanceOf(
      ApiClientError,
    );
    expect(store.markPending).toHaveBeenCalledWith('draft-1', USER_ID);
    expect(store.deleteDraft).not.toHaveBeenCalled();
  });

  it('deja pendientes los borradores sin resultado del servidor', async () => {
    const { service, store, api } = await setup();
    store.listDrafts.mockResolvedValue([
      storedDraft({ clientUuid: 'draft-1' }),
      storedDraft({ clientUuid: 'draft-2' }),
    ]);
    api.submitDrafts.mockReturnValue(
      of(
        response([
          { clientUuid: 'draft-1', status: 'CONFIRMED' },
        ]),
      ),
    );

    const result = await service.sync(USER_ID);

    expect(store.markPending).toHaveBeenCalledWith('draft-2', USER_ID);
    expect(result.confirmed).toBe(1);
    expect(result.unprocessed).toBe(1);
  });

  it('reintenta solo los borradores indicados, incluidos los conflictos', async () => {
    const { service, store, api } = await setup();
    const conflict = storedDraft({
      clientUuid: 'draft-conflict',
      status: 'CONFLICT',
      conflictCode: 'ORIGIN_MISMATCH',
    });
    const other = storedDraft({ clientUuid: 'draft-other' });
    store.listDrafts.mockResolvedValue([conflict, other]);
    api.submitDrafts.mockReturnValue(
      of(
        response([
          { clientUuid: 'draft-conflict', status: 'CONFIRMED' },
        ]),
      ),
    );

    const result = await service.sync(USER_ID, {
      clientUuids: ['draft-conflict'],
    });

    expect(api.submitDrafts).toHaveBeenCalledWith(DEVICE_ID, [
      conflict.draft,
    ]);
    expect(result.confirmed).toBe(1);
    expect(store.deleteDraft).toHaveBeenCalledWith('draft-conflict');
  });
});
