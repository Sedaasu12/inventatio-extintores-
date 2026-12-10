import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  ActivatedRoute,
  ParamMap,
  Router,
  RouterLink,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ALERT_EVENT_LABEL_KEYS,
  AlertEventType,
  ListMeta,
  LocationNode,
} from '../../extinguishers/extinguisher.models';
import { ALERTS_PAGE_SIZE, AlertsApi } from '../alerts.api';
import {
  ALERT_EVENT_TYPES,
  ALERT_SORTS,
  ALERT_SORT_LABEL_KEYS,
  ALERT_STATUSES,
  ALERT_STATUS_LABEL_KEYS,
  AlertFilters,
  AlertRow,
  AlertStatus,
  AlertStatusCounts,
  AlertSummaryResponse,
  alertPlacement,
  alertStatusTone,
  defaultAlertFilters,
  isAlertEventType,
  isAlertSort,
  isAlertStatus,
} from '../alerts.models';

const EVENT_TYPE_OPTIONS = ALERT_EVENT_TYPES.map((value) => ({
  value,
  labelKey: ALERT_EVENT_LABEL_KEYS[value],
}));

const STATUS_OPTIONS = ALERT_STATUSES.map((value) => ({
  value,
  labelKey: ALERT_STATUS_LABEL_KEYS[value],
}));

const SORT_OPTIONS = ALERT_SORTS.map((value) => ({
  value,
  labelKey: ALERT_SORT_LABEL_KEYS[value],
}));

const EMPTY_TOTALS: AlertStatusCounts = {
  VENCIDO: 0,
  POR_VENCER: 0,
  VIGENTE: 0,
  SIN_FECHA_CONFIGURADA: 0,
};

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): AlertFilters {
  const eventValue = params.get('eventType') ?? '';
  const statusValue = params.get('status') ?? '';
  const sortValue = params.get('sort') ?? 'dueDate';

  return {
    eventType: isAlertEventType(eventValue) ? eventValue : '',
    status: isAlertStatus(statusValue) ? statusValue : '',
    locationId: params.get('locationId') ?? '',
    assetCode: params.get('assetCode') ?? '',
    includeRetired: params.get('includeRetired') === 'true',
    sort: isAlertSort(sortValue) ? sortValue : 'dueDate',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: AlertFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.eventType !== '') {
    params['eventType'] = filters.eventType;
  }
  if (filters.status !== '') {
    params['status'] = filters.status;
  }
  if (filters.locationId !== '') {
    params['locationId'] = filters.locationId;
  }
  if (filters.assetCode !== '') {
    params['assetCode'] = filters.assetCode;
  }
  if (filters.includeRetired) {
    params['includeRetired'] = 'true';
  }
  if (filters.sort !== 'dueDate') {
    params['sort'] = filters.sort;
  }
  if (filters.page > 1) {
    params['page'] = String(filters.page);
  }
  return params;
}

