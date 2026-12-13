import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type {
  CorrectServicePayload,
  CreateServicePayload,
  MaintenanceOperationResponse,
  MaintenanceOrderDetail,
  MaintenanceOrderFilters,
  MaintenanceOrderListResponse,
  MaintenanceService,
  ReturnFromMaintenancePayload,
  SendToMaintenancePayload,
} from './maintenance.models';

/** El backend limita `pageSize` a 100; la lista usa 20 por página. */
export const MAINTENANCE_PAGE_SIZE = 20;

/**
 * Acceso a las órdenes y servicios de mantenimiento. El servidor valida la
 * transición, la versión del activo, el origen y las reglas de cierre; el
 * cliente solo envía lo que el usuario eligió.
 */
@Injectable({ providedIn: 'root' })
export class MaintenanceApi {
  private readonly api = inject(ApiClient);

  list(filters: MaintenanceOrderFilters): Observable<MaintenanceOrderListResponse> {
    return this.api.get<MaintenanceOrderListResponse>('/maintenance-orders', {
      params: this.listParams(filters),
    });
  }

  get(id: string): Observable<MaintenanceOrderDetail> {
    return this.api.get<MaintenanceOrderDetail>(
      `/maintenance-orders/${encodeURIComponent(id)}`,
    );
  }

  send(
    extinguisherId: string,
    payload: SendToMaintenancePayload,
    idempotencyKey: string,
  ): Observable<MaintenanceOperationResponse> {
    return this.api.post<MaintenanceOperationResponse>(
      `/extinguishers/${encodeURIComponent(extinguisherId)}/maintenance/send`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  registerService(
    orderId: string,
    payload: CreateServicePayload,
    idempotencyKey: string,
  ): Observable<MaintenanceService> {
    return this.api.post<MaintenanceService>(
      `/maintenance-orders/${encodeURIComponent(orderId)}/services`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  returnFromMaintenance(
    orderId: string,
    payload: ReturnFromMaintenancePayload,
    idempotencyKey: string,
  ): Observable<MaintenanceOperationResponse> {
    return this.api.post<MaintenanceOperationResponse>(
      `/maintenance-orders/${encodeURIComponent(orderId)}/return`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  correctService(
    serviceId: string,
    payload: CorrectServicePayload,
    idempotencyKey: string,
  ): Observable<MaintenanceService> {
    return this.api.post<MaintenanceService>(
      `/maintenance-services/${encodeURIComponent(serviceId)}/corrections`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  private listParams(
    filters: MaintenanceOrderFilters,
  ): Record<string, QueryValue> {
    return {
      page: filters.page,
      pageSize: MAINTENANCE_PAGE_SIZE,
      status: filters.status === '' ? undefined : filters.status,
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      providerId: filters.providerId === '' ? undefined : filters.providerId,
      workshopLocationId:
        filters.workshopLocationId === ''
          ? undefined
          : filters.workshopLocationId,
      sort: filters.sort,
    };
  }
}
