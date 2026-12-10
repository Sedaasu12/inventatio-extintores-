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
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ReportTabsComponent } from '../report-tabs';
import { downloadBlob } from '../../../shared/utils/download';
import type {
  InspectionResult,
  ListMeta,
} from '../../extinguishers/extinguisher.models';
import {
  INSPECTION_RESULT_LABEL_KEYS,
  INSPECTION_SORTS,
  INSPECTION_SORT_LABEL_KEYS,
  InspectionFilters,
  InspectionSort,
  InspectionView,
  defaultInspectionFilters,
  inspectionResultTone,
  isInspectionResult,
  isInspectionSort,
} from '../../inspections/inspections.models';
import { ReportsApi } from '../reports.api';
import {
  INSPECTION_RESULT_OPTIONS,
  type ReportExportFormat,
} from '../reports.models';

const RESULT_OPTIONS = INSPECTION_RESULT_OPTIONS.map((value) => ({
  value,
  labelKey: INSPECTION_RESULT_LABEL_KEYS[value],
}));

const SORT_OPTIONS = INSPECTION_SORTS.map((value) => ({
  value,
  labelKey: INSPECTION_SORT_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): InspectionFilters {
  const resultValue = params.get('result') ?? '';
  const sortValue = params.get('sort') ?? '-inspectedAt';

  return {
    assetCode: params.get('assetCode') ?? '',
    result: isInspectionResult(resultValue) ? resultValue : '',
    inspectedFrom: params.get('inspectedFrom') ?? '',
    inspectedTo: params.get('inspectedTo') ?? '',
    sort: isInspectionSort(sortValue) ? sortValue : '-inspectedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: InspectionFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.assetCode !== '') {
    params['assetCode'] = filters.assetCode;
  }
  if (filters.result !== '') {
    params['result'] = filters.result;
  }
  if (filters.inspectedFrom !== '') {
    params['inspectedFrom'] = filters.inspectedFrom;
  }
  if (filters.inspectedTo !== '') {
    params['inspectedTo'] = filters.inspectedTo;
  }
  if (filters.sort !== '-inspectedAt') {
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

/** Reporte de inspecciones por periodo, resultado y activo. */
@Component({
  selector: 'app-inspections-report-page',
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
  templateUrl: './inspections-report-page.html',
  styleUrl: '../reports-page.scss',
})
export class InspectionsReportPage {
  private readonly api = inject(ReportsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canExport = computed(() => this.permissions.has('reports.export'));

  readonly form = this.formBuilder.nonNullable.group({
    assetCode: ['', [Validators.maxLength(20)]],
    result: [''],
    inspectedFrom: [''],
    inspectedTo: [''],
    sort: ['-inspectedAt'],
  });

  readonly filters = signal<InspectionFilters>(defaultInspectionFilters());
  readonly loading = signal(true);
  readonly exportingFormat = signal<ReportExportFormat | null>(null);
  readonly exporting = computed(() => this.exportingFormat() !== null);
  readonly items = signal<InspectionView[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);

  readonly resultOptions = RESULT_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.assetCode !== '' ||
      filters.result !== '' ||
      filters.inspectedFrom !== '' ||
      filters.inspectedTo !== '' ||
      filters.sort !== '-inspectedAt' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'assetCode',
      header: this.i18n.translate('reports.columns.assetCode'),
    },
    {
      key: 'inspectedOn',
      header: this.i18n.translate('reports.columns.inspectedOn'),
    },
    {
      key: 'inspector',
      header: this.i18n.translate('reports.columns.inspector'),
    },
    {
      key: 'result',
      header: this.i18n.translate('reports.columns.result'),
    },
    {
      key: 'nextDueDate',
      header: this.i18n.translate('reports.columns.nextDueDate'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('reports.inspections.tableCaption'),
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
    const result: InspectionResult | '' = isInspectionResult(value.result)
      ? value.result
      : '';
    const sort: InspectionSort = isInspectionSort(value.sort)
      ? value.sort
      : '-inspectedAt';

    this.navigateTo({
      ...this.filters(),
      assetCode: value.assetCode.trim(),
      result,
      inspectedFrom: value.inspectedFrom,
      inspectedTo: value.inspectedTo,
      sort,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      assetCode: '',
      result: '',
      inspectedFrom: '',
      inspectedTo: '',
      sort: '-inspectedAt',
    });
    this.navigateTo(defaultInspectionFilters());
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

    this.api.exportInspections(this.filters(), format).subscribe({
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

  resultKey(result: InspectionResult): TranslationKey {
    return INSPECTION_RESULT_LABEL_KEYS[result];
  }

  readonly resultTone = inspectionResultTone;

  private navigateTo(filters: InspectionFilters): void {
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

  private load(filters: InspectionFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listInspections(filters).subscribe({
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

  private patchForm(filters: InspectionFilters): void {
    this.form.setValue(
      {
        assetCode: filters.assetCode,
        result: filters.result,
        inspectedFrom: filters.inspectedFrom,
        inspectedTo: filters.inspectedTo,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
