import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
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
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import {
  ListMeta,
  LOCATION_TYPE_LABEL_KEYS,
  LocationType,
} from '../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { LocationsApi } from './locations.api';
import {
  LocationActiveFilter,
  LocationFilters,
  LocationView,
  LOCATION_PAGE_SIZE,
  LOCATION_TYPES,
  defaultLocationFilters,
  isLocationActiveFilter,
  isLocationType,
} from './locations.models';

const ACTIVE_OPTIONS: readonly {
  value: LocationActiveFilter;
  labelKey: TranslationKey;
}[] = [
  { value: 'all', labelKey: 'admin.locations.active.all' },
  { value: 'true', labelKey: 'admin.locations.active.true' },
  { value: 'false', labelKey: 'admin.locations.active.false' },
];

const ACTIVE_LABEL_KEYS: Record<LocationActiveFilter, TranslationKey> = {
  all: 'admin.locations.active.all',
  true: 'admin.locations.active.true',
  false: 'admin.locations.active.false',
};

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): LocationFilters {
  const activeValue = params.get('active') ?? 'all';
  const typeValue = params.get('type') ?? '';
  return {
    search: params.get('search') ?? '',
    type: isLocationType(typeValue) ? typeValue : '',
    active: isLocationActiveFilter(activeValue) ? activeValue : 'all',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: LocationFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.search !== '') {
    params['search'] = filters.search;
  }
  if (filters.type !== '') {
    params['type'] = filters.type;
  }
  if (filters.active !== 'all') {
    params['active'] = filters.active;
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
 * Administración de ubicaciones. Filtros y página viven en la URL; el servidor
 * filtra, pagina y valida la jerarquía. La desactivación pide confirmación y
 * muestra el motivo del rechazo sin inventar reglas en el cliente.
 */
@Component({
  selector: 'app-locations-list-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AdminNavComponent,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    StatusChipComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './locations-list-page.html',
  styleUrls: ['../admin-page.scss'],
})
export class LocationsListPage {
  private readonly api = inject(LocationsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canManage = computed(() =>
    this.permissions.has('locations.manage'),
  );

  readonly form = this.formBuilder.nonNullable.group({
    search: [''],
    type: [''],
    active: ['all'],
  });

  readonly filters = signal<LocationFilters>(defaultLocationFilters());
  readonly loading = signal(true);
  readonly items = signal<LocationView[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: LOCATION_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);

  readonly deactivateTarget = signal<LocationView | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly actionLoading = signal(false);

  readonly activeOptions = ACTIVE_OPTIONS;
  readonly typeOptions = LOCATION_TYPES;
  readonly typeLabelKeys = LOCATION_TYPE_LABEL_KEYS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.search !== '' ||
      filters.type !== '' ||
      filters.active !== 'all' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'code',
      header: this.i18n.translate('admin.locations.columns.code'),
    },
    {
      key: 'name',
      header: this.i18n.translate('admin.locations.columns.name'),
    },
    {
      key: 'type',
      header: this.i18n.translate('admin.locations.columns.type'),
    },
    {
      key: 'parent',
      header: this.i18n.translate('admin.locations.columns.parent'),
    },
    {
      key: 'active',
      header: this.i18n.translate('admin.locations.columns.active'),
    },
    {
      key: 'counts',
      header: this.i18n.translate('admin.locations.columns.counts'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('admin.locations.columns.actions'),
      align: 'end',
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('admin.locations.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('admin.locations.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('admin.locations.empty.filtered')
      : this.i18n.translate('admin.locations.empty.none'),
  );

  readonly deactivateMessage = computed(() => {
    const target = this.deactivateTarget();
    return target === null
      ? ''
      : this.i18n.translate('admin.locations.deactivate.confirm', {
          name: target.name,
          code: target.code,
        });
  });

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
    this.navigateTo({
      search: value.search.trim(),
      type: isLocationType(value.type) ? value.type : '',
      active: isLocationActiveFilter(value.active) ? value.active : 'all',
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({ search: '', type: '', active: 'all' });
    this.navigateTo(defaultLocationFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  activeLabelKey(active: boolean): TranslationKey {
    return ACTIVE_LABEL_KEYS[active ? 'true' : 'false'];
  }

  typeLabelKey(type: LocationType): TranslationKey {
    return LOCATION_TYPE_LABEL_KEYS[type];
  }

  parentLabel(location: LocationView): string {
    return location.parent === null
      ? this.i18n.translate('admin.locations.noParent')
      : `${location.parent.name} (${location.parent.code})`;
  }

  countsLabel(location: LocationView): string {
    return this.i18n.translate('admin.locations.countsValue', {
      extinguishers: location.counts.extinguishers,
      children: location.counts.children,
    });
  }

  /** El servidor rechaza desactivar con extintores; no se ofrece el intento. */
  hasAssets(location: LocationView): boolean {
    return location.counts.extinguishers > 0;
  }

  canDeactivate(location: LocationView): boolean {
    return (
      this.canManage() && location.active && !this.hasAssets(location)
    );
  }

  openDeactivate(location: LocationView): void {
    if (!this.canDeactivate(location) || this.actionLoading()) {
      return;
    }
    this.actionError.set(null);
    this.deactivateTarget.set(location);
  }

  cancelDeactivate(): void {
    this.deactivateTarget.set(null);
  }

  confirmDeactivate(): void {
    const target = this.deactivateTarget();
    if (target === null || this.actionLoading()) {
      return;
    }
    this.actionLoading.set(true);
    this.actionError.set(null);
    this.api.deactivate(target.id).subscribe({
      next: () => {
        this.actionLoading.set(false);
        this.deactivateTarget.set(null);
        this.load(this.filters());
      },
      error: (error: unknown) => {
        this.actionLoading.set(false);
        this.deactivateTarget.set(null);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  private navigateTo(filters: LocationFilters): void {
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

  private load(filters: LocationFilters): void {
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
        this.errorMessage.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private patchForm(filters: LocationFilters): void {
    this.form.setValue(
      { search: filters.search, type: filters.type, active: filters.active },
      { emitEvent: false },
    );
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
