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
import { downloadBlob } from '../../../shared/utils/download';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import type { ListMeta, LocationNode } from '../../extinguishers/extinguisher.models';
import {
  MOVEMENT_SORTS,
  MOVEMENT_SORT_LABEL_KEYS,
  MOVEMENT_TYPES,
  MOVEMENT_TYPE_LABEL_KEYS,
  Movement,
  MovementFilters,
  MovementSort,
  MovementType,
  defaultMovementFilters,
  isMovementSort,
  isMovementType,
} from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import type { ReportExportFormat } from '../reports.models';

interface LocationGroup {
  sede: LocationNode;
  options: LocationNode[];
}

const TYPE_OPTIONS = MOVEMENT_TYPES.map((value) => ({
  value,
  labelKey: MOVEMENT_TYPE_LABEL_KEYS[value],
}));

const SORT_OPTIONS = MOVEMENT_SORTS.map((value) => ({
  value,
  labelKey: MOVEMENT_SORT_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): MovementFilters {
  const typeValue = params.get('type') ?? '';
  const sortValue = params.get('sort') ?? '-movedAt';

  return {
    assetCode: params.get('assetCode') ?? '',
    type: isMovementType(typeValue) ? typeValue : '',
    locationId: params.get('locationId') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    sort: isMovementSort(sortValue) ? sortValue : '-movedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: MovementFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.assetCode !== '') {
    params['assetCode'] = filters.assetCode;
  }
  if (filters.type !== '') {
    params['type'] = filters.type;
  }
  if (filters.locationId !== '') {
    params['locationId'] = filters.locationId;
  }
  if (filters.from !== '') {
    params['from'] = filters.from;
  }
  if (filters.to !== '') {
    params['to'] = filters.to;
  }
  if (filters.sort !== '-movedAt') {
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

/** Reporte de movimientos por periodo, tipo y ubicación. */
@Component({
  selector: 'app-movements-report-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    ReportTabsComponent,
  ],
  templateUrl: './movements-report-page.html',
  styleUrl: '../reports-page.scss',
})
export class MovementsReportPage {
  private readonly api = inject(ReportsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canReadLocations = computed(() =>
    this.permissions.has('locations.read'),
  );
  readonly canExport = computed(() => this.permissions.has('reports.export'));

  readonly form = this.formBuilder.nonNullable.group({
    assetCode: ['', [Validators.maxLength(20)]],
    type: [''],
    locationId: [''],
    from: [''],
    to: [''],
    sort: ['-movedAt'],
  });

  readonly filters = signal<MovementFilters>(defaultMovementFilters());
  readonly loading = signal(true);
  readonly exportingFormat = signal<ReportExportFormat | null>(null);
  readonly exporting = computed(() => this.exportingFormat() !== null);
  readonly items = signal<Movement[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly filterOptionsError = signal<string | null>(null);

  readonly typeOptions = TYPE_OPTIONS;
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
      filters.assetCode !== '' ||
      filters.type !== '' ||
      filters.locationId !== '' ||
      filters.from !== '' ||
      filters.to !== '' ||
      filters.sort !== '-movedAt' ||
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
      header: this.i18n.translate('reports.filters.type'),
    },
    {
      key: 'movedAt',
      header: this.i18n.translate('reports.columns.movedAt'),
    },
    {
      key: 'origin',
      header: this.i18n.translate('reports.columns.origin'),
    },
    {
      key: 'destination',
      header: this.i18n.translate('reports.columns.destination'),
    },
    {
      key: 'createdBy',
      header: this.i18n.translate('reports.columns.createdBy'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('reports.movements.tableCaption'),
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
    const type: MovementType | '' = isMovementType(value.type)
      ? value.type
      : '';
    const sort: MovementSort = isMovementSort(value.sort)
      ? value.sort
      : '-movedAt';

    this.navigateTo({
      ...this.filters(),
      assetCode: value.assetCode.trim(),
      type,
      locationId: value.locationId,
      from: value.from,
      to: value.to,
      sort,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      assetCode: '',
      type: '',
      locationId: '',
      from: '',
      to: '',
      sort: '-movedAt',
    });
    this.navigateTo(defaultMovementFilters());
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

    this.api.exportMovements(this.filters(), format).subscribe({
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

  typeKey(type: MovementType): TranslationKey {
    return MOVEMENT_TYPE_LABEL_KEYS[type];
  }

  endpointLabel(endpoint: Movement['origin']): string {
    return endpoint.label ?? '—';
  }

  createdByLabel(movement: Movement): string {
    return movement.createdBy?.fullName ?? '—';
  }

  private navigateTo(filters: MovementFilters): void {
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

  private load(filters: MovementFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listMovements(filters).subscribe({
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

  private patchForm(filters: MovementFilters): void {
    this.form.setValue(
      {
        assetCode: filters.assetCode,
        type: filters.type,
        locationId: filters.locationId,
        from: filters.from,
        to: filters.to,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
