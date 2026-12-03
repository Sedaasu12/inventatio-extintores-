import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import {
  CreateLocationPayload,
  LocationDetail,
  LocationFilters,
  LocationListResponse,
  LocationTreeResponse,
  UpdateLocationPayload,
  LOCATION_PAGE_SIZE,
} from './locations.models';

/**
 * Contrato administrativo de ubicaciones ya existente en el backend. La
 * jerarquía, la unicidad de nombres, el bloqueo de desactivación y la
 * auditoría se validan en el servidor; el cliente solo envía la intención.
 */
@Injectable({ providedIn: 'root' })
export class LocationsApi {
  private readonly api = inject(ApiClient);

  list(filters: LocationFilters): Observable<LocationListResponse> {
    return this.api.get<LocationListResponse>('/locations', {
      params: {
        search: filters.search === '' ? undefined : filters.search,
        type: filters.type === '' ? undefined : filters.type,
        active: filters.active === 'all' ? undefined : filters.active,
        page: filters.page,
        pageSize: LOCATION_PAGE_SIZE,
      },
    });
  }

  /** Solo sedes activas: son los únicos padres posibles. */
  tree(): Observable<LocationTreeResponse> {
    return this.api.get<LocationTreeResponse>('/locations', {
      params: { tree: true, active: 'true' },
    });
  }

  get(id: string): Observable<LocationDetail> {
    return this.api.get<LocationDetail>(`/locations/${id}`);
  }

  create(payload: CreateLocationPayload): Observable<LocationDetail> {
    return this.api.post<LocationDetail>('/locations', payload);
  }

  update(
    id: string,
    payload: UpdateLocationPayload,
  ): Observable<LocationDetail> {
    return this.api.patch<LocationDetail>(`/locations/${id}`, payload);
  }

  deactivate(id: string): Observable<void> {
    return this.api.post<void>(`/locations/${id}/deactivate`, {});
  }
}
