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
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import {
  InspectionResult,
  ListMeta,
} from '../../extinguishers/extinguisher.models';
import { InspectionsApi, INSPECTIONS_PAGE_SIZE } from '../inspections.api';
import {
  INSPECTION_RESULTS,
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
} from '../inspections.models';

const RESULT_OPTIONS = INSPECTION_RESULTS.map((value) => ({
  value,
  labelKey: INSPECTION_RESULT_LABEL_KEYS[value],
}));

const SORT_OPTIONS = INSPECTION_SORTS.map((value) => ({
  value,
  labelKey: INSPECTION_SORT_LABEL_KEYS[value],
}));

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseDate(value: string | null): string {
  return value !== null && CALENDAR_DATE.test(value) ? value : '';
}

function parseFilters(params: ParamMap): InspectionFilters {
  const resultValue = params.get('result') ?? '';
  const sortValue = params.get('sort') ?? '-inspectedAt';

  return {
    assetCode: params.get('assetCode') ?? '',
    result: isInspectionResult(resultValue) ? resultValue : '',
    inspectedFrom: parseDate(params.get('inspectedFrom')),
    inspectedTo: parseDate(params.get('inspectedTo')),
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

/**
 * Listado de inspecciones. Los filtros y la página viven en la URL y la API
 * aplica el filtrado y la paginación en el servidor.
 */
@Component({
  selector: 'app-inspection-list-page',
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
  templateUrl: './inspection-list-page.html',
  styleUrl: './inspection-list-page.scss',
})
export class InspectionListPage {
  private readonly api = inject(InspectionsApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly form = this.formBuilder.nonNullable.group({
    assetCode: ['', [Validators.maxLength(20)]],
    result: [''],
    inspectedFrom: [''],
    inspectedTo: [''],
    sort: ['-inspectedAt'],
  });

  readonly filters = signal<InspectionFilters>(defaultInspectionFilters());
  readonly loading = signal(true);
  readonly items = signal<InspectionView[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: INSPECTIONS_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);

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
      header: this.i18n.translate('inspections.columns.assetCode'),
    },
    {
      key: 'inspectedOn',
      header: this.i18n.translate('inspections.columns.inspectedOn'),
    },
    {
      key: 'inspectorName',
      header: this.i18n.translate('inspections.columns.inspector'),
    },
    {
      key: 'result',
      header: this.i18n.translate('inspections.columns.result'),
    },
    {
      key: 'nextDueDate',
      header: this.i18n.translate('inspections.columns.nextDueDate'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('inspections.columns.actions'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('inspections.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('inspections.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyTitle = computed(() =>
    this.i18n.translate('inspections.empty.title'),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('inspections.empty.filtered')
      : this.i18n.translate('inspections.empty.none'),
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

  resultKey(result: InspectionResult): TranslationKey {
    return INSPECTION_RESULT_LABEL_KEYS[result];
  }

  resultTone(result: InspectionResult): StatusTone {
    return inspectionResultTone(result);
  }

  openInspectionLabel(inspection: InspectionView): string {
    return this.i18n.translate('inspections.openInspection', {
      assetCode: inspection.extinguisher.assetCode,
    });
  }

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
