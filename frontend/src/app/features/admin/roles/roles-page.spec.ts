import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminApi } from '../admin.api';
import { PermissionView, RoleView } from '../admin.models';
import { RolesPage } from './roles-page';

const ROLES: RoleView[] = [
  {
    id: 'role-1',
    code: 'ADMIN',
    name: 'Administrador',
    description: 'Acceso completo',
    isSystem: true,
    permissions: ['roles.manage', 'users.manage', 'users.read'],
  },
  {
    id: 'role-2',
    code: 'CONSULTA',
    name: 'Consulta',
    description: null,
    isSystem: true,
    permissions: ['users.read'],
  },
];

const PERMISSIONS: PermissionView[] = [
  { id: 'p1', code: 'users.read', description: 'Ver usuarios' },
  { id: 'p2', code: 'users.manage', description: 'Administrar usuarios' },
  { id: 'p3', code: 'roles.manage', description: 'Administrar roles' },
  { id: 'p4', code: 'alerts.read', description: 'Ver alertas' },
];

class AdminApiStub {
  listRoles = vi.fn<() => Observable<RoleView[]>>();
  listPermissions = vi.fn<() => Observable<PermissionView[]>>();
  replaceRolePermissions = vi.fn();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  allowed: string[] = ['users.read', 'roles.manage'],
): {
  fixture: ComponentFixture<RolesPage>;
  page: RolesPage;
  api: AdminApiStub;
} {
  const api = new AdminApiStub();
  api.listRoles.mockReturnValue(of(ROLES));
  api.listPermissions.mockReturnValue(of(PERMISSIONS));

  TestBed.configureTestingModule({
    imports: [RolesPage],
    providers: [
      provideRouter([]),
      { provide: AdminApi, useValue: api },
      {
        provide: AuthService,
        useValue: {
          user: () => ({
            id: 'user-1',
            roles: ['ADMIN'],
            permissions: ['users.read', 'users.manage', 'roles.manage'],
          }),
        },
      },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
    ],
  });

  const fixture = TestBed.createComponent(RolesPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<RolesPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('RolesPage', () => {
  it('agrupa permisos por recurso y muestra los roles', () => {
    const { fixture, page } = setup();

    expect(page.groups().map((group) => group.resource)).toEqual([
      'alerts',
      'roles',
      'users',
    ]);
    expect(text(fixture)).toContain('Administrador');
    expect(text(fixture)).toContain('Ver usuarios');
    expect(text(fixture)).toContain('3 permisos');
  });

  it('solo habilita el guardado cuando hay cambios', () => {
    const { page } = setup();
    const adminRole = page.roles()[0]!;

    expect(page.isDirty(adminRole)).toBe(false);
    expect(page.canSave(adminRole)).toBe(false);

    page.toggle(adminRole, 'alerts.read', true);

    expect(page.isDirty(adminRole)).toBe(true);
    expect(page.canSave(adminRole)).toBe(true);
  });

  it('guarda el conjunto completo de permisos y confirma el cambio', () => {
    const { fixture, page, api } = setup();
    const consulta = page.roles()[1]!;
    api.replaceRolePermissions.mockReturnValue(
      of({ ...consulta, permissions: ['alerts.read', 'users.read'] }),
    );

    page.toggle(consulta, 'alerts.read', true);
    page.save(consulta);
    fixture.detectChanges();

    expect(api.replaceRolePermissions).toHaveBeenCalledWith('role-2', [
      'alerts.read',
      'users.read',
    ]);
    expect(page.isDirty(consulta)).toBe(false);
    expect(text(fixture)).toContain('Permisos actualizados.');
  });

  it('impide quitarse los permisos de administración', () => {
    const { page } = setup();
    const adminRole = page.roles()[0]!;

    page.toggle(adminRole, 'users.manage', false);

    expect(page.losesOwnAdministration(adminRole)).toBe(true);
    expect(page.canSave(adminRole)).toBe(false);
  });

  it('revierte la selección al descartar los cambios', () => {
    const { page } = setup();
    const consulta = page.roles()[1]!;

    page.toggle(consulta, 'alerts.read', true);
    page.reset(consulta);

    expect(page.isDirty(consulta)).toBe(false);
    expect(page.selectionFor(consulta)).toEqual(['users.read']);
  });

  it('deja la matriz en solo lectura sin roles.manage', () => {
    const { fixture } = setup(['users.read']);
    const checkboxes = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'input[type="checkbox"]',
      ),
    ) as HTMLInputElement[];

    expect(checkboxes.length).toBeGreaterThan(0);
    expect(checkboxes.every((input) => input.disabled)).toBe(true);
    expect(text(fixture)).not.toContain('Guardar permisos');
  });

  it('muestra el error de carga y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.listRoles.mockReturnValue(
      throwError(
        () => new ApiClientError(500, 'INTERNAL_ERROR', 'Fallo interno'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El servidor no pudo completar la operación',
    );
  });
});