function queryKey(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

interface StatusCard {
  status: AlertStatus;
  labelKey: TranslationKey;
  tone: StatusTone;
  count: number;
}

/**
 * Alertas calculadas por el servidor. Los filtros y la página viven en la URL;
 * el cliente no reclasifica ni recalcula fechas (D-11).
 */
@Component({
  selector: 'app-alerts-list-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    StatusChipComponent,
  ],
  templateUrl: './alerts-list-page.html',
  styleUrl: './alerts-list-page.scss',
})
export class AlertsListPage {
  private readonly api = inject(AlertsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canReadLocations = computed(() =>
    this.permissions.has('locations.read'),
  );
  readonly canReadExtinguishers = computed(() =>
    this.permissions.has('extinguishers.read'),
  );
  readonly canManageSettings = computed(() =>
    this.permissions.has('alerts.settings'),
  );

  readonly form = this.formBuilder.nonNullable.group({
    eventType: [''],
    status: [''],
    locationId: [''],
    assetCode: ['', [Validators.maxLength(20)]],
    includeRetired: [false],
    sort: ['dueDate'],
  });

  readonly filters = signal<AlertFilters>(defaultAlertFilters());
  readonly loading = signal(true);
  readonly items = signal<AlertRow[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: ALERTS_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly totals = signal<AlertStatusCounts>(EMPTY_TOTALS);
  readonly errorMessage = signal<string | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly filterOptionsError = signal<string | null>(null);

  readonly eventTypeOptions = EVENT_TYPE_OPTIONS;
  readonly statusOptions = STATUS_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly locationOptions = computed<LocationNode[]>(() =>
    this.locations().flatMap((sede) => [sede, ...sede.children]),
  );

  readonly statusCards = computed<StatusCard[]>(() => {
    const totals = this.totals();
    return ALERT_STATUSES.map((status) => ({
      status,
      labelKey: ALERT_STATUS_LABEL_KEYS[status],
      tone: alertStatusTone(status),
      count: totals[status],
    }));
  });

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.eventType !== '' ||
      filters.status !== '' ||
      filters.locationId !== '' ||
      filters.assetCode !== '' ||
      filters.includeRetired ||
      filters.sort !== 'dueDate' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'assetCode',
      header: this.i18n.translate('alerts.columns.assetCode'),
    },
    {
      key: 'placement',
      header: this.i18n.translate('alerts.columns.placement'),
    },
    {
      key: 'eventType',
      header: this.i18n.translate('alerts.columns.eventType'),
    },
    {
      key: 'dueDate',
      header: this.i18n.translate('alerts.columns.dueDate'),
    },
    {
      key: 'daysRemaining',
      header: this.i18n.translate('alerts.columns.daysRemaining'),
    },
    {
      key: 'status',
      header: this.i18n.translate('alerts.columns.status'),
    },
    {
      key: 'threshold',
      header: this.i18n.translate('alerts.columns.threshold'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('alerts.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('alerts.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('alerts.empty.filtered')
      : this.i18n.translate('alerts.empty.none'),
  );

  private requestSequence = 0;

  constructor() {
    this.loadFilterOptions();

    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const filters = parseFilters(params);
        this.filters.set(filters);
        this.patchForm(filters);
        this.load(filters);
      });
  }

  applyFilters(): void {
    const value = this.form.getRawValue();
    const eventType: AlertEventType | '' = isAlertEventType(value.eventType)
      ? value.eventType
      : '';
    const status: AlertStatus | '' = isAlertStatus(value.status)
      ? value.status
      : '';
    const sort = isAlertSort(value.sort) ? value.sort : 'dueDate';

    this.navigateTo({
      ...this.filters(),
      eventType,
      status,
      locationId: value.locationId,
      assetCode: value.assetCode.trim(),
      includeRetired: value.includeRetired,
      sort,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      eventType: '',
      status: '',
      locationId: '',
      assetCode: '',
      includeRetired: false,
      sort: 'dueDate',
    });
    this.navigateTo(defaultAlertFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  statusKey(status: AlertStatus): TranslationKey {
    return ALERT_STATUS_LABEL_KEYS[status];
  }

  statusTone(status: AlertStatus): StatusTone {
    return alertStatusTone(status);
  }

  eventTypeKey(eventType: AlertEventType): TranslationKey {
    return ALERT_EVENT_LABEL_KEYS[eventType];
  }

  placement(row: AlertRow): string {
    return alertPlacement(row);
  }

  rowLabel(row: AlertRow): string {
    return this.i18n.translate('alerts.openAsset', { assetCode: row.assetCode });
  }

  private navigateTo(filters: AlertFilters): void {
    const nextParams = toQueryParams(filters);
    if (queryKey(nextParams) === queryKey(toQueryParams(this.filters()))) {
      this.load(filters);
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: nextParams,
    });
  }

  private load(filters: AlertFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.totals.set(EMPTY_TOTALS);

    this.api.list(filters).subscribe({
      next: (response) => {
        if (sequence !== this.requestSequence) {
          return;
        }
        this.items.set(response.data);
        this.meta.set(response.meta);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (sequence !== this.requestSequence) {
          return;
        }
        this.items.set([]);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
        this.loading.set(false);
      },
    });

    this.api.summary(filters).subscribe({
      next: (response: AlertSummaryResponse) => {
        if (sequence !== this.requestSequence) {
          return;
        }
        this.totals.set(response.totals);
      },
      error: () => {
        // El listado sigue siendo útil aunque el resumen falle.
      },
    });
  }

  private patchForm(filters: AlertFilters): void {
    this.form.setValue(
      {
        eventType: filters.eventType,
        status: filters.status,
        locationId: filters.locationId,
        assetCode: filters.assetCode,
        includeRetired: filters.includeRetired,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }

  private loadFilterOptions(): void {
    if (!this.canReadLocations()) {
      return;
    }
    this.filterOptionsError.set(null);
    this.extinguishersApi.locations().subscribe({
      next: (response) => this.locations.set(response.data),
      error: (error: unknown) => {
        this.filterOptionsError.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }
}
