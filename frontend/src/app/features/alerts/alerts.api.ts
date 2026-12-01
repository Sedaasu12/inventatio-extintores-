import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { QueryValue } from '../../core/api/api-client';
import type { DueDateEventType } from '../extinguishers/extinguisher.models';
import type {
  AlertFilters,
  AlertListResponse,
  AlertSettingsResponse,
  AlertSummaryResponse,
  UpdateAlertSettingPayload,
} from './alerts.models';

/** El backend limita `pageSize` a 100; la lista usa 20 por página. */
export const ALERTS_PAGE_SIZE = 20;

/**
 * Acceso a las alertas calculadas y a sus umbrales. El servidor clasifica cada
 * fecha objetivo con los umbrales configurados; el cliente no recalcula estados
 * ni inventa periodos (D-11).
 */
@Injectable({ providedIn: 'root' })
export class AlertsApi {
  private readonly api = inject(ApiClient);

  list(filters: AlertFilters): Observable<AlertListResponse> {
    return this.api.get<AlertListResponse>('/alerts', {
      params: this.filterParams(filters),
    });
  }

  /**
   * El resumen comparte filtros con la lista, pero se omite `status` para que
   * los contadores muestren la distribución completa y no un único estado.
   */
  summary(filters: AlertFilters): Observable<AlertSummaryResponse> {
    const params = this.filterParams(filters);
    delete params['status'];
    return this.api.get<AlertSummaryResponse>('/alerts/summary', { params });
  }

  getSettings(): Observable<AlertSettingsResponse> {
    return this.api.get<AlertSettingsResponse>('/alert-settings');
  }

  updateSetting(
    eventType: DueDateEventType,
    payload: UpdateAlertSettingPayload,
  ): Observable<unknown> {
    return this.api.put<unknown>(
      `/alert-settings/${encodeURIComponent(eventType)}`,
      payload,
    );
  }

  private filterParams(filters: AlertFilters): Record<string, QueryValue> {
    return {
      page: filters.page,
      pageSize: ALERTS_PAGE_SIZE,
      eventType: filters.eventType === '' ? undefined : filters.eventType,
      status: filters.status === '' ? undefined : filters.status,
      locationId:
        filters.locationId === '' ? undefined : filters.locationId,
      assetCode: filters.assetCode === '' ? undefined : filters.assetCode,
      includeRetired: filters.includeRetired ? 'true' : undefined,
      sort: filters.sort,
    };
  }
}
