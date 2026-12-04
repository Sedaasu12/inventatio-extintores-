import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  ActivatedRoute,
  ParamMap,
  Router,
  RouterLink,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClientError } from '../../../../core/api/api-error';
import { TranslationKey } from '../../../../core/i18n/es-PE';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TPipe } from '../../../../core/i18n/t.pipe';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../../shared/components/data-table/data-table';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination';
import { StatusChipComponent } from '../../../../shared/components/status-chip/status-chip';
import { ListMeta } from '../../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../../admin-nav/admin-nav';
import { CatalogsApi } from '../catalogs.api';
import { CatalogsNavComponent } from '../catalogs-nav/catalogs-nav';
import {
  CATALOG_PAGE_SIZE,
  CatalogActiveFilter,
  EXTERNAL_PARTY_TYPE_LABEL_KEYS,
  EXTERNAL_PARTY_TYPES,
  ExternalPartyFilters,
  ExternalPartyType,
  ExternalPartyView,
  defaultPartyFilters,
  isCatalogActiveFilter,
  isExternalPartyType,
} from '../catalogs.models';

const ACTIVE_OPTIONS: readonly {
  value: CatalogActiveFilter;
  labelKey: TranslationKey;
}[] = [
  { value: 'all', labelKey: 'admin.catalog.active.all' },
  { value: 'true', labelKey: 'admin.catalog.active.true' },
  { value: 'false', labelKey: 'admin.catalog.active.false' },
];

const ACTIVE_LABEL_KEYS: Record<CatalogActiveFilter, TranslationKey> = {
  all: 'admin.catalog.active.all',
  true: 'admin.catalog.active.true',
  false: 'admin.catalog.active.false',
};

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): ExternalPartyFilters {
  const activeValue = params.get('active') ?? 'all';
  const typeValue = params.get('partyType') ?? '';
  return {
    search: params.get('search') ?? '',
    active: isCatalogActiveFilter(activeValue) ? activeValue : 'all',
    partyType: isExternalPartyType(typeValue) ? typeValue : '',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: ExternalPartyFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.search !== '') {
    params['search'] = filters.search;
  }
  if (filters.active !== 'all') {
    params['active'] = filters.active;
  }
  if (filters.partyType !== '') {
    params['partyType'] = filters.partyType;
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
 * Administración de contrapartes externas (proveedores, talleres y otros).
 * Desactivar no borra el historial: las órdenes y extintores existentes
 * conservan la referencia y el formulario de mantenimiento solo ofrece activas.
 */
@Component({
  selector: 'app-external-parties-list-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AdminNavComponent,
    CatalogsNavComponent,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    StatusChipComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './external-parties-list-page.html',
  styleUrls: ['../../admin-page.scss', '../catalogs-page.scss'],
})
export class ExternalPartiesListPage {
  private readonly api = inject(CatalogsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canManage = computed(() => this.permissions.has('catalogs.manage'));

  readonly form = this.formBuilder.nonNullable.group({
    search: [''],
    active: ['all'],
    partyType: [''],
  });

  readonly filters = signal<ExternalPartyFilters>(defaultPartyFilters());
  readonly loading = signal(true);
  readonly items = signal<ExternalPartyView[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: CATALOG_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);

  readonly deactivateTarget = signal<ExternalPartyView | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly actionBusyId = signal<string | null>(null);

  readonly activeOptions = ACTIVE_OPTIONS;
  readonly partyTypes = EXTERNAL_PARTY_TYPES;
  readonly partyTypeKeys = EXTERNAL_PARTY_TYPE_LABEL_KEYS;

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.search !== '' ||
      filters.active !== 'all' ||
      filters.partyType !== '' ||
      filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'code',
      header: this.i18n.translate('admin.catalogParties.columns.code'),
    },
    {
      key: 'name',
      header: this.i18n.translate('admin.catalogParties.columns.name'),
    },
    {
      key: 'partyType',
      header: this.i18n.translate('admin.catalogParties.columns.partyType'),
    },
    {
      key: 'contact',
      header: this.i18n.translate('admin.catalogParties.columns.contact'),
    },
    {
      key: 'uses',
      header: this.i18n.translate('admin.catalogParties.columns.uses'),
    },
    {
      key: 'active',
      header: this.i18n.translate('admin.catalogParties.columns.active'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('admin.catalogParties.columns.actions'),
      align: 'end',
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('admin.catalogParties.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('admin.catalogParties.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('admin.catalogParties.empty.filtered')
      : this.i18n.translate('admin.catalogParties.empty.none'),
  );

  readonly deactivateMessage = computed(() => {
    const target = this.deactivateTarget();
    return target === null
      ? ''
      : this.i18n.translate('admin.catalogParties.deactivate.confirm', {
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
      active: isCatalogActiveFilter(value.active) ? value.active : 'all',
      partyType: isExternalPartyType(value.partyType) ? value.partyType : '',
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({ search: '', active: 'all', partyType: '' });
    this.navigateTo(defaultPartyFilters());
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

  partyTypeLabelKey(type: ExternalPartyType): TranslationKey {
    return EXTERNAL_PARTY_TYPE_LABEL_KEYS[type];
  }

  contactLabel(party: ExternalPartyView): string {
    return party.contactName ?? this.i18n.translate('admin.catalogParties.noContact');
  }

  usesLabel(party: ExternalPartyView): string {
    return this.i18n.translate('admin.catalogParties.usesValue', {
      extinguishers: party.extinguisherCount,
      orders: party.maintenanceOrderCount,
    });
  }

  openDeactivate(party: ExternalPartyView): void {
    if (!this.canManage() || !party.active || this.actionBusyId() !== null) {
      return;
    }
    this.actionError.set(null);
    this.deactivateTarget.set(party);
  }

  cancelDeactivate(): void {
    this.deactivateTarget.set(null);
  }

  confirmDeactivate(): void {
    const target = this.deactivateTarget();
    if (target === null || this.actionBusyId() !== null) {
      return;
    }
    this.runAction(target.id, false, () => this.deactivateTarget.set(null));
  }

  reactivate(party: ExternalPartyView): void {
    if (!this.canManage() || party.active || this.actionBusyId() !== null) {
      return;
    }
    this.actionError.set(null);
    this.runAction(party.id, true, () => undefined);
  }

  isBusy(party: ExternalPartyView): boolean {
    return this.actionBusyId() === party.id;
  }

  private runAction(
    id: string,
    active: boolean,
    onSuccess: () => void,
  ): void {
    this.actionBusyId.set(id);
    this.actionError.set(null);
    this.api.updateParty(id, { active }).subscribe({
      next: () => {
        this.actionBusyId.set(null);
        onSuccess();
        this.load(this.filters());
      },
      error: (error: unknown) => {
        this.actionBusyId.set(null);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  private navigateTo(filters: ExternalPartyFilters): void {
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

  private load(filters: ExternalPartyFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listParties(filters).subscribe({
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

  private patchForm(filters: ExternalPartyFilters): void {
    this.form.setValue(
      {
        search: filters.search,
        active: filters.active,
        partyType: filters.partyType,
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
