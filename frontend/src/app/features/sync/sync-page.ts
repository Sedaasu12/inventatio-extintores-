import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { AppDatePipe } from '../../core/i18n/date.pipe';
import { TranslationKey } from '../../core/i18n/es-PE';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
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
  SyncDraftKind,
  SyncScopeView,
  SyncStatusView,
  SyncWindowView,
  isWindowOpen,
} from '../../core/offline/sync.models';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog';
import {
  CONDITION_LABEL_KEYS,
  LOGISTICS_LABEL_KEYS,
  isLogisticsStatus,
  isTechnicalCondition,
} from '../extinguishers/extinguisher.models';

/** Máximo de fichas que se pintan a la vez en la consulta local. */
const MAX_VISIBLE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sincronización y consulta sin conexión (fase 11C).
 *
 * Descarga el alcance del dispositivo asignado, lo guarda cifrado y permite
 * consultarlo cuando la red falla. La copia local deja de mostrarse al vencer
 * la ventana de 7 días; las operaciones seguirán confirmándose en el servidor
 * (fase 11D).
 */
@Component({
  selector: 'app-sync-page',
  imports: [TPipe, AppDatePipe, ConfirmDialogComponent],
  templateUrl: './sync-page.html',
  styleUrl: './sync-page.scss',
})
export class SyncPage {
  private readonly api = inject(SyncApiService);
  private readonly store = inject(OfflineStoreService);
  private readonly queue = inject(DraftQueueService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  readonly devices = signal<SyncDeviceView[]>([]);
  readonly selectedDeviceId = signal('');
  readonly status = signal<SyncStatusView | null>(null);
  readonly cached = signal<CachedScope | null>(null);
  readonly drafts = signal<StoredDraft[]>([]);
  readonly loadingDevices = signal(true);
  readonly loadingStatus = signal(false);
  readonly loadingDrafts = signal(false);
  readonly downloading = signal(false);
  readonly syncingDrafts = signal(false);
  readonly discarding = signal(false);
  readonly discardTarget = signal<StoredDraft | null>(null);
  readonly offlineMode = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly draftError = signal<string | null>(null);
  readonly noticeMessage = signal<string | null>(null);
  readonly query = signal('');

  readonly selectedDevice = computed(
    () =>
      this.devices().find((device) => device.id === this.selectedDeviceId()) ??
      null,
  );

  readonly statusWindow = computed<SyncWindowView | null>(
    () => this.status()?.syncWindow ?? this.selectedDevice()?.syncWindow ?? null,
  );

  readonly windowOpen = computed(() => {
    const device = this.status()?.device ?? this.selectedDevice();
    if (device === null || device === undefined) {
      return false;
    }
    return device.active && isWindowOpen(this.statusWindow());
  });

  readonly canDownload = computed(
    () => !this.downloading() && !this.loadingStatus() && this.windowOpen(),
  );

  readonly pendingDrafts = computed(() =>
    this.drafts().filter(
      (draft) => draft.status === 'PENDING' || draft.status === 'SYNCING',
    ),
  );

  readonly conflictDrafts = computed(() =>
    this.drafts().filter((draft) => draft.status === 'CONFLICT'),
  );

  readonly canSyncDrafts = computed(
    () =>
      !this.syncingDrafts() &&
      !this.offlineMode() &&
      this.pendingDrafts().length > 0,
  );

  readonly draftSummary = computed(() => {
    const parts: string[] = [];
    if (this.pendingDrafts().length > 0) {
      parts.push(
        this.i18n.translate('offline.drafts.pendingCount', {
          count: this.pendingDrafts().length,
        }),
      );
    }
    if (this.conflictDrafts().length > 0) {
      parts.push(
        this.i18n.translate('offline.drafts.conflictCount', {
          count: this.conflictDrafts().length,
        }),
      );
    }
    return parts.join(' · ');
  });

  readonly remainingDays = computed(() => {
    const window = this.statusWindow();
    if (window === null) {
      return 0;
    }
    const remaining = new Date(window.expiresAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(remaining / DAY_MS));
  });

  readonly cacheValid = computed(() => {
    const cached = this.cached();
    if (cached === null) {
      return false;
    }
    return Date.now() <= new Date(cached.expiresAt).getTime();
  });

  readonly cacheCounts = computed(() => {
    const cached = this.cached();
    return {
      extinguishers: cached?.scope.extinguishers.length ?? 0,
      locations: cached?.scope.locations.length ?? 0,
    };
  });

  readonly visibleExtinguishers = computed(() =>
    this.filteredExtinguishers().slice(0, MAX_VISIBLE),
  );

  readonly filteredExtinguishers = computed<ScopeExtinguisherView[]>(() => {
    if (!this.cacheValid()) {
      return [];
    }
    const source = this.cached()?.scope.extinguishers ?? [];
    const term = this.query().trim().toLowerCase();
    if (term === '') {
      return source;
    }
    return source.filter((item) => this.matches(item, term));
  });

  readonly searchResults = computed(() =>
    this.i18n.translate('offline.search.results', {
      shown: this.visibleExtinguishers().length,
      total: this.filteredExtinguishers().length,
    }),
  );

  constructor() {
    void this.loadCachedScope();
    void this.loadDrafts();
    void this.loadDevices();
  }

  async loadDevices(): Promise<void> {
    this.loadingDevices.set(true);
    this.errorMessage.set(null);
    try {
      const response = await firstValueFrom(this.api.listMine());
      this.devices.set(response.data);
      this.offlineMode.set(false);

      if (response.data.length === 0) {
        this.selectedDeviceId.set('');
        this.status.set(null);
        return;
      }

      const current = this.selectedDeviceId();
      const chosen =
        response.data.find((device) => device.id === current) ??
        response.data[0];
      await this.selectDevice(chosen.id);
    } catch (error) {
      this.offlineMode.set(this.isOffline(error));
      this.errorMessage.set(this.errorText(error));
      await this.loadCachedScope();
    } finally {
      this.loadingDevices.set(false);
    }
  }

  async selectDevice(deviceId: string): Promise<void> {
    this.selectedDeviceId.set(deviceId);
    this.status.set(null);
    this.noticeMessage.set(null);
    await this.loadStatus();
  }

  async loadStatus(): Promise<void> {
    const deviceId = this.selectedDeviceId();
    if (deviceId === '') {
      return;
    }
    this.loadingStatus.set(true);
    try {
      const status = await firstValueFrom(this.api.status(deviceId));
      this.status.set(status);
      this.errorMessage.set(null);
      this.offlineMode.set(false);
    } catch (error) {
      this.offlineMode.set(this.isOffline(error));
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.loadingStatus.set(false);
    }
  }

  async refresh(): Promise<void> {
    await Promise.all([
      this.loadCachedScope(),
      this.loadDrafts(),
      this.loadDevices(),
    ]);
  }

  async downloadScope(): Promise<void> {
    if (this.downloading()) {
      return;
    }
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      this.errorMessage.set(this.i18n.translate('offline.error.user'));
      return;
    }
    const deviceId = this.selectedDeviceId();
    if (deviceId === '' || !this.windowOpen()) {
      this.errorMessage.set(this.i18n.translate('offline.error.windowClosed'));
      return;
    }

    this.downloading.set(true);
    this.errorMessage.set(null);
    this.noticeMessage.set(null);

    try {
      const scope = await firstValueFrom(this.api.scope(deviceId));
      try {
        await this.store.saveScope(userId, deviceId, scope);
      } catch {
        this.errorMessage.set(this.i18n.translate('offline.error.storage'));
        return;
      }

      this.applyScope(scope);
      await this.loadCachedScope();
      this.offlineMode.set(false);
      this.noticeMessage.set(
        this.i18n.translate('offline.notice.downloaded', {
          count: scope.extinguishers.length,
        }),
      );
    } catch (error) {
      this.offlineMode.set(this.isOffline(error));
      this.errorMessage.set(this.errorText(error));
      await this.loadCachedScope();
    } finally {
      this.downloading.set(false);
    }
  }

