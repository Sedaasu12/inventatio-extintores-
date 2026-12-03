/** Tamaño de página del listado administrativo de usuarios. */
export const ADMIN_PAGE_SIZE = 20;

export type UserActiveFilter = 'all' | 'true' | 'false';

export const USER_ACTIVE_FILTERS: readonly UserActiveFilter[] = [
  'all',
  'true',
  'false',
];

export interface UserView {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: string[];
}

export interface UserListResponse {
  data: UserView[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface UserFilters {
  active: UserActiveFilter;
  role: string;
  page: number;
}

export interface RoleView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface PermissionView {
  id: string;
  code: string;
  description: string;
}

export interface CreateUserPayload {
  email: string;
  fullName: string;
  password?: string;
  roleCodes: string[];
}

export interface CreateUserResponse {
  user: UserView;
  temporaryPassword?: string;
}

export interface UpdateUserPayload {
  fullName?: string;
  active?: boolean;
  roleCodes?: string[];
}

export interface ResetPasswordPayload {
  password?: string;
}

export interface ResetPasswordResponse {
  temporaryPassword: string;
}

export function defaultUserFilters(): UserFilters {
  return { active: 'all', role: '', page: 1 };
}

export function isUserActiveFilter(value: string): value is UserActiveFilter {
  return (USER_ACTIVE_FILTERS as readonly string[]).includes(value);
}

/** Permisos que sostienen la administración del sistema (igual que el backend). */
export const ADMINISTRATION_PERMISSIONS = [
  'roles.manage',
  'users.manage',
] as const;

/**
 * Agrupa los permisos por su prefijo (`users`, `locations`, …) para que la
 * pantalla de roles muestre secciones estables y traducibles.
 */
export function permissionGroups(
  permissions: readonly PermissionView[],
): { resource: string; permissions: PermissionView[] }[] {
  const groups = new Map<string, PermissionView[]>();
  for (const permission of permissions) {
    const resource = permission.code.split('.')[0] ?? permission.code;
    const list = groups.get(resource) ?? [];
    list.push(permission);
    groups.set(resource, list);
  }
  return [...groups.entries()]
    .map(([resource, list]) => ({
      resource,
      permissions: [...list].sort((a, b) => a.code.localeCompare(b.code)),
    }))
    .sort((a, b) => a.resource.localeCompare(b.resource));
}
