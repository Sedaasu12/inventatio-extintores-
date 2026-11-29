import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type {
  AdjustMovementPayload,
  CreateMovementPayload,
  Movement,
  MovementFilters,
  MovementListResponse,
  MovementOperationResponse,
  RetireExtinguisherPayload,
} from './movements.models';

/** El backend limita `pageSize` a 100; el historial usa 20 por página. */
export const MOVEMENT_PAGE_SIZE = 20;

/**
 * Acceso al historial y al registro de movimientos. El servidor valida origen,
 * destino, versión y reglas; el cliente solo envía lo que el usuario eligió.
 */
@Injectable({ providedIn: 'root' })
export class MovementsApi {
  private readonly api = inject(ApiClient);

  list(filters: MovementFilters): Observable<MovementListResponse> {
    return this.api.get<MovementListResponse>('/movements', {
      params: this.listParams(filters),
    });
  }

  /** Historial de un activo; el backend aplica los mismos filtros. */
  listByExtinguisher(
    extinguisherId: string,
    filters: MovementFilters,
  ): Observable<MovementListResponse> {
    return this.api.get<MovementListResponse>(
      `/extinguishers/${encodeURIComponent(extinguisherId)}/movements`,
      { params: this.listParams(filters) },
    );
  }

  get(id: string): Observable<Movement> {
    return this.api.get<Movement>(`/movements/${id}`);
  }

  create(
    extinguisherId: string,
    payload: CreateMovementPayload,
    idempotencyKey: string,
  ): Observable<MovementOperationResponse> {
    return this.api.post<MovementOperationResponse>(
      `/extinguishers/${extinguisherId}/movements`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  retire(
    extinguisherId: string,
    payload: RetireExtinguisherPayload,
    idempotencyKey: string,
  ): Observable<MovementOperationResponse> {
    return this.api.post<MovementOperationResponse>(
      `/extinguishers/${extinguisherId}/retire`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  adjust(
    extinguisherId: string,
    payload: AdjustMovementPayload,
    idempotencyKey: string,
  ): Observable<MovementOperationResponse> {
    return this.api.post<MovementOperationResponse>(
      `/extinguishers/${extinguisherId}/adjustments`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  private listParams(filters: MovementFilters): Record<string, QueryValue> {
    return {
      page: filters.page,
      pageSize: MOVEMENT_PAGE_SIZE,
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      type: filters.type === '' ? undefined : filters.type,
      locationId: filters.locationId === '' ? undefined : filters.locationId,
      from: filters.from === '' ? undefined : filters.from,
      to: filters.to === '' ? undefined : filters.to,
      sort: filters.sort,
    };
  }
}
