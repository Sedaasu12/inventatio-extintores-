import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';

interface AdminNavItem {
  path: string;
  labelKey: TranslationKey;
  permission: string;
}

const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    path: '/app/admin/usuarios',
    labelKey: 'admin.nav.users',
    permission: 'users.read',
  },
  {
    path: '/app/admin/roles',
    labelKey: 'admin.nav.roles',
    permission: 'users.read',
  },
  {
    path: '/app/admin/ubicaciones',
    labelKey: 'admin.nav.locations',
    permission: 'locations.read',
  },
  {
    path: '/app/admin/catalogos',
    labelKey: 'admin.nav.catalogs',
    permission: 'catalogs.read',
  },
  {
    path: '/app/admin/auditoria',
    labelKey: 'admin.nav.audit',
    permission: 'audit.read',
  },
  {
    path: '/app/admin/notificaciones',
    labelKey: 'admin.nav.notifications',
    permission: 'alerts.settings',
  },
];

/**
 * Navegación común de administración. Solo muestra secciones ya implementadas
 * para las que el usuario tiene lectura; no crea enlaces muertos.
 */
@Component({
  selector: 'app-admin-nav',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="admin__tabs" [attr.aria-label]="'admin.nav.label' | t">
      @for (item of items(); track item.path) {
        <a
          class="admin__tab"
          [routerLink]="item.path"
          routerLinkActive="admin__tab--active"
          [routerLinkActiveOptions]="{ exact: false }"
        >
          {{ item.labelKey | t }}
        </a>
      }
    </nav>
  `,
})
export class AdminNavComponent {
  private readonly permissions = inject(PermissionService);

  readonly items = computed(() =>
    ADMIN_NAV_ITEMS.filter((item) => this.permissions.has(item.permission)),
  );
}
