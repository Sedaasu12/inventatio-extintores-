import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';
import { PermissionService } from '../../core/permissions/permission.service';

/**
 * Punto de entrada de administración. Redirige a la primera sección que el
 * usuario puede leer; así los roles con solo catálogos o auditoría no caen en
 * una pantalla sin permiso al abrir «Administración».
 */
@Component({
  selector: 'app-admin-home-page',
  imports: [TPipe],
  template: `
    <section class="admin">
      <p class="admin__loading" role="status">
        {{ 'common.loading' | t }}
      </p>
    </section>
  `,
  styleUrls: ['./admin-page.scss'],
})
export class AdminHomePage implements OnInit {
  private readonly permissions = inject(PermissionService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    void this.router.navigateByUrl(this.target(), { replaceUrl: true });
  }

  private target(): string {
    if (this.permissions.has('users.read')) {
      return '/app/admin/usuarios';
    }
    if (this.permissions.has('locations.read')) {
      return '/app/admin/ubicaciones';
    }
    if (this.permissions.has('catalogs.read')) {
      return '/app/admin/catalogos/tipos';
    }
    if (this.permissions.has('audit.read')) {
      return '/app/admin/auditoria';
    }
    if (this.permissions.has('alerts.settings')) {
      return '/app/admin/notificaciones';
    }
    return '/app/sin-permiso';
  }
}
