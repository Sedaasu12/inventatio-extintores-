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
  LocationNode,
  ListMeta,
  MAINTENANCE_STATUS_LABEL_KEYS,
  MaintenanceOrderStatus,
} from '../../extinguishers/extinguisher.models';
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import { ExternalPartyOption } from '../../movements/movements.models';
import { MaintenanceApi, MAINTENANCE_PAGE_SIZE } from '../maintenance.api';
import {
  MAINTENANCE_ORDER_SORT_LABEL_KEYS,
  MAINTENANCE_ORDER_SORTS,
  MAINTENANCE_ORDER_STATUSES,
  MaintenanceOrderFilters,
  MaintenanceOrderSort,
  MaintenanceOrderSummary,
  defaultMaintenanceOrderFilters,
  isMaintenanceOrderSort,
  isMaintenanceOrderStatus,
  isMaintenancePartyType,
  maintenanceDestinationLabel,
  maintenanceStatusTone,
} from '../maintenance.models';

const STATUS_OPTIONS = MAINTENANCE_ORDER_STATUSES.map((value) => ({
  value,
  labelKey: MAINTENANCE_STATUS_LABEL_KEYS[value],
}));

const SORT_OPTIONS = MAINTENANCE_ORDER_SORTS.map((value) => ({
  value,
  labelKey: MAINTENANCE_ORDER_SORT_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): MaintenanceOrderFilters {
  const statusValue = params.get('status') ?? '';
  const sortValue = params.get('sort') ?? '-openedAt';

  return {
    status: isMaintenanceOrderStatus(statusValue) ? statusValue : '',
    assetCode: params.get('assetCode') ?? '',
    providerId: params.get('providerId') ?? '',
    workshopLocationId: params.get('workshopLocationId') ?? '',
    sort: isMaintenanceOrderSort(sortValue) ? sortValue : '-openedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(
  filters: MaintenanceOrderFilters,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.status !== '') {
    params['status'] = filters.status;
  }
  if (filters.assetCode !== '') {
    params['assetCode'] = filters.assetCode;
  }
  if (filters.providerId !== '') {
    params['providerId'] = filters.providerId;
  }
  if (filters.workshopLocationId !== '') {
    params['workshopLocationId'] = filters.workshopLocationId;
  }
  if (filters.sort !== '-openedAt') {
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

/**
 * Listado de órdenes de mantenimiento. Los filtros y la página viven en la URL
 * y la API aplica el filtrado y la paginación en el servidor.
 */
@Component({
  selector: 'app-maintenance-list-page',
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
  templateUrl: './maintenance-list-page.html',
  styleUrl: './maintenance-list-page.scss',
})
export class MaintenanceListPage {
  private readonly api = inject(MaintenanceApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly externalPartiesApi = inject(ExternalPartiesApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canReadLocations = computed(() =>
    this.permissions.has('locations.read'),
  );
  readonly canReadCatalogs = computed(() =>
    this.permissions.has('catalogs.read'),
  );

  readonly form = this.formBuilder.nonNullable.group({
    status: [''],
    assetCode: ['', [Validators.maxLength(20)]],
    providerId: [''],
    workshopLocationId: [''],
    sort: ['-openedAt'],
  });

  readonly filters = signal<MaintenanceOrderFilters>(
    defaultMaintenanceOrderFilters(),
  );
  readonly loading = signal(true);
  readonly items = signal<MaintenanceOrderSummary[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: MAINTENANCE_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly filterOptionsError = signal<string | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly parties = signal<ExternalPartyOption[]>([]);

  readonly statusOptions = STATUS_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly workshops = computed<LocationNode[]>(() =>
    this.locations()
      .flatMap((sede) => [sede, ...sede.children])
      .filter((location) => location.type === 'TALLER'),
  );

  readonly providers = computed<ExternalPartyOption[]>(() =>
    this.parties().filter((party) => isMaintenancePartyType(party.partyType)),
  );

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.status !== '' ||
      filters.assetCode !== '' ||
      filters.providerId !== '' ||
      filters.workshopLocationId !== '' ||
      filters.sort !== '-openedAt' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'assetCode',
      header: this.i18n.translate('maintenance.columns.assetCode'),
    },
    {
      key: 'destination',
      header: this.i18n.translate('maintenance.columns.destination'),
    },
    {
      key: 'status',
      header: this.i18n.translate('maintenance.columns.status'),
    },
    {
      key: 'openedAt',
      header: this.i18n.translate('maintenance.columns.openedAt'),
    },
    {
      key: 'expectedReturnDate',
      header: this.i18n.translate('maintenance.columns.expectedReturnDate'),
    },
    {
      key: 'closedAt',
      header: this.i18n.translate('maintenance.columns.closedAt'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('maintenance.columns.actions'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('maintenance.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('maintenance.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyTitle = computed(() =>
    this.i18n.translate('maintenance.empty.title'),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('maintenance.empty.filtered')
      : this.i18n.translate('maintenance.empty.none'),
  );

  private requestSequence = 0;

  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const filters = parseFilters(params);
        this.filters.set(filters);
        this.patchForm(filters);
        this.load(filters);
      });

    this.loadFilterOptions();
  }

  applyFilters(): void {
    const value = this.form.getRawValue();
    const status: MaintenanceOrderStatus | '' = isMaintenanceOrderStatus(
      value.status,
    )
      ? value.status
      : '';
    const sort: MaintenanceOrderSort = isMaintenanceOrderSort(value.sort)
      ? value.sort
      : '-openedAt';

    this.navigateTo({
      ...this.filters(),
      status,
      assetCode: value.assetCode.trim(),
      providerId: value.providerId,
      workshopLocationId: value.workshopLocationId,
      sort,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      status: '',
      assetCode: '',
      providerId: '',
      workshopLocationId: '',
      sort: '-openedAt',
    });
    this.navigateTo(defaultMaintenanceOrderFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  retryFilterOptions(): void {
    this.loadFilterOptions();
  }

  statusKey(status: MaintenanceOrderStatus): TranslationKey {
    return MAINTENANCE_STATUS_LABEL_KEYS[status];
  }

  statusTone(status: MaintenanceOrderStatus): StatusTone {
    return maintenanceStatusTone(status);
  }

  destinationLabel(order: MaintenanceOrderSummary): string {
    return maintenanceDestinationLabel(order);
  }

  openOrderLabel(order: MaintenanceOrderSummary): string {
    return this.i18n.translate('maintenance.openOrder', {
      assetCode: order.extinguisher.assetCode,
    });
  }

  private navigateTo(filters: MaintenanceOrderFilters): void {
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

  private load(filters: MaintenanceOrderFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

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
  }

  private loadFilterOptions(): void {
    this.filterOptionsError.set(null);

    if (this.canReadLocations()) {
      this.extinguishersApi.locations().subscribe({
        next: (response) => this.locations.set(response.data),
        error: (error: unknown) => this.setFilterOptionsError(error),
      });
    }

    if (this.canReadCatalogs()) {
      this.externalPartiesApi.listActive().subscribe({
        next: (response) => this.parties.set(response.data),
        error: (error: unknown) => this.setFilterOptionsError(error),
      });
    }
  }

  private setFilterOptionsError(error: unknown): void {
    this.filterOptionsError.set(
      error instanceof ApiClientError
        ? this.i18n.translateError(error)
        : this.i18n.translate('errors.generic'),
    );
  }

  private patchForm(filters: MaintenanceOrderFilters): void {
    this.form.setValue(
      {
        status: filters.status,
        assetCode: filters.assetCode,
        providerId: filters.providerId,
        workshopLocationId: filters.workshopLocationId,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