  async loadCachedScope(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      this.cached.set(null);
      return;
    }
    try {
      this.cached.set(await this.store.loadScope(userId));
    } catch {
      this.cached.set(null);
    }
  }

  async loadDrafts(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      this.drafts.set([]);
      return;
    }
    this.loadingDrafts.set(true);
    try {
      this.drafts.set(await this.queue.list(userId));
      this.draftError.set(null);
    } catch {
      this.draftError.set(
        this.i18n.translate('offline.drafts.error.sync'),
      );
    } finally {
      this.loadingDrafts.set(false);
    }
  }

  async syncDrafts(): Promise<void> {
    await this.runDraftSync();
  }

  async retryDraft(draft: StoredDraft): Promise<void> {
    await this.runDraftSync([draft.clientUuid]);
  }

  openDiscard(draft: StoredDraft): void {
    this.discardTarget.set(draft);
  }

  cancelDiscard(): void {
    this.discardTarget.set(null);
  }

  async confirmDiscard(): Promise<void> {
    const draft = this.discardTarget();
    if (draft === null || this.discarding()) {
      return;
    }
    this.discarding.set(true);
    try {
      await this.store.deleteDraft(draft.clientUuid);
      this.discardTarget.set(null);
      await this.loadDrafts();
      this.noticeMessage.set(
        this.i18n.translate('offline.drafts.notice.discarded'),
      );
    } catch {
      this.draftError.set(
        this.i18n.translate('offline.drafts.error.sync'),
      );
    } finally {
      this.discarding.set(false);
    }
  }

  kindLabel(kind: SyncDraftKind): string {
    return this.i18n.translate(
      `offline.draft.kind.${kind}` as TranslationKey,
    );
  }

  statusLabel(status: StoredDraft['status']): string {
    return this.i18n.translate(
      `offline.draft.status.${status}` as TranslationKey,
    );
  }

  conflictLabel(draft: StoredDraft): string {
    const code = draft.conflictCode ?? 'RULE_VIOLATION';
    const key = `offline.draft.conflict.${code}`;
    if (this.i18n.has(key)) {
      return this.i18n.translate(key as TranslationKey);
    }
    if (draft.conflictMessage !== undefined && draft.conflictMessage !== '') {
      return draft.conflictMessage;
    }
    return this.i18n.translate('offline.draft.conflict.fallback');
  }

  private async runDraftSync(
    clientUuids?: readonly string[],
  ): Promise<void> {
    const userId = this.auth.user()?.id;
    if (userId === undefined) {
      this.draftError.set(
        this.i18n.translate('offline.drafts.error.user'),
      );
      return;
    }
    if (this.syncingDrafts()) {
      return;
    }

    this.syncingDrafts.set(true);
    this.draftError.set(null);
    this.noticeMessage.set(null);

    try {
      const outcome =
        clientUuids === undefined
          ? await this.queue.sync(userId)
          : await this.queue.sync(userId, { clientUuids });
      await this.afterDraftSync(outcome, clientUuids !== undefined);
    } catch (error) {
      const offline = this.isOffline(error);
      this.offlineMode.set(offline);
      this.draftError.set(
        offline
          ? this.i18n.translate('offline.drafts.offline')
          : this.errorText(error),
      );
      await this.loadDrafts();
    } finally {
      this.syncingDrafts.set(false);
    }
  }

  private async afterDraftSync(
    outcome: DraftSyncOutcome,
    retry: boolean,
  ): Promise<void> {
    await this.loadDrafts();
    await this.loadStatus();
    await this.loadCachedScope();

    if (outcome.offline) {
      this.offlineMode.set(true);
      this.draftError.set(
        this.i18n.translate('offline.drafts.offline'),
      );
      return;
    }

    if (retry && outcome.rejected === 0) {
      this.noticeMessage.set(
        this.i18n.translate('offline.drafts.notice.retried'),
      );
      return;
    }

    if (outcome.attempted > 0) {
      this.noticeMessage.set(
        this.i18n.translate('offline.drafts.notice.synced', {
          confirmed: outcome.confirmed,
          duplicate: outcome.duplicate,
          rejected: outcome.rejected,
        }),
      );
    }
  }

  onDeviceChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value !== '') {
      void this.selectDevice(value);
    }
  }

  onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  locationLabel(item: ScopeExtinguisherView): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return item.currentExternalParty.name;
    }
    return this.i18n.translate('offline.read.noLocation');
  }

  logisticsLabel(value: string): string {
    return isLogisticsStatus(value)
      ? this.i18n.translate(LOGISTICS_LABEL_KEYS[value])
      : value;
  }

  conditionLabel(value: string): string {
    return isTechnicalCondition(value)
      ? this.i18n.translate(CONDITION_LABEL_KEYS[value])
      : value;
  }

  private applyScope(scope: SyncScopeView): void {
    this.devices.update((devices) =>
      devices.map((device) =>
        device.id === scope.device.id ? scope.device : device,
      ),
    );
    this.status.set({
      serverTime: scope.serverTime,
      device: scope.device,
      syncWindow: scope.syncWindow,
      canSync: scope.device.active && isWindowOpen(scope.syncWindow),
    });
  }

  private matches(item: ScopeExtinguisherView, term: string): boolean {
    const location =
      item.currentLocation === null
        ? ''
        : `${item.currentLocation.name} ${item.currentLocation.code}`;
    const party = item.currentExternalParty?.name ?? '';
    return [
      item.assetCode,
      item.serialNumber ?? '',
      item.type.name,
      item.type.code,
      item.brand ?? '',
      item.model ?? '',
      location,
      party,
    ].some((value) => value.toLowerCase().includes(term));
  }

  private isOffline(error: unknown): boolean {
    return (
      error instanceof ApiClientError &&
      (error.status === 0 || error.code === 'NETWORK_ERROR')
    );
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
