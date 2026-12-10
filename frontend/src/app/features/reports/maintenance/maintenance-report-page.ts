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
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import type { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ReportTabsComponent } from '../report-tabs';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { downloadBlob } from '../../../shared/utils/download';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  MAINTENANCE_STATUS_LABEL_KEYS,
  MaintenanceOrderStatus,
} from '../../extinguishers/extinguisher.models';
import type { ListMeta, LocationNode } from '../../extinguishers/extinguisher.models';
import {
  MAINTENANCE_ORDER_SORTS,
  MAINTENANCE_ORDER_SORT_LABEL_KEYS,
  MAINTENANCE_ORDER_STATUSES,
  MaintenanceOrderDetail,
  maintenanceDestinationLabel,
  maintenanceStatusTone,
  isMaintenanceOrderSort,
  isMaintenanceOrderStatus,
} from '../../maintenance/maintenance.models';
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import type { ExternalPartyOption } from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import type { ReportExportFormat } from '../reports.models';
import {
  MaintenanceReportFilters,
  defaultMaintenanceReportFilters,
} from '../reports.models';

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

function parseFilters(params: ParamMap): MaintenanceReportFilters {
  const statusValue = params.get('status') ?? '';
  const sortValue = params.get('sort') ?? '-openedAt';

  return {
    status: isMaintenanceOrderStatus(statusValue) ? statusValue : '',
    assetCode: params.get('assetCode') ?? '',
    providerId: params.get('providerId') ?? '',
    workshopLocationId: params.get('workshopLocationId') ?? '',
    expectedReturnFrom: params.get('expectedReturnFrom') ?? '',
    expectedReturnTo: params.get('expectedReturnTo') ?? '',
    sort: isMaintenanceOrderSort(sortValue) ? sortValue : '-openedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(
  filters: MaintenanceReportFilters,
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
  if (filters.expectedReturnFrom !== '') {
    params['expectedReturnFrom'] = filters.expectedReturnFrom;
  }
  if (filters.expectedReturnTo !== '') {
    params['expectedReturnTo'] = filters.expectedReturnTo;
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

/** Reporte de mantenimiento con el rango de retorno previsto. */
@Component({
  selector: 'app-maintenance-report-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    ReportTabsComponent,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-report-page.html',
  styleUrl: '../reports-page.scss',
})
export class MaintenanceReportPage {
  private readonly api = inject(ReportsApi);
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
  readonly canExport = computed(() => this.permissions.has('reports.export'));

  readonly form = this.formBuilder.nonNullable.group({
    status: [''],
    assetCode: ['', [Validators.maxLength(20)]],
    providerId: [''],
    workshopLocationId: [''],
    expectedReturnFrom: [''],
    expectedReturnTo: [''],
    sort: ['-openedAt'],
  });

  readonly filters = signal<MaintenanceReportFilters>(
    defaultMaintenanceReportFilters(),
  );
  readonly loading = signal(true);
  readonly exportingFormat = signal<ReportExportFormat | null>(null);
  readonly exporting = computed(() => this.exportingFormat() !== null);
  readonly items = signal<MaintenanceOrderDetail[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);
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
    this.parties().filter(
      (party) => party.partyType === 'PROVEEDOR_MANTENIMIENTO',
    ),
  );

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.status !== '' ||
      filters.assetCode !== '' ||
      filters.providerId !== '' ||
      filters.workshopLocationId !== '' ||
      filters.expectedReturnFrom !== '' ||
      filters.expectedReturnTo !== '' ||
      filters.sort !== '-openedAt' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'assetCode',
      header: this.i18n.translate('reports.columns.assetCode'),
    },
    {
      key: 'status',
      header: this.i18n.translate('reports.columns.status'),
    },
    {
      key: 'destination',
      header: this.i18n.translate('reports.columns.destination'),
    },
    {
      key: 'openedAt',
      header: this.i18n.translate('reports.columns.openedAt'),
    },
    {
      key: 'expectedReturnDate',
      header: this.i18n.translate('reports.columns.expectedReturnDate'),
    },
    {
      key: 'closedAt',
      header: this.i18n.translate('reports.columns.closedAt'),
    },
    {
      key: 'services',
      header: this.i18n.translate('reports.columns.services'),
      align: 'end',
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('reports.maintenance.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('reports.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('reports.empty.filtered')
      : this.i18n.translate('reports.empty.none'),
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
    const sort = isMaintenanceOrderSort(value.sort)
      ? value.sort
      : '-openedAt';

    this.navigateTo({
      ...this.filters(),
      status,
      assetCode: value.assetCode.trim(),
      providerId: value.providerId,
      workshopLocationId: value.workshopLocationId,
      expectedReturnFrom: value.expectedReturnFrom,
      expectedReturnTo: value.expectedReturnTo,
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
      expectedReturnFrom: '',
      expectedReturnTo: '',
      sort: '-openedAt',
    });
    this.navigateTo(defaultMaintenanceReportFilters());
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

  exportReport(format: ReportExportFormat): void {
    if (!this.canExport() || this.exporting()) {
      return;
    }
    this.exportingFormat.set(format);
    this.exportError.set(null);

    this.api.exportMaintenance(this.filters(), format).subscribe({
      next: ({ blob, filename }) => {
        downloadBlob(blob, filename);
        this.exportingFormat.set(null);
      },
      error: (error: unknown) => {
        this.exportError.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('reports.exportError'),
        );
        this.exportingFormat.set(null);
      },
    });
  }

  statusKey(status: MaintenanceOrderStatus): TranslationKey {
    return MAINTENANCE_STATUS_LABEL_KEYS[status];
  }

  readonly statusTone = maintenanceStatusTone;
  readonly destinationLabel = maintenanceDestinationLabel;

  servicesLabel(order: MaintenanceOrderDetail): string {
    return String(order.services.length);
  }

  private navigateTo(filters: MaintenanceReportFilters): void {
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

  private load(filters: MaintenanceReportFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listMaintenance(filters).subscribe({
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
      this.externalPartiesApi
        .listActive('PROVEEDOR_MANTENIMIENTO')
        .subscribe({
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

  private patchForm(filters: MaintenanceReportFilters): void {
    this.form.setValue(
      {
        status: filters.status,
        assetCode: filters.assetCode,
        providerId: filters.providerId,
        workshopLocationId: filters.workshopLocationId,
        expectedReturnFrom: filters.expectedReturnFrom,
        expectedReturnTo: filters.expectedReturnTo,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
