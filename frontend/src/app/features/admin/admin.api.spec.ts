import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { AdminApi } from './admin.api';
import { defaultUserFilters, permissionGroups } from './admin.models';

interface ApiStub {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
}

function setup(): { service: AdminApi; api: ApiStub } {
  const api: ApiStub = {
    get: vi.fn(() => of({})),
    post: vi.fn(() => of({})),
    patch: vi.fn(() => of({})),
    put: vi.fn(() => of({})),
  };
  TestBed.configureTestingModule({
    providers: [AdminApi, { provide: ApiClient, useValue: api }],
  });
  return { service: TestBed.inject(AdminApi), api };
}

function subscribe(observable: Observable<unknown>): void {
  observable.subscribe();
}

describe('AdminApi', () => {
  it('lista usuarios con filtros de servidor y paginación', () => {
    const { service, api } = setup();

    subscribe(service.listUsers({ active: 'true', role: 'ADMIN', page: 2 }));

    expect(api.get).toHaveBeenCalledWith('/users', {
      params: { active: 'true', role: 'ADMIN', page: 2, pageSize: 20 },
    });
  });

  it('omite los filtros vacíos del listado', () => {
    const { service, api } = setup();

    subscribe(service.listUsers(defaultUserFilters()));

    expect(api.get).toHaveBeenCalledWith('/users', {
      params: { active: undefined, role: undefined, page: 1, pageSize: 20 },
    });
  });

  it('crea un usuario con roles y contraseña opcional', () => {
    const { service, api } = setup();

    subscribe(
      service.createUser({
        email: 'nuevo@site.local',
        fullName: 'Nuevo Usuario',
        roleCodes: ['CONSULTA'],
      }),
    );

    expect(api.post).toHaveBeenCalledWith('/users', {
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      roleCodes: ['CONSULTA'],
    });
  });

  it('desactiva, restablece la contraseña y edita roles de un usuario', () => {
    const { service, api } = setup();

    subscribe(service.deactivateUser('user-1'));
    subscribe(service.resetUserPassword('user-1', {}));
    subscribe(service.updateUser('user-1', { roleCodes: ['ADMIN'] }));

    expect(api.post).toHaveBeenCalledWith('/users/user-1/deactivate', {});
    expect(api.post).toHaveBeenCalledWith('/users/user-1/reset-password', {});
    expect(api.patch).toHaveBeenCalledWith('/users/user-1', {
      roleCodes: ['ADMIN'],
    });
  });

  it('consulta roles y permisos, y reemplaza los permisos de un rol', () => {
    const { service, api } = setup();

    subscribe(service.listRoles());
    subscribe(service.listPermissions());
    subscribe(service.replaceRolePermissions('role-1', ['users.read']));

    expect(api.get).toHaveBeenCalledWith('/roles');
    expect(api.get).toHaveBeenCalledWith('/permissions');
    expect(api.put).toHaveBeenCalledWith('/roles/role-1/permissions', {
      permissionCodes: ['users.read'],
    });
  });

  it('agrupa los permisos por recurso en orden estable', () => {
    const groups = permissionGroups([
      { id: '1', code: 'users.manage', description: 'Gestionar usuarios' },
      { id: '2', code: 'alerts.read', description: 'Ver alertas' },
      { id: '3', code: 'users.read', description: 'Ver usuarios' },
    ]);

    expect(groups.map((group) => group.resource)).toEqual(['alerts', 'users']);
    expect(groups[1]?.permissions.map((permission) => permission.code)).toEqual(
      ['users.manage', 'users.read'],
    );
  });
});
