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
import type { ListMeta } from '../../extinguishers/extinguisher.models';
import type { Movement } from '../../movements/movements.models';
import { MOVEMENT_TYPE_LABEL_KEYS } from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import type { ReportExportFormat } from '../reports.models';
import {
  RETIRED_MOVEMENT_TYPES,
  RETIRED_REPORT_SORTS,
  RETIRED_REPORT_SORT_LABEL_KEYS,
  RetiredMovementType,
  RetiredReportFilters,
  RetiredReportSort,
  defaultRetiredReportFilters,
  isRetiredMovementType,
  isRetiredReportSort,
} from '../reports.models';

const TYPE_OPTIONS = RETIRED_MOVEMENT_TYPES.map((value) => ({
  value,
  labelKey: MOVEMENT_TYPE_LABEL_KEYS[value],
}));

const SORT_OPTIONS = RETIRED_REPORT_SORTS.map((value) => ({
  value,
  labelKey: RETIRED_REPORT_SORT_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): RetiredReportFilters {
  const typeValue = params.get('type') ?? '';
  const sortValue = params.get('sort') ?? '-movedAt';

  return {
    assetCode: params.get('assetCode') ?? '',
    type: isRetiredMovementType(typeValue) ? typeValue : '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    sort: isRetiredReportSort(sortValue) ? sortValue : '-movedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: RetiredReportFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.assetCode !== '') {
    params['assetCode'] = filters.assetCode;
  }
  if (filters.type !== '') {
    params['type'] = filters.type;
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

/** Reporte de bajas y ajustes con motivo y autorización. */
@Component({
  selector: 'app-retired-report-page',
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
  templateUrl: './retired-report-page.html',
  styleUrl: '../reports-page.scss',
})
export class RetiredReportPage {
  private readonly api = inject(ReportsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canExport = computed(() => this.permissions.has('reports.export'));

  readonly form = this.formBuilder.nonNullable.group({
    assetCode: ['', [Validators.maxLength(20)]],
    type: [''],
    from: [''],
    to: [''],
    sort: ['-movedAt'],
  });

  readonly filters = signal<RetiredReportFilters>(
    defaultRetiredReportFilters(),
  );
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

  readonly typeOptions = TYPE_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.assetCode !== '' ||
      filters.type !== '' ||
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
      key: 'reason',
      header: this.i18n.translate('reports.columns.reason'),
    },
    {
      key: 'authorizedBy',
      header: this.i18n.translate('reports.columns.authorizedBy'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('reports.retired.tableCaption'),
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
  }

  applyFilters(): void {
    const value = this.form.getRawValue();
    const type: RetiredMovementType | '' = isRetiredMovementType(value.type)
      ? value.type
      : '';
    const sort: RetiredReportSort = isRetiredReportSort(value.sort)
      ? value.sort
      : '-movedAt';

    this.navigateTo({
      ...this.filters(),
      assetCode: value.assetCode.trim(),
      type,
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
      from: '',
      to: '',
      sort: '-movedAt',
    });
    this.navigateTo(defaultRetiredReportFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  exportReport(format: ReportExportFormat): void {
    if (!this.canExport() || this.exporting()) {
      return;
    }
    this.exportingFormat.set(format);
    this.exportError.set(null);

    this.api.exportRetired(this.filters(), format).subscribe({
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

  typeKey(type: Movement['type']): TranslationKey {
    return MOVEMENT_TYPE_LABEL_KEYS[type];
  }

  endpointLabel(endpoint: Movement['origin']): string {
    return endpoint.label ?? '—';
  }

  authorizedByLabel(movement: Movement): string {
    return movement.authorizedBy ?? '—';
  }

  private navigateTo(filters: RetiredReportFilters): void {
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

  private load(filters: RetiredReportFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listRetired(filters).subscribe({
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

  private patchForm(filters: RetiredReportFilters): void {
    this.form.setValue(
      {
        assetCode: filters.assetCode,
        type: filters.type,
        from: filters.from,
        to: filters.to,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
