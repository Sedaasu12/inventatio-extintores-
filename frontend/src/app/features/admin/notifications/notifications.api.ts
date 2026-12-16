import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import type { QueryValue } from '../../../core/api/api-client';
import {
  NOTIFICATIONS_PAGE_SIZE,
  type EmailDigestRunResponse,
  type EmailDigestSettingsResponse,
  type EmailOutboxFilters,
  type EmailOutboxResponse,
  type EmailTestResponse,
  type UpdateEmailDigestSettingsPayload,
} from './notifications.models';

/**
 * Administración del resumen diario de alertas por correo. Todas las rutas
 * exigen `alerts.settings` en el servidor; el cliente no decide destinatarios
 * ni horas de envío más allá de lo que el formulario envía.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly api = inject(ApiClient);

  getSettings(): Observable<EmailDigestSettingsResponse> {
    return this.api.get<EmailDigestSettingsResponse>(
      '/notifications/email/settings',
    );
  }

  updateSettings(
    payload: UpdateEmailDigestSettingsPayload,
  ): Observable<EmailDigestSettingsResponse> {
    return this.api.put<EmailDigestSettingsResponse>(
      '/notifications/email/settings',
      payload,
    );
  }

  listOutbox(
    filters: EmailOutboxFilters,
  ): Observable<EmailOutboxResponse> {
    return this.api.get<EmailOutboxResponse>('/notifications/email/outbox', {
      params: {
        status: filters.status === '' ? undefined : filters.status,
        digestDate: filters.digestDate === '' ? undefined : filters.digestDate,
        page: filters.page,
        pageSize: NOTIFICATIONS_PAGE_SIZE,
      } satisfies Record<string, QueryValue>,
    });
  }

  /** El backend envía la prueba únicamente al actor autenticado (D-33). */
  sendTest(): Observable<EmailTestResponse> {
    return this.api.post<EmailTestResponse>(
      '/notifications/email/test',
      {},
    );
  }

  run(): Observable<EmailDigestRunResponse> {
    return this.api.post<EmailDigestRunResponse>(
      '/notifications/email/run',
      {},
    );
  }
}
