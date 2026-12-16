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
import { ListMeta } from '../../extinguishers/extinguisher.models';
import { MovementsApi, MOVEMENT_BATCH_PAGE_SIZE } from '../movements.api';
import {
  MOVEMENT_BATCH_SORT_LABEL_KEYS,
  MOVEMENT_BATCH_SORTS,
  MOVEMENT_TYPE_LABEL_KEYS,
  MOVEMENT_TYPES,
  MovementBatch,
  MovementBatchFilters,
  MovementBatchSort,
  MovementType,
  defaultMovementBatchFilters,
  isMovementBatchSort,
  isMovementType,
} from '../movements.models';

const TYPE_OPTIONS = MOVEMENT_TYPES.map((value) => ({
  value,
  labelKey: MOVEMENT_TYPE_LABEL_KEYS[value],
}));

const SORT_OPTIONS = MOVEMENT_BATCH_SORTS.map((value) => ({
  value,
  labelKey: MOVEMENT_BATCH_SORT_LABEL_KEYS[value],
}));

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseCalendarDate(value: string | null): string {
  return value !== null && CALENDAR_DATE.test(value) ? value : '';
}

function parseFilters(params: ParamMap): MovementBatchFilters {
  const typeValue = params.get('type') ?? '';
  const sortValue = params.get('sort') ?? '-movedAt';

  return {
    batchCode: params.get('batchCode') ?? '',
    type: isMovementType(typeValue) ? typeValue : '',
    from: parseCalendarDate(params.get('from')),
    to: parseCalendarDate(params.get('to')),
    sort: isMovementBatchSort(sortValue) ? sortValue : '-movedAt',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(
  filters: MovementBatchFilters,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.batchCode !== '') {
    params['batchCode'] = filters.batchCode;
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

/**
 * Listado de cabeceras de lote (fase 7). Los filtros y la página viven en la
 * URL y la API aplica el filtrado y la paginación en el servidor.
 */
@Component({
  selector: 'app-movement-batches-list-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
  ],
  templateUrl: './movement-batches-list-page.html',
  styleUrl: './movement-batches-list-page.scss',
})
export class MovementBatchesListPage {
  private readonly api = inject(MovementsApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly form = this.formBuilder.nonNullable.group({
    batchCode: ['', [Validators.maxLength(20)]],
    type: [''],
    from: [''],
    to: [''],
    sort: ['-movedAt'],
  });

  readonly filters = signal<MovementBatchFilters>(
    defaultMovementBatchFilters(),
  );
  readonly loading = signal(true);
  readonly items = signal<MovementBatch[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: MOVEMENT_BATCH_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);

  readonly typeOptions = TYPE_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.batchCode !== '' ||
      filters.type !== '' ||
      filters.from !== '' ||
      filters.to !== '' ||
      filters.sort !== '-movedAt' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'code',
      header: this.i18n.translate('movementBatch.columns.code'),
    },
    {
      key: 'type',
      header: this.i18n.translate('movementBatch.columns.type'),
    },
    {
      key: 'movedAt',
      header: this.i18n.translate('movementBatch.columns.movedAt'),
    },
    {
      key: 'documentRef',
      header: this.i18n.translate('movementBatch.columns.documentRef'),
    },
    {
      key: 'itemCount',
      header: this.i18n.translate('movementBatch.columns.itemCount'),
    },
    {
      key: 'createdBy',
      header: this.i18n.translate('movementBatch.columns.createdBy'),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('movementBatch.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('movementBatch.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyTitle = computed(() =>
    this.i18n.translate('movementBatch.empty.title'),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('movementBatch.empty.filtered')
      : this.i18n.translate('movementBatch.empty.none'),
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
    const type: MovementType | '' = isMovementType(value.type)
      ? value.type
      : '';
    const sort: MovementBatchSort = isMovementBatchSort(value.sort)
      ? value.sort
      : '-movedAt';

    this.navigateTo({
      ...this.filters(),
      batchCode: value.batchCode.trim(),
      type,
      from: value.from,
      to: value.to,
      sort,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      batchCode: '',
      type: '',
      from: '',
      to: '',
      sort: '-movedAt',
    });
    this.navigateTo(defaultMovementBatchFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  typeKey(type: MovementType): TranslationKey {
    return MOVEMENT_TYPE_LABEL_KEYS[type];
  }

  createdByName(batch: MovementBatch): string {
    return batch.createdBy.fullName;
  }

  openDetailLabel(batch: MovementBatch): string {
    return this.i18n.translate('movementBatch.openDetail', {
      code: batch.code,
    });
  }

  private navigateTo(filters: MovementBatchFilters): void {
    const nextParams = toQueryParams(filters);
    if (
      queryKey(nextParams) === queryKey(toQueryParams(this.filters()))
    ) {
      this.load(filters);
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: nextParams,
    });
  }

  private load(filters: MovementBatchFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listBatches(filters).subscribe({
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

  private patchForm(filters: MovementBatchFilters): void {
    this.form.setValue(
      {
        batchCode: filters.batchCode,
        type: filters.type,
        from: filters.from,
        to: filters.to,
        sort: filters.sort,
      },
      { emitEvent: false },
    );
  }
}
