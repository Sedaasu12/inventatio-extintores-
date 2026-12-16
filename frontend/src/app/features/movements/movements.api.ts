import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type {
  AdjustMovementPayload,
  CreateMovementBatchPayload,
  CreateMovementPayload,
  Movement,
  MovementBatchDetailResponse,
  MovementBatchFilters,
  MovementBatchListResponse,
  MovementBatchOperationResponse,
  MovementFilters,
  MovementListResponse,
  MovementOperationResponse,
  RetireExtinguisherPayload,
} from './movements.models';

/** El backend limita `pageSize` a 100; el historial usa 20 por página. */
export const MOVEMENT_PAGE_SIZE = 20;

/** Tamaño de página del listado de lotes. */
export const MOVEMENT_BATCH_PAGE_SIZE = 20;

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

  /** Una sola solicitud para varios activos con el mismo documento (D-34). */
  createBatch(
    payload: CreateMovementBatchPayload,
    idempotencyKey: string,
  ): Observable<MovementBatchOperationResponse> {
    return this.api.post<MovementBatchOperationResponse>(
      '/movement-batches',
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  listBatches(
    filters: MovementBatchFilters,
  ): Observable<MovementBatchListResponse> {
    return this.api.get<MovementBatchListResponse>('/movement-batches', {
      params: {
        page: filters.page,
        pageSize: MOVEMENT_BATCH_PAGE_SIZE,
        batchCode: filters.batchCode === '' ? undefined : filters.batchCode,
        type: filters.type === '' ? undefined : filters.type,
        from: filters.from === '' ? undefined : filters.from,
        to: filters.to === '' ? undefined : filters.to,
        sort: filters.sort,
      },
    });
  }

  getBatch(id: string): Observable<MovementBatchDetailResponse> {
    return this.api.get<MovementBatchDetailResponse>(
      `/movement-batches/${id}`,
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
