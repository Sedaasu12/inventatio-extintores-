import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminApi } from '../admin.api';
import {
  RoleView,
  UserFilters,
  UserListResponse,
  UserView,
} from '../admin.models';
import { UsersListPage } from './users-list-page';

const SELF: UserView = {
  id: 'user-1',
  email: 'admin@site.local',
  fullName: 'Ana Admin',
  active: true,
  mustChangePassword: false,
  lastLoginAt: '2026-12-01T10:00:00.000Z',
  deactivatedAt: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  roles: ['ADMIN'],
};

const OTHER: UserView = {
  id: 'user-2',
  email: 'consulta@site.local',
  fullName: 'Carla Consulta',
  active: false,
  mustChangePassword: true,
  lastLoginAt: null,
  deactivatedAt: '2026-11-20T10:00:00.000Z',
  createdAt: '2026-02-01T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  roles: ['CONSULTA'],
};

const LIST_RESPONSE: UserListResponse = {
  data: [SELF, OTHER],
  meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};

const ROLES: RoleView[] = [
  {
    id: 'role-1',
    code: 'ADMIN',
    name: 'Administrador',
    description: null,
    isSystem: true,
    permissions: ['users.read', 'users.manage', 'roles.manage'],
  },
  {
    id: 'role-2',
    code: 'CONSULTA',
    name: 'Consulta',
    description: null,
    isSystem: true,
    permissions: ['extinguishers.read'],
  },
];

class AdminApiStub {
  listUsers = vi.fn<(filters: UserFilters) => Observable<UserListResponse>>();
  listRoles = vi.fn<() => Observable<RoleView[]>>();
  deactivateUser = vi.fn<(id: string) => Observable<void>>();
  resetUserPassword = vi.fn();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['users.read', 'users.manage', 'roles.manage'],
): {
  fixture: ComponentFixture<UsersListPage>;
  page: UsersListPage;
  api: AdminApiStub;
  router: Router;
} {
  const api = new AdminApiStub();
  api.listUsers.mockReturnValue(of(LIST_RESPONSE));
  api.listRoles.mockReturnValue(of(ROLES));
  api.deactivateUser.mockReturnValue(of(undefined));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [UsersListPage],
    providers: [
      provideRouter([]),
      { provide: AdminApi, useValue: api },
      {
        provide: AuthService,
        useValue: { user: () => ({ id: 'user-1' }) },
      },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(UsersListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<UsersListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('UsersListPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it('lee los filtros de la URL y lista los usuarios', () => {
    const { fixture, api } = setup({ active: 'false', role: 'CONSULTA', page: '2' });

    expect(api.listUsers).toHaveBeenCalledWith({
      active: 'false',
      role: 'CONSULTA',
      page: 2,
    });

    const content = text(fixture);
    expect(content).toContain('admin@site.local');
    expect(content).toContain('Carla Consulta');
    expect(content).toContain('Mostrando 2 de 2 usuarios.');
    expect(content).toContain('Nunca');
  });

  it('aplica el formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({ active: 'true', role: 'ADMIN' });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { active: 'true', role: 'ADMIN' },
      }),
    );
  });

  it('no permite desactivar al propio usuario', () => {
    const { page, api } = setup();

    page.openDeactivate(SELF);
    expect(page.deactivateTarget()).toBeNull();

    page.openDeactivate(OTHER);
    expect(page.deactivateTarget()?.id).toBe('user-2');

    page.confirmDeactivate();
    expect(api.deactivateUser).toHaveBeenCalledWith('user-2');
    expect(page.deactivateTarget()).toBeNull();
  });

  it('muestra una sola vez la contraseña restablecida', () => {
    const { fixture, page, api } = setup();
    api.resetUserPassword.mockReturnValue(
      of({ temporaryPassword: 'Temporal#2026Clave' }),
    );

    page.openReset(OTHER);
    page.confirmReset();
    fixture.detectChanges();

    expect(api.resetUserPassword).toHaveBeenCalledWith('user-2', {});
    expect(text(fixture)).toContain('Temporal#2026Clave');
    expect(text(fixture)).toContain('no se volverá a mostrar');
  });

  it('muestra el error del servidor al desactivar', () => {
    const { fixture, page, api } = setup();
    api.deactivateUser.mockReturnValue(
      throwError(
        () => new ApiClientError(409, 'SELF_ADMIN_LOCKOUT', 'Bloqueado'),
      ),
    );

    page.openDeactivate(OTHER);
    page.confirmDeactivate();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'La operación te quitaría la capacidad de administrar usuarios y roles',
    );
  });

  it('oculta las acciones sin el permiso users.manage', () => {
    const { fixture } = setup({}, ['users.read']);
    const host = fixture.nativeElement as HTMLElement;

    expect(text(fixture)).not.toContain('Nuevo usuario');
    expect(host.querySelectorAll('.admin__action-button').length).toBe(0);
    expect(host.querySelectorAll('.admin__action-link').length).toBe(0);
  });
});
