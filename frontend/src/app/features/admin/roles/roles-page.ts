import { Component, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { AdminApi } from '../admin.api';
import {
  ADMINISTRATION_PERMISSIONS,
  PermissionView,
  RoleView,
  permissionGroups,
} from '../admin.models';

/**
 * Matriz de permisos por rol. El código y el nombre no se editan en el MVP; el
 * backend reemplaza el conjunto completo y audita el cambio. Si el rol es del
 * propio usuario, no se permite quitarle los permisos de administración.
 */
@Component({
  selector: 'app-roles-page',
  imports: [TPipe, AdminNavComponent],
  templateUrl: './roles-page.html',
  styleUrls: ['../admin-page.scss'],
})
export class RolesPage {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);

  readonly canManage = computed(() => this.permissions.has('roles.manage'));

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly roles = signal<RoleView[]>([]);
  readonly permissionsList = signal<PermissionView[]>([]);
  readonly selections = signal<Record<string, string[]>>({});
  readonly savingRoleId = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly savedRoleId = signal<string | null>(null);

  readonly groups = computed(() => permissionGroups(this.permissionsList()));

  readonly currentUserRoles = computed(
    () => new Set(this.auth.user()?.roles ?? []),
  );

  readonly currentUserPermissions = computed(
    () => new Set(this.auth.user()?.permissions ?? []),
  );

  constructor() {
    this.load();
  }

  resourceLabel(resource: string): string {
    const key = `admin.permissionResource.${resource}`;
    return this.i18n.has(key)
      ? this.i18n.translate(key as TranslationKey)
      : resource;
  }

  selectionFor(role: RoleView): string[] {
    return this.selections()[role.id] ?? role.permissions;
  }

  isSelected(role: RoleView, code: string): boolean {
    return this.selectionFor(role).includes(code);
  }

  isDirty(role: RoleView): boolean {
    return (
      [...this.selectionFor(role)].sort().join('|') !==
      [...role.permissions].sort().join('|')
    );
  }

  isSaving(role: RoleView): boolean {
    return this.savingRoleId() === role.id;
  }

  isSaved(role: RoleView): boolean {
    return this.savedRoleId() === role.id;
  }

  /** El backend rechazaría este cambio: el actor perdería la administración. */
  losesOwnAdministration(role: RoleView): boolean {
    if (!this.currentUserRoles().has(role.code)) {
      return false;
    }
    const projected = new Set<string>();
    for (const item of this.roles()) {
      const codes =
        item.id === role.id ? this.selectionFor(role) : item.permissions;
      for (const code of codes) {
        projected.add(code);
      }
    }
    return ADMINISTRATION_PERMISSIONS.some(
      (permission) =>
        this.currentUserPermissions().has(permission) &&
        !projected.has(permission),
    );
  }

  canSave(role: RoleView): boolean {
    return (
      this.canManage() &&
      this.isDirty(role) &&
      !this.isSaving(role) &&
      !this.losesOwnAdministration(role)
    );
  }

  permissionCount(role: RoleView): number {
    return this.selectionFor(role).length;
  }

  toggle(role: RoleView, code: string, checked: boolean): void {
    if (!this.canManage() || this.isSaving(role)) {
      return;
    }
    const current = this.selectionFor(role);
    const next = checked
      ? [...new Set([...current, code])].sort()
      : current.filter((item) => item !== code);
    this.selections.update((state) => ({ ...state, [role.id]: next }));
    this.savedRoleId.set(null);
    this.saveError.set(null);
  }

  reset(role: RoleView): void {
    this.selections.update((state) => {
      const next = { ...state };
      delete next[role.id];
      return next;
    });
    this.savedRoleId.set(null);
    this.saveError.set(null);
  }

  save(role: RoleView): void {
    if (!this.canSave(role)) {
      return;
    }
    this.savingRoleId.set(role.id);
    this.saveError.set(null);
    this.savedRoleId.set(null);

    this.api
      .replaceRolePermissions(role.id, this.selectionFor(role))
      .subscribe({
        next: () => {
          const updated = [...this.selectionFor(role)].sort();
          this.roles.update((roles) =>
            roles.map((item) =>
              item.id === role.id ? { ...item, permissions: updated } : item,
            ),
          );
          this.selections.update((state) => {
            const next = { ...state };
            delete next[role.id];
            return next;
          });
          this.savingRoleId.set(null);
          this.savedRoleId.set(role.id);
        },
        error: (error: unknown) => {
          this.savingRoleId.set(null);
          this.saveError.set(this.errorText(error));
        },
      });
  }

  retry(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.selections.set({});
    forkJoin({
      roles: this.api.listRoles(),
      permissions: this.api.listPermissions(),
    }).subscribe({
      next: ({ roles, permissions }) => {
        this.roles.set(roles);
        this.permissionsList.set(permissions);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.errorMessage.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
