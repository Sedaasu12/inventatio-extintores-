import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import {
  ADMIN_PAGE_SIZE,
  CreateUserPayload,
  CreateUserResponse,
  PermissionView,
  ResetPasswordPayload,
  ResetPasswordResponse,
  RoleView,
  UpdateUserPayload,
  UserFilters,
  UserListResponse,
  UserView,
} from './admin.models';

/**
 * Contrato administrativo existente en el backend: usuarios, roles, permisos y
 * auditoría. El cliente solo envía filtros y cargas; las reglas (autobloqueo,
 * roles desconocidos, contraseña temporal) viven en el servidor.
 */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly api = inject(ApiClient);

  listUsers(filters: UserFilters): Observable<UserListResponse> {
    return this.api.get<UserListResponse>('/users', {
      params: {
        active: filters.active === 'all' ? undefined : filters.active,
        role: filters.role === '' ? undefined : filters.role,
        page: filters.page,
        pageSize: ADMIN_PAGE_SIZE,
      },
    });
  }

  getUser(id: string): Observable<UserView> {
    return this.api.get<UserView>(`/users/${id}`);
  }

  createUser(payload: CreateUserPayload): Observable<CreateUserResponse> {
    return this.api.post<CreateUserResponse>('/users', payload);
  }

  updateUser(id: string, payload: UpdateUserPayload): Observable<UserView> {
    return this.api.patch<UserView>(`/users/${id}`, payload);
  }

  deactivateUser(id: string): Observable<void> {
    return this.api.post<void>(`/users/${id}/deactivate`, {});
  }

  resetUserPassword(
    id: string,
    payload: ResetPasswordPayload,
  ): Observable<ResetPasswordResponse> {
    return this.api.post<ResetPasswordResponse>(
      `/users/${id}/reset-password`,
      payload,
    );
  }

  listRoles(): Observable<RoleView[]> {
    return this.api.get<RoleView[]>('/roles');
  }

  listPermissions(): Observable<PermissionView[]> {
    return this.api.get<PermissionView[]>('/permissions');
  }

  replaceRolePermissions(
    roleId: string,
    permissionCodes: readonly string[],
  ): Observable<RoleView | undefined> {
    return this.api.put<RoleView | undefined>(
      `/roles/${roleId}/permissions`,
      { permissionCodes },
    );
  }
}
