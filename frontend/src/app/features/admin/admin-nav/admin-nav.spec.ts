import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminNavComponent } from './admin-nav';

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(allowed: string[]): AdminNavComponent {
  TestBed.configureTestingModule({
    imports: [AdminNavComponent],
    providers: [
      provideRouter([]),
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
    ],
  });
  const fixture = TestBed.createComponent(AdminNavComponent);
  fixture.detectChanges();
  return fixture.componentInstance;
}

describe('AdminNavComponent', () => {
  it('muestra las secciones permitidas', () => {
    const page = setup(['users.read', 'locations.read']);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
      'admin.nav.locations',
    ]);
  });

  it('oculta ubicaciones sin locations.read', () => {
    const page = setup(['users.read']);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
    ]);
  });

  it('muestra catálogos solo con catalogs.read', () => {
    const page = setup(['users.read', 'catalogs.read']);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
      'admin.nav.catalogs',
    ]);
  });

  it('muestra auditoría solo con audit.read', () => {
    const page = setup(['users.read', 'audit.read']);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
      'admin.nav.audit',
    ]);
  });

  it('muestra notificaciones solo con alerts.settings', () => {
    const page = setup(['users.read', 'alerts.settings']);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
      'admin.nav.notifications',
    ]);
  });

  it('ordena todas las secciones cuando hay permisos completos', () => {
    const page = setup([
      'users.read',
      'locations.read',
      'catalogs.read',
      'audit.read',
      'alerts.settings',
    ]);

    expect(page.items().map((item) => item.labelKey)).toEqual([
      'admin.nav.users',
      'admin.nav.roles',
      'admin.nav.locations',
      'admin.nav.catalogs',
      'admin.nav.audit',
      'admin.nav.notifications',
    ]);
  });

  it('no muestra nada sin permisos de administración', () => {
    const page = setup([]);

    expect(page.items()).toEqual([]);
  });
});
