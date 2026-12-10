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
import { conditionTone, logisticsTone } from '../../extinguishers/extinguisher-status';
import {
  CONDITION_LABEL_KEYS,
  EXTINGUISHER_SORTS,
  ExtinguisherFilters,
  ExtinguisherSort,
  ExtinguisherSummary,
  ListMeta,
  LocationNode,
  LOGISTICS_LABEL_KEYS,
  LOGISTICS_STATUSES,
  LogisticsStatus,
  SORT_LABEL_KEYS,
  TECHNICAL_CONDITIONS,
  TechnicalCondition,
  defaultExtinguisherFilters,
  isExtinguisherSort,
  isLogisticsStatus,
  isTechnicalCondition,
} from '../../extinguishers/extinguisher.models';
import { ReportsApi } from '../reports.api';
import type { ReportExportFormat } from '../reports.models';

interface LocationGroup {
  sede: LocationNode;
  options: LocationNode[];
}

const LOGISTICS_OPTIONS = LOGISTICS_STATUSES.map((value) => ({
  value,
  labelKey: LOGISTICS_LABEL_KEYS[value],
}));

const CONDITION_OPTIONS = TECHNICAL_CONDITIONS.map((value) => ({
  value,
  labelKey: CONDITION_LABEL_KEYS[value],
}));

