import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ListMeta } from '../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { NotificationsApi } from './notifications.api';
import {
  EMAIL_DIGEST_STATUS_LABEL_KEYS,
  EMAIL_OUTBOX_STATUS_LABEL_KEYS,
  EmailDigestSettings,
  EmailOutboxFilters,
  EmailOutboxRow,
  NOTIFICATIONS_PAGE_SIZE,
  defaultEmailOutboxFilters,
  emailDigestStatusTone,
  emailOutboxStatusTone,
  formatCalendarDateDisplay,
  formatSendTime,
  hasEmailOutboxFilters,
  isEmailDigestStatus,
  isEmailOutboxStatus,
  parseSendTime,
} from './notifications.models';

const SEND_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

/**
 * Administración del resumen diario de alertas por correo. La pantalla no
 * inventa destinatarios ni periodos: muestra la configuración guardada, el
 * resultado de la última ejecución y la cola persistente (D-20 / D-33).
 */
@Component({
  selector: 'app-notifications-page',
  imports: [
    ReactiveFormsModule,
    TPipe,
    AppDatePipe,
    AdminNavComponent,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    StatusChipComponent,
  ],
  templateUrl: './notifications-page.html',
  styleUrls: ['../admin-page.scss', './notifications-page.scss'],
})
export class NotificationsPage {
  private readonly api = inject(NotificationsApi);
  private readonly i18n = inject(I18nService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly settingsForm = this.formBuilder.nonNullable.group({
    enabled: false,
    sendTime: ['07:00', [Validators.required, Validators.pattern(SEND_TIME_PATTERN)]],
    includeExpired: true,
    includeDueSoon: true,
  });

  readonly outboxForm = this.formBuilder.nonNullable.group({
    status: [''],
    digestDate: [''],
  });

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly settings = signal<EmailDigestSettings | null>(null);
  readonly dirty = signal(false);
  readonly saving = signal(false);
  readonly testing = signal(false);
  readonly running = signal(false);
  readonly actionMessage = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);

  readonly outboxFilters = signal<EmailOutboxFilters>(
    defaultEmailOutboxFilters(),
  );
  readonly outboxLoading = signal(true);
  readonly outboxError = signal<string | null>(null);
  readonly outboxRows = signal<EmailOutboxRow[]>([]);
  readonly outboxMeta = signal<ListMeta>({
    page: 1,
    pageSize: NOTIFICATIONS_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });

