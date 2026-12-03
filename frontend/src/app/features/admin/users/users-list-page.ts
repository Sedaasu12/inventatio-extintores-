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
import { AuthService } from '../../../core/auth/auth.service';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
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
import { ListMeta } from '../../extinguishers/extinguisher.models';
import { AdminApi } from '../admin.api';
import {
  ADMIN_PAGE_SIZE,
  RoleView,
  UserActiveFilter,
  UserFilters,
  UserView,
  defaultUserFilters,
  isUserActiveFilter,
} from '../admin.models';

const ACTIVE_OPTIONS: readonly {
  value: UserActiveFilter;
  labelKey: TranslationKey;
}[] = [
  { value: 'all', labelKey: 'admin.users.active.all' },
  { value: 'true', labelKey: 'admin.users.active.true' },
  { value: 'false', labelKey: 'admin.users.active.false' },
];

const ACTIVE_LABEL_KEYS: Record<UserActiveFilter, TranslationKey> = {
  all: 'admin.users.active.all',
  true: 'admin.users.active.true',
  false: 'admin.users.active.false',
};

function parsePositiveInteger(value: string | null): number {
  if (value === null) {
    return 1;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseFilters(params: ParamMap): UserFilters {
  const activeValue = params.get('active') ?? 'all';
  return {
    active: isUserActiveFilter(activeValue) ? activeValue : 'all',
    role: params.get('role') ?? '',
    page: parsePositiveInteger(params.get('page')),
  };
}

function toQueryParams(filters: UserFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.active !== 'all') {
    params['active'] = filters.active;
  }
  if (filters.role !== '') {
    params['role'] = filters.role;
  }
  if (filters.page > 1) {
    params['page'] = String(filters.page);
  }
  return params;
}

function queryKey(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

/** Contraseña temporal recién generada; se muestra una sola vez. */
interface TemporaryPassword {
  email: string;
  password: string;
}

/**
 * Administración de usuarios. Los filtros, el estado y la página viven en la
 * URL; el servidor filtra y pagina. Las acciones sensibles piden confirmación y
 * el propio usuario no puede desactivarse (el backend también lo rechaza).
 */
@Component({
  selector: 'app-users-list-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    EmptyStateComponent,
    PaginationComponent,
    StatusChipComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './users-list-page.html',
  styleUrls: ['../admin-page.scss'],
})
export class UsersListPage {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly canManage = computed(() => this.permissions.has('users.manage'));
  readonly canManageRoles = computed(() =>
    this.permissions.has('roles.manage'),
  );

  readonly form = this.formBuilder.nonNullable.group({
    active: ['all'],
    role: [''],
  });

  readonly filters = signal<UserFilters>(defaultUserFilters());
  readonly loading = signal(true);
  readonly items = signal<UserView[]>([]);
  readonly meta = signal<ListMeta>({
    page: 1,
    pageSize: ADMIN_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  readonly errorMessage = signal<string | null>(null);
  readonly roles = signal<RoleView[]>([]);
  readonly rolesError = signal<string | null>(null);

  readonly deactivateTarget = signal<UserView | null>(null);
  readonly resetTarget = signal<UserView | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly actionLoading = signal(false);
  readonly temporaryPassword = signal<TemporaryPassword | null>(null);

  readonly activeOptions = ACTIVE_OPTIONS;
  readonly currentUserId = computed(() => this.auth.user()?.id ?? null);

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    return (
      filters.active !== 'all' || filters.role !== '' || filters.page > 1
    );
  });

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'email',
      header: this.i18n.translate('admin.users.columns.email'),
    },
    {
      key: 'fullName',
      header: this.i18n.translate('admin.users.columns.fullName'),
    },
    {
      key: 'roles',
      header: this.i18n.translate('admin.users.columns.roles'),
    },
    {
      key: 'active',
      header: this.i18n.translate('admin.users.columns.active'),
    },
    {
      key: 'lastLoginAt',
      header: this.i18n.translate('admin.users.columns.lastLoginAt'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('admin.users.columns.actions'),
      align: 'end',
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('admin.users.tableCaption'),
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('admin.users.results', {
      count: this.items().length,
      total: this.meta().total,
    }),
  );

  readonly emptyMessage = computed(() =>
    this.hasActiveFilters()
      ? this.i18n.translate('admin.users.empty.filtered')
      : this.i18n.translate('admin.users.empty.none'),
  );

  readonly deactivateMessage = computed(() => {
    const target = this.deactivateTarget();
    return target === null
      ? ''
      : this.i18n.translate('admin.users.deactivate.confirm', {
          email: target.email,
        });
  });

  readonly resetMessage = computed(() => {
    const target = this.resetTarget();
    return target === null
      ? ''
      : this.i18n.translate('admin.users.reset.confirm', {
          email: target.email,
        });
  });

  private requestSequence = 0;

  constructor() {
    this.loadRoles();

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
    const active: UserActiveFilter = isUserActiveFilter(value.active)
      ? value.active
      : 'all';
    this.navigateTo({
      active,
      role: value.role,
      page: 1,
    });
  }

  clearFilters(): void {
    this.form.reset({ active: 'all', role: '' });
    this.navigateTo(defaultUserFilters());
  }

  changePage(page: number): void {
    this.navigateTo({ ...this.filters(), page });
  }

  retry(): void {
    this.load(this.filters());
  }

  isSelf(user: UserView): boolean {
    return user.id === this.currentUserId();
  }

  activeLabelKey(active: boolean): TranslationKey {
    return ACTIVE_LABEL_KEYS[active ? 'true' : 'false'];
  }

  roleNames(user: UserView): string {
    return user.roles.length === 0
      ? this.i18n.translate('admin.users.noRoles')
      : user.roles.join(', ');
  }

  openDeactivate(user: UserView): void {
    if (!this.canManage() || this.isSelf(user) || this.actionLoading()) {
      return;
    }
    this.actionError.set(null);
    this.deactivateTarget.set(user);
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
    this.api.deactivateUser(target.id).subscribe({
      next: () => {
        this.actionLoading.set(false);
        this.deactivateTarget.set(null);
        this.temporaryPassword.set(null);
        this.load(this.filters());
      },
      error: (error: unknown) => {
        this.actionLoading.set(false);
        this.deactivateTarget.set(null);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  openReset(user: UserView): void {
    if (!this.canManage() || this.actionLoading()) {
      return;
    }
    this.actionError.set(null);
    this.resetTarget.set(user);
  }

  cancelReset(): void {
    this.resetTarget.set(null);
  }

  confirmReset(): void {
    const target = this.resetTarget();
    if (target === null || this.actionLoading()) {
      return;
    }
    this.actionLoading.set(true);
    this.actionError.set(null);
    this.api.resetUserPassword(target.id, {}).subscribe({
      next: (response) => {
        this.actionLoading.set(false);
        this.resetTarget.set(null);
        this.temporaryPassword.set({
          email: target.email,
          password: response.temporaryPassword,
        });
      },
      error: (error: unknown) => {
        this.actionLoading.set(false);
        this.resetTarget.set(null);
        this.actionError.set(this.errorText(error));
      },
    });
  }

  dismissTemporaryPassword(): void {
    this.temporaryPassword.set(null);
  }

  private navigateTo(filters: UserFilters): void {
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

  private load(filters: UserFilters): void {
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.listUsers(filters).subscribe({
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

  private loadRoles(): void {
    this.rolesError.set(null);
    this.api.listRoles().subscribe({
      next: (roles) => this.roles.set(roles),
      error: (error: unknown) => this.rolesError.set(this.errorText(error)),
    });
  }

  private patchForm(filters: UserFilters): void {
    this.form.setValue(
      { active: filters.active, role: filters.role },
      { emitEvent: false },
    );
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
