import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  ActivatedRoute,
  ParamMap,
  Router,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClientError } from '../../../core/api/api-error';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ListMeta } from '../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { AuditApi } from './audit.api';
import {
  AUDIT_ENTITY_TYPES,
  AUDIT_ENTITY_TYPE_LABEL_KEYS,
  AUDIT_PAGE_SIZE,
  AuditEntityType,
  AuditFilters,
  AuditLogEntry,
  auditEntityTypeLabelKey,
  defaultAuditFilters,
  isAuditEntityType,
  isUuid,
} from './audit.models';

const ENTITY_OPTIONS: readonly {
  value: AuditEntityType;
  labelKey: TranslationKey;
}[] = AUDIT_ENTITY_TYPES.map((value) => ({
  value,
  labelKey: AUDIT_ENTITY_TYPE_LABEL_KEYS[value],
}));

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): AuditFilters {
  const entityValue = params.get('entityType') ?? '';
  return {
    entityType: isAuditEntityType(entityValue) ? entityValue : '',
    action: params.get('action') ?? '',
    actorUserId: params.get('actorUserId') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: AuditFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.entityType !== '') {
    params['entityType'] = filters.entityType;
  }
  if (filters.action !== '') {
    params['action'] = filters.action;
  }
  if (filters.actorUserId !== '') {
    params['actorUserId'] = filters.actorUserId;
  }
  if (filters.from !== '') {
    params['from'] = filters.from;
  }
  if (filters.to !== '') {
    params['to'] = filters.to;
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
 * Auditoría de solo lectura. Los filtros se aplican en el servidor y el detalle
 * muestra los datos antes/después tal como quedaron registrados; no existe
 * ninguna acción para editar o eliminar (D-21).
 */
@Component({
  selector: 'app-audit-page',
  imports: [
    ReactiveFormsModule,
    TPipe,
    AppDatePipe,
    AdminNavComponent,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
  ],
  templateUrl: './audit-page.html',
  styleUrls: ['../admin-page.scss', './audit-page.scss'],
})
export class AuditPage {
  private readonly api = inject(AuditApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly form = this.formBuilder.nonNullable.group({
    entityType: [''],
    action: [''],
    actorUserId: [''],
    from: [''],
    to: [''],
  });

  readonly filters = signal<AuditFilters>(defaultAuditFilters());
  readonly loading = signal(true);
  readonly items = signal<AuditLogEntry[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: AUDIT_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly validationError = signal<string | null>(null);
  readonly selected = signal<AuditLogEntry | null>(null);

  readonly entityOptions = ENTITY_OPTIONS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.entityType !== '' ||
      filters.action !== '' ||
      filters.actorUserId !== '' ||
      filters.from !== '' ||
      filters.to !== '' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    { key: 'date', header: this.i18n.translate('admin.audit.columns.date') },
    { key: 'actor', header: this.i18n.translate('admin.audit.columns.actor') },
    {
      key: 'action',
      header: this.i18n.translate('admin.audit.columns.action'),
    },
    {
      key: 'entity',
      header: this.i18n.translate('admin.audit.columns.entity'),
    },
    { key: 'ip', header: this.i18n.translate('admin.audit.columns.ip') },
    {
      key: 'actions',
      header: this.i18n.translate('admin.audit.columns.actions'),
      align: 'end',
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('admin.audit.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('admin.audit.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('admin.audit.empty.filtered')
      : this.i18n.translate('admin.audit.empty.none'),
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
    const actorUserId = value.actorUserId.trim();

    if (actorUserId !== '' && !isUuid(actorUserId)) {
      this.validationError.set(
        this.i18n.translate('admin.audit.validation.actor'),
      );
      return;
    }
    if (value.from !== '' && value.to !== '' && value.from > value.to) {
      this.validationError.set(
        this.i18n.translate('admin.audit.validation.range'),
      );
      return;
    }

    this.validationError.set(null);
    this.navigateTo({
      entityType: isAuditEntityType(value.entityType) ? value.entityType : '',
      action: value.action.trim(),
      actorUserId,
      from: value.from,
      to: value.to,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({
      entityType: '',
      action: '',
      actorUserId: '',
      from: '',
      to: '',
    });
    this.validationError.set(null);
    this.navigateTo(defaultAuditFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  select(entry: AuditLogEntry): void {
    this.selected.set(entry);
  }

  closeDetail(): void {
    this.selected.set(null);
  }

  entityLabel(entityType: string): string {
    const key = auditEntityTypeLabelKey(entityType);
    return key === null ? entityType : this.i18n.translate(key);
  }

  formatJson(value: unknown): string {
    return value === null || value === undefined
      ? ''
      : JSON.stringify(value, null, 2);
  }

  private navigateTo(filters: AuditFilters): void {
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

  private load(filters: AuditFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.selected.set(null);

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
        this.errorMessage.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private patchForm(filters: AuditFilters): void {
    this.form.setValue(
      {
        entityType: filters.entityType,
        action: filters.action,
        actorUserId: filters.actorUserId,
        from: filters.from,
        to: filters.to,
      },
      { emitEvent: false },
    );
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