  readonly outboxStatusOptions = [
    { value: '', labelKey: 'admin.notifications.filters.allStatuses' },
    { value: 'PENDING', labelKey: 'admin.notifications.outboxStatus.PENDING' },
    { value: 'SENT', labelKey: 'admin.notifications.outboxStatus.SENT' },
    { value: 'FAILED', labelKey: 'admin.notifications.outboxStatus.FAILED' },
  ] as const satisfies readonly { value: string; labelKey: TranslationKey }[];

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'digestDate',
      header: this.i18n.translate('admin.notifications.columns.digestDate'),
    },
    {
      key: 'recipient',
      header: this.i18n.translate('admin.notifications.columns.recipient'),
    },
    {
      key: 'items',
      header: this.i18n.translate('admin.notifications.columns.items'),
      align: 'end',
    },
    {
      key: 'status',
      header: this.i18n.translate('admin.notifications.columns.status'),
    },
    {
      key: 'attempts',
      header: this.i18n.translate('admin.notifications.columns.attempts'),
      align: 'end',
    },
    {
      key: 'sentAt',
      header: this.i18n.translate('admin.notifications.columns.sentAt'),
    },
    {
      key: 'error',
      header: this.i18n.translate('admin.notifications.columns.error'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('admin.notifications.outboxCaption'),
  );

  readonly outboxSummary = computed(() =>
    this.i18n.translate('admin.notifications.outboxResults', {
      count: this.outboxRows().length,
      total: this.outboxMeta().total,
    }),
  );

  readonly outboxEmptyMessage = computed(() =>
    hasEmailOutboxFilters(this.outboxFilters())
      ? this.i18n.translate('admin.notifications.outboxEmptyFiltered')
      : this.i18n.translate('admin.notifications.outboxEmpty'),
  );

  private outboxSequence = 0;

  constructor() {
    this.settingsForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.dirty.set(true);
        this.actionMessage.set(null);
      });

    this.loadSettings();
    this.loadOutbox(this.outboxFilters());
  }

  retry(): void {
    this.loadSettings();
    this.loadOutbox(this.outboxFilters());
  }

  onSendTimeInvalid(): boolean {
    const control = this.settingsForm.controls.sendTime;
    return control.invalid && (control.touched || control.dirty);
  }

  canRun(): boolean {
    return this.settings()?.enabled === true && !this.running();
  }

  hasOutboxFilters(): boolean {
    return hasEmailOutboxFilters(this.outboxFilters());
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    const value = this.settingsForm.getRawValue();
    const sendTime = parseSendTime(value.sendTime);
    if (sendTime === null) {
      this.settingsForm.controls.sendTime.markAsTouched();
      return;
    }

    this.actionError.set(null);
    this.actionMessage.set(null);
    this.saving.set(true);

    this.api
      .updateSettings({
        enabled: value.enabled,
        sendHour: sendTime.hour,
        sendMinute: sendTime.minute,
        includeExpired: value.includeExpired,
        includeDueSoon: value.includeDueSoon,
      })
      .subscribe({
        next: (response) => {
          this.saving.set(false);
          this.settings.set(response.data);
          this.applySettingsToForm(response.data);
          this.actionMessage.set(
            this.i18n.translate('admin.notifications.saved'),
          );
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.actionError.set(this.errorText(error));
        },
      });
  }

  sendTest(): void {
    if (this.testing()) {
      return;
    }
    this.actionError.set(null);
    this.actionMessage.set(null);
    this.testing.set(true);

    this.api.sendTest().subscribe({
      next: (response) => {
        this.testing.set(false);
        this.actionMessage.set(
          this.i18n.translate('admin.notifications.testSent', {
            email: response.data.recipient,
            count: response.data.itemCount,
          }),
        );
      },
      error: (error: unknown) => {
        this.testing.set(false);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  run(): void {
    if (!this.canRun()) {
      return;
    }
    this.actionError.set(null);
    this.actionMessage.set(null);
    this.running.set(true);

    this.api.run().subscribe({
      next: (response) => {
        this.running.set(false);
        const result = response.data;
        this.actionMessage.set(
          this.i18n.translate('admin.notifications.runResult', {
            status: this.i18n.translate(
              EMAIL_DIGEST_STATUS_LABEL_KEYS[result.status],
            ),
            items: result.totalItems,
            recipients: result.recipients,
            sent: result.sent,
            failed: result.failed,
            pending: result.pending,
          }),
        );
        this.refreshSettings();
        this.loadOutbox(this.outboxFilters());
      },
      error: (error: unknown) => {
        this.running.set(false);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  applyOutboxFilters(): void {
    const value = this.outboxForm.getRawValue();
    const status = isEmailOutboxStatus(value.status) ? value.status : '';
    this.loadOutbox({
      status,
      digestDate: value.digestDate,
      page: 1,
    });
  }

  clearOutboxFilters(): void {
    this.outboxForm.reset({ status: '', digestDate: '' });
    this.loadOutbox(defaultEmailOutboxFilters());
  }

  changePage(page: number): void {
    this.loadOutbox({ ...this.outboxFilters(), page });
  }

  retryOutbox(): void {
    this.loadOutbox(this.outboxFilters());
  }

  calendarDate(value: string | null): string {
    return formatCalendarDateDisplay(value);
  }

  digestStatusLabel(status: string): string {
    return this.i18n.translate(
      isEmailDigestStatus(status)
        ? EMAIL_DIGEST_STATUS_LABEL_KEYS[status]
        : 'admin.notifications.digestStatus.FAILED',
    );
  }

  outboxStatusLabel(status: string): string {
    return this.i18n.translate(
      isEmailOutboxStatus(status)
        ? EMAIL_OUTBOX_STATUS_LABEL_KEYS[status]
        : 'admin.notifications.outboxStatus.FAILED',
    );
  }

  digestStatusTone(status: string) {
    return isEmailDigestStatus(status)
      ? emailDigestStatusTone(status)
      : 'neutral';
  }

  outboxStatusTone(status: string) {
    return isEmailOutboxStatus(status)
      ? emailOutboxStatusTone(status)
      : 'neutral';
  }

  private loadSettings(): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.api.getSettings().subscribe({
      next: (response) => {
        this.settings.set(response.data);
        this.applySettingsToForm(response.data);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.settings.set(null);
        this.loadError.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  /** Refresca solo la última ejecución; no descarta cambios sin guardar. */
  private refreshSettings(): void {
    this.api.getSettings().subscribe({
      next: (response) => this.settings.set(response.data),
      error: () => {
        // El resumen ya se ejecutó; la auditoría conserva el resultado.
      },
    });
  }

  private applySettingsToForm(settings: EmailDigestSettings): void {
    this.settingsForm.setValue(
      {
        enabled: settings.enabled,
        sendTime: formatSendTime(settings.sendHour, settings.sendMinute),
        includeExpired: settings.includeExpired,
        includeDueSoon: settings.includeDueSoon,
      },
      { emitEvent: false },
    );
    this.settingsForm.markAsPristine();
    this.dirty.set(false);
  }

  private loadOutbox(filters: EmailOutboxFilters): void {
    const sequence = ++this.outboxSequence;
    this.outboxFilters.set(filters);
    this.outboxLoading.set(true);
    this.outboxError.set(null);

    this.api.listOutbox(filters).subscribe({
      next: (response) => {
        if (sequence !== this.outboxSequence) {
          return;
        }
        this.outboxRows.set(response.data);
        this.outboxMeta.set(response.meta);
        this.outboxLoading.set(false);
      },
      error: (error: unknown) => {
        if (sequence !== this.outboxSequence) {
          return;
        }
        this.outboxRows.set([]);
        this.outboxError.set(this.errorText(error));
        this.outboxLoading.set(false);
      },
    });
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
