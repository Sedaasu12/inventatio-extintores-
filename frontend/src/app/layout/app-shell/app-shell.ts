import {
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationKey } from '../../core/i18n/es-PE';
import { TPipe } from '../../core/i18n/t.pipe';
import { OfflineStoreService } from '../../core/offline/offline-store.service';
import { PermissionService } from '../../core/permissions/permission.service';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog';

interface NavItem {
  labelKey: TranslationKey;
  path: string;
  permission: string | readonly string[];
  exact: boolean;
}

function hasPermission(
  permissions: PermissionService,
  permission: string | readonly string[],
): boolean {
  return typeof permission === 'string'
    ? permissions.has(permission)
    : permission.some((code) => permissions.has(code));
}

/**
 * Solo se listan secciones implementadas. Las fases 9 y 10 añaden el resto
 * con su permiso correspondiente.
 */
const NAV_ITEMS: readonly NavItem[] = [
  {
    labelKey: 'nav.dashboard',
    path: '/app/inicio',
    permission: 'dashboard.read',
    exact: true,
  },
  {
    labelKey: 'nav.inventory',
    path: '/app/extintores',
    permission: 'extinguishers.read',
    exact: false,
  },
  {
    labelKey: 'nav.movements',
    path: '/app/movimientos',
    permission: 'movements.read',
    exact: false,
  },
  {
    labelKey: 'nav.maintenance',
    path: '/app/mantenimiento',
    permission: 'maintenance.read',
    exact: false,
  },
  {
    labelKey: 'nav.inspections',
    path: '/app/inspecciones',
    permission: 'inspections.read',
    exact: false,
  },
  {
    labelKey: 'nav.alerts',
    path: '/app/alertas',
    permission: 'alerts.read',
    exact: false,
  },
  {
    labelKey: 'nav.sync',
    path: '/app/sincronizacion',
    permission: 'extinguishers.read',
    exact: true,
  },
  {
    labelKey: 'nav.reports',
    path: '/app/reportes',
    permission: 'reports.read',
    exact: false,
  },
  {
    labelKey: 'nav.admin',
    path: '/app/admin',
    permission: [
      'users.read',
      'locations.read',
      'catalogs.read',
      'audit.read',
    ],
    exact: false,
  },
  {
    labelKey: 'nav.scan',
    path: '/app/escanear',
    permission: 'extinguishers.read',
    exact: true,
  },
];

@Component({
  selector: 'app-app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TPipe,
    ConfirmDialogComponent,
  ],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  private readonly authService = inject(AuthService);
  private readonly permissions = inject(PermissionService);
  private readonly offline = inject(OfflineStoreService);
  private readonly router = inject(Router);

  readonly user = this.authService.user;
  readonly menuOpen = signal(false);
  readonly logoutOpen = signal(false);
  readonly logoutChecking = signal(false);
  readonly logoutPending = signal(0);
  readonly logoutMessage = computed<TranslationKey>(() =>
    this.logoutPending() > 0
      ? 'shell.logoutConfirmPending'
      : 'shell.logoutConfirm',
  );
  readonly logoutMessageParams = computed(() => ({
    count: this.logoutPending(),
  }));
  readonly navItems = computed(() =>
    NAV_ITEMS.filter((item) =>
      hasPermission(this.permissions, item.permission),
    ),
  );

  private readonly mainContent =
    viewChild.required<ElementRef<HTMLElement>>('mainContent');

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.menuOpen.set(false);
        this.mainContent().nativeElement.focus();
      });
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  focusMain(event: Event): void {
    event.preventDefault();
    this.mainContent().nativeElement.focus();
  }

  async requestLogout(): Promise<void> {
    if (this.logoutChecking()) {
      return;
    }
    this.logoutChecking.set(true);
    try {
      const userId = this.authService.user()?.id;
      const pending =
        userId === undefined ? 0 : await this.offline.countPending(userId);
      this.logoutPending.set(pending);
      this.logoutOpen.set(true);
    } catch {
      // Si no se puede leer el almacén local, se cierra igualmente con el
      // aviso estándar; la clave y los datos se intentan borrar al confirmar.
      this.logoutPending.set(0);
      this.logoutOpen.set(true);
    } finally {
      this.logoutChecking.set(false);
    }
  }

  async logout(): Promise<void> {
    this.logoutOpen.set(false);
    const userId = this.authService.user()?.id;

    try {
      await firstValueFrom(this.authService.logout());
    } catch {
      // La sesión se limpia localmente aunque falle el servidor.
    }

    if (userId !== undefined) {
      try {
        await this.offline.clearUser(userId);
      } catch {
        // El cierre de sesión no debe bloquearse por el almacenamiento local.
      }
    }

    this.logoutPending.set(0);
    await this.router.navigateByUrl('/login');
  }
}