const SORT_OPTIONS = EXTINGUISHER_SORTS.map((value) => ({
  value,
  labelKey: SORT_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): ExtinguisherFilters {
  const sortValue = params.get('sort') ?? 'assetCode';
  const statusValue = params.get('logisticsStatus') ?? '';
  const conditionValue = params.get('technicalCondition') ?? '';

  return {
    q: params.get('q') ?? '',
    typeId: params.get('typeId') ?? '',
    locationId: params.get('locationId') ?? '',
    logisticsStatus: isLogisticsStatus(statusValue) ? statusValue : '',
    technicalCondition: isTechnicalCondition(conditionValue)
      ? conditionValue
      : '',
    includeRetired: params.get('includeRetired') === 'true',
    sort: isExtinguisherSort(sortValue) ? sortValue : 'assetCode',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(
  filters: ExtinguisherFilters,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.q !== '') {
    params['q'] = filters.q;
  }
  if (filters.typeId !== '') {
    params['typeId'] = filters.typeId;
  }
  if (filters.locationId !== '') {
    params['locationId'] = filters.locationId;
  }
  if (filters.logisticsStatus !== '') {
    params['logisticsStatus'] = filters.logisticsStatus;
  }
  if (filters.technicalCondition !== '') {
    params['technicalCondition'] = filters.technicalCondition;
  }
  if (filters.includeRetired) {
    params['includeRetired'] = 'true';
  }
  if (filters.sort !== 'assetCode') {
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
 * Reporte de inventario. Reutiliza el contrato del listado operativo
 * (`/reports/inventory`) y descarga el CSV con los mismos filtros. El servidor
 * aplica los filtros, la paginación y la exportación.
 */
@Component({
  selector: 'app-inventory-report-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    ReportTabsComponent,
    StatusChipComponent,
  ],
  templateUrl: './inventory-report-page.html',
  styleUrl: '../reports-page.scss',
})
export class InventoryReportPage {
  private readonly api = inject(ReportsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canReadCatalogs = computed(() =>
    this.permissions.has('catalogs.read'),
  );
  readonly canReadLocations = computed(() =>
    this.permissions.has('locations.read'),
  );
  readonly canExport = computed(() => this.permissions.has('reports.export'));

  readonly form = this.formBuilder.nonNullable.group({
    q: ['', [Validators.maxLength(100)]],
    typeId: [''],
    locationId: [''],
    logisticsStatus: [''],
    technicalCondition: [''],
    includeDescendants: [true],
    includeRetired: [false],
    sort: ['assetCode'],
  });

  readonly filters = signal<ExtinguisherFilters>(
    defaultExtinguisherFilters(),
  );
  readonly includeDescendants = signal(true);
  readonly loading = signal(true);
  readonly exportingFormat = signal<ReportExportFormat | null>(null);
  readonly exporting = computed(() => this.exportingFormat() !== null);
  readonly items = signal<ExtinguisherSummary[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);
  readonly filterOptionsError = signal<string | null>(null);
  readonly types = signal<{ id: string; code: string; name: string }[]>([]);
  readonly locations = signal<LocationNode[]>([]);

  readonly logisticsOptions = LOGISTICS_OPTIONS;
  readonly conditionOptions = CONDITION_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly locationGroups = computed<LocationGroup[]>(() =>
    this.locations().map((sede) => ({
      sede,
      options: [sede, ...sede.children],
    })),
  );

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.q !== '' ||
      filters.typeId !== '' ||
      filters.locationId !== '' ||
      filters.logisticsStatus !== '' ||
      filters.technicalCondition !== '' ||
      filters.includeRetired ||
      filters.sort !== 'assetCode' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'assetCode',
      header: this.i18n.translate('reports.columns.assetCode'),
    },
    {
      key: 'type',
      header: this.i18n.translate('reports.columns.type'),
    },
    {
      key: 'location',
      header: this.i18n.translate('reports.columns.location'),
    },
    {
      key: 'logisticsStatus',
      header: this.i18n.translate('reports.columns.logisticsStatus'),
    },
    {
      key: 'technicalCondition',
      header: this.i18n.translate('reports.columns.technicalCondition'),
    },
    {
      key: 'serialNumber',
      header: this.i18n.translate('reports.columns.serialNumber'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('reports.inventory.tableCaption'),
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
        const descendants = params.get('includeDescendants') !== 'false';
        this.filters.set(filters);
        this.includeDescendants.set(descendants);
        this.patchForm(filters, descendants);
        this.load(filters, descendants);
      });

    this.loadFilterOptions();
  }

  applyFilters(): void {
    const value = this.form.getRawValue();
    const sort: ExtinguisherSort = isExtinguisherSort(value.sort)
      ? value.sort
      : 'assetCode';
    const logisticsStatus: LogisticsStatus | '' = isLogisticsStatus(
      value.logisticsStatus,
    )
      ? value.logisticsStatus
      : '';
    const technicalCondition: TechnicalCondition | '' = isTechnicalCondition(
      value.technicalCondition,
    )
      ? value.technicalCondition
      : '';

    this.navigateTo(
      {
        ...this.filters(),
        q: value.q.trim(),
        typeId: value.typeId,
        locationId: value.locationId,
        logisticsStatus,
        technicalCondition,
        includeRetired: value.includeRetired,
        sort,
        page: 1,
      },
      value.includeDescendants,
    );
  }

  clearFilters(): void {
    this.form.reset({
      q: '',
      typeId: '',
      locationId: '',
      logisticsStatus: '',
      technicalCondition: '',
      includeDescendants: true,
      includeRetired: false,
      sort: 'assetCode',
    });
    this.navigateTo(defaultExtinguisherFilters(), true);
  }

  changePage(page: number): void {
    this.navigateTo(
      { ...this.filters(), page },
      this.includeDescendants(),
    );
  }

  retry(): void {
    this.load(this.filters(), this.includeDescendants());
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

    this.api
      .exportInventory(this.filters(), this.includeDescendants(), format)
      .subscribe({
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

  logisticsKey(status: LogisticsStatus): TranslationKey {
    return LOGISTICS_LABEL_KEYS[status];
  }

  conditionKey(condition: TechnicalCondition): TranslationKey {
    return CONDITION_LABEL_KEYS[condition];
  }

  readonly logisticsTone = logisticsTone;
  readonly conditionTone = conditionTone;

  locationLabel(item: ExtinguisherSummary): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

  private navigateTo(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): void {
    const nextParams = toQueryParams(filters);
    if (includeDescendants === false) {
      nextParams['includeDescendants'] = 'false';
    }
    const currentParams = toQueryParams(this.filters());
    if (this.includeDescendants() === false) {
      currentParams['includeDescendants'] = 'false';
    }

    if (queryKey(nextParams) === queryKey(currentParams)) {
      this.load(filters, includeDescendants);
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: nextParams,
    });
  }

  private load(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listInventory(filters, includeDescendants).subscribe({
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

    if (this.canReadCatalogs()) {
      this.extinguishersApi.types().subscribe({
        next: (response) => {
          this.types.set(
            response.data.map((type) => ({
              id: type.id,
              code: type.code,
              name: type.name,
            })),
          );
        },
        error: (error: unknown) => this.setFilterOptionsError(error),
      });
    }

    if (this.canReadLocations()) {
      this.extinguishersApi.locations().subscribe({
        next: (response) => this.locations.set(response.data),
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

  private patchForm(
    filters: ExtinguisherFilters,
    includeDescendants: boolean,
  ): void {
    this.form.setValue(
      {
        q: filters.q,
        typeId: filters.typeId,
        locationId: filters.locationId,
        logisticsStatus: filters.logisticsStatus,
        technicalCondition: filters.technicalCondition,
        includeDescendants,
        includeRetired: filters.includeRetired,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
