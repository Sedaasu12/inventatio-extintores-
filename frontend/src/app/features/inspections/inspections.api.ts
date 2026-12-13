import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type {
  CorrectInspectionPayload,
  CreateInspectionPayload,
  InspectionFilters,
  InspectionListResponse,
  InspectionOperationResponse,
  InspectionView,
} from './inspections.models';

/** El backend limita `pageSize` a 100; la lista usa 20 por página. */
export const INSPECTIONS_PAGE_SIZE = 20;

/**
 * Acceso a las inspecciones. El servidor valida el instante, la fecha objetivo,
 * el resultado y la proyección de vencimientos; el cliente solo envía lo que el
 * usuario eligió.
 */
@Injectable({ providedIn: 'root' })
export class InspectionsApi {
  private readonly api = inject(ApiClient);

  list(filters: InspectionFilters): Observable<InspectionListResponse> {
    return this.api.get<InspectionListResponse>('/inspections', {
      params: this.listParams(filters),
    });
  }

  get(id: string): Observable<InspectionView> {
    return this.api.get<InspectionView>(
      `/inspections/${encodeURIComponent(id)}`,
    );
  }

  create(
    extinguisherId: string,
    payload: CreateInspectionPayload,
    idempotencyKey: string,
  ): Observable<InspectionOperationResponse> {
    return this.api.post<InspectionOperationResponse>(
      `/extinguishers/${encodeURIComponent(extinguisherId)}/inspections`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  correct(
    inspectionId: string,
    payload: CorrectInspectionPayload,
    idempotencyKey: string,
  ): Observable<InspectionOperationResponse> {
    return this.api.post<InspectionOperationResponse>(
      `/inspections/${encodeURIComponent(inspectionId)}/corrections`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  private listParams(filters: InspectionFilters): Record<string, QueryValue> {
    return {
      page: filters.page,
      pageSize: INSPECTIONS_PAGE_SIZE,
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      result: filters.result === '' ? undefined : filters.result,
      inspectedFrom:
        filters.inspectedFrom === '' ? undefined : filters.inspectedFrom,
      inspectedTo: filters.inspectedTo === '' ? undefined : filters.inspectedTo,
      sort: filters.sort,
    };
  }
}
