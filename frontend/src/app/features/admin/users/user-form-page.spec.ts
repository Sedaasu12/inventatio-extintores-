import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminApi } from '../admin.api';
import {
  CreateUserPayload,
  CreateUserResponse,
  RoleView,
  UpdateUserPayload,
  UserView,
} from '../admin.models';
import { UserFormPage } from './user-form-page';

const ROLES: RoleView[] = [
  {
    id: 'role-1',
    code: 'ADMIN',
    name: 'Administrador',
    description: null,
    isSystem: true,
    permissions: ['users.manage'],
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

const ADMIN_USER: UserView = {
  id: 'user-1',
  email: 'admin@site.local',
  fullName: 'Ana Admin',
  active: true,
  mustChangePassword: false,
  lastLoginAt: null,
  deactivatedAt: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  roles: ['ADMIN'],
};

class AdminApiStub {
  listRoles = vi.fn<() => Observable<RoleView[]>>();
  createUser = vi.fn<(payload: CreateUserPayload) => Observable<CreateUserResponse>>();
  updateUser = vi.fn<
    (id: string, payload: UpdateUserPayload) => Observable<UserView>
  >();
  getUser = vi.fn<(id: string) => Observable<UserView>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  mode: 'create' | 'edit',
  id = '',
  allowed: string[] = ['users.read', 'users.manage'],
): {
  fixture: ComponentFixture<UserFormPage>;
  page: UserFormPage;
  api: AdminApiStub;
} {
  const api = new AdminApiStub();
  api.listRoles.mockReturnValue(of(ROLES));
  api.getUser.mockReturnValue(of(ADMIN_USER));

  const route = {
    snapshot: {
      data: { mode },
      paramMap: {
        get: (key: string) => (key === 'id' ? id : null),
      },
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [UserFormPage],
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

  const fixture = TestBed.createComponent(UserFormPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<UserFormPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('UserFormPage', () => {
  it('crea un usuario sin contraseña y muestra la temporal una sola vez', () => {
    const { fixture, page, api } = setup('create');
    api.createUser.mockReturnValue(
      of({
        user: { ...ADMIN_USER, id: 'user-9', email: 'nuevo@site.local' },
        temporaryPassword: 'Temporal#2026Clave',
      }),
    );

    page.form.setValue({
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      password: '',
    });
    page.toggleRole('CONSULTA', true);
    page.submit();
    fixture.detectChanges();

    expect(api.createUser).toHaveBeenCalledWith({
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      roleCodes: ['CONSULTA'],
    });
    expect(text(fixture)).toContain('Usuario creado');
    expect(text(fixture)).toContain('Temporal#2026Clave');
  });

  it('envía la contraseña escrita y no muestra una temporal', () => {
    const { fixture, page, api } = setup('create');
    api.createUser.mockReturnValue(
      of({
        user: { ...ADMIN_USER, id: 'user-9', email: 'nuevo@site.local' },
      }),
    );

    page.form.setValue({
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      password: 'ClaveSegura#2026',
    });
    page.submit();
    fixture.detectChanges();

    expect(api.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ password: 'ClaveSegura#2026' }),
    );
    expect(text(fixture)).toContain(
      'Se usó la contraseña que escribiste',
    );
  });

  it('valida la longitud de la contraseña antes de enviar', () => {
    const { page, api } = setup('create');

    page.form.setValue({
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      password: 'corta',
    });
    page.submit();

    expect(api.createUser).not.toHaveBeenCalled();
    expect(page.showError('password')).toBe(true);
  });

  it('en edición propia bloquea los roles y no los envía', () => {
    const { fixture, page, api } = setup('edit', 'user-1');
    api.updateUser.mockReturnValue(of(ADMIN_USER));

    expect(page.isSelf()).toBe(true);
    expect(page.rolesLocked()).toBe(true);

    const roleInputs = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'fieldset input[type="checkbox"]',
      ),
    ) as HTMLInputElement[];
    expect(roleInputs.every((input) => input.disabled)).toBe(true);

    page.form.controls.fullName.setValue('Ana Administradora');
    page.submit();

    expect(api.updateUser).toHaveBeenCalledWith('user-1', {
      fullName: 'Ana Administradora',
    });
  });

  it('en edición de otro usuario envía los roles seleccionados', () => {
    const { page, api } = setup('edit', 'user-2');
    api.getUser.mockReturnValue(of({ ...ADMIN_USER, id: 'user-2' }));
    api.updateUser.mockReturnValue(of(ADMIN_USER));

    page.toggleRole('CONSULTA', true);
    page.toggleRole('ADMIN', false);
    page.form.controls.fullName.setValue('Carla Consulta');
    page.submit();

    expect(api.updateUser).toHaveBeenCalledWith('user-2', {
      fullName: 'Carla Consulta',
      roleCodes: ['CONSULTA'],
    });
  });

  it('no envía el formulario sin el permiso de administración', () => {
    const { page, api } = setup('create', '', ['users.read']);

    page.form.setValue({
      email: 'nuevo@site.local',
      fullName: 'Nuevo Usuario',
      password: '',
    });
    page.submit();

    expect(api.createUser).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor al crear', () => {
    const { fixture, page, api } = setup('create');
    api.createUser.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'Ya existe un usuario con ese correo.',
          ),
      ),
    );

    page.form.setValue({
      email: 'admin@site.local',
      fullName: 'Otra Persona',
      password: '',
    });
    page.submit();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Ya existe un usuario con ese correo.');
  });
});
