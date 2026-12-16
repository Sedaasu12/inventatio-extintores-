import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { PermissionService } from '../../core/permissions/permission.service';
import { AdminHomePage } from './admin-home-page';

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(allowed: string[]): {
  navigateByUrl: ReturnType<typeof vi.fn>;
} {
  const navigateByUrl = vi.fn().mockResolvedValue(true);

  TestBed.configureTestingModule({
    imports: [AdminHomePage],
    providers: [
      { provide: Router, useValue: { navigateByUrl } },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
    ],
  });

  const fixture = TestBed.createComponent(AdminHomePage);
  fixture.detectChanges();

  return { navigateByUrl };
}

describe('AdminHomePage', () => {
  it('prioriza usuarios cuando el rol puede leerlos', () => {
    const { navigateByUrl } = setup([
      'users.read',
      'locations.read',
      'catalogs.read',
      'audit.read',
    ]);

    expect(navigateByUrl).toHaveBeenCalledWith('/app/admin/usuarios', {
      replaceUrl: true,
    });
  });

  it('entra a ubicaciones si no puede leer usuarios', () => {
    const { navigateByUrl } = setup(['locations.read', 'catalogs.read']);

    expect(navigateByUrl).toHaveBeenCalledWith('/app/admin/ubicaciones', {
      replaceUrl: true,
    });
  });

  it('entra a catálogos si solo puede leer catálogos', () => {
    const { navigateByUrl } = setup(['catalogs.read', 'audit.read']);

    expect(navigateByUrl).toHaveBeenCalledWith(
      '/app/admin/catalogos/tipos',
      { replaceUrl: true },
    );
  });

  it('entra a auditoría si solo puede leerla', () => {
    const { navigateByUrl } = setup(['audit.read']);

    expect(navigateByUrl).toHaveBeenCalledWith('/app/admin/auditoria', {
      replaceUrl: true,
    });
  });

  it('entra a notificaciones si solo puede configurarlas', () => {
    const { navigateByUrl } = setup(['alerts.settings']);

    expect(navigateByUrl).toHaveBeenCalledWith('/app/admin/notificaciones', {
      replaceUrl: true,
    });
  });

  it('cae en sin permiso cuando no tiene ninguna lectura administrativa', () => {
    const { navigateByUrl } = setup([]);

    expect(navigateByUrl).toHaveBeenCalledWith('/app/sin-permiso', {
      replaceUrl: true,
    });
  });
});
