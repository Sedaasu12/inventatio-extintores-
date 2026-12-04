import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import {
  AUDIT_PAGE_SIZE,
  AuditFilters,
  AuditListResponse,
  endOfDayIso,
  startOfDayIso,
} from './audit.models';

/**
 * Consulta de la auditoría. Es solo lectura: la API no expone operaciones para
 * editar, borrar ni archivar registros (D-21).
 */
@Injectable({ providedIn: 'root' })
export class AuditApi {
  private readonly api = inject(ApiClient);

  list(filters: AuditFilters): Observable<AuditListResponse> {
    return this.api.get<AuditListResponse>('/audit-logs', {
      params: {
        entityType:
          filters.entityType === '' ? undefined : filters.entityType,
        action: filters.action === '' ? undefined : filters.action,
        actorUserId:
          filters.actorUserId === '' ? undefined : filters.actorUserId,
        from: filters.from === '' ? undefined : startOfDayIso(filters.from),
        to: filters.to === '' ? undefined : endOfDayIso(filters.to),
        page: filters.page,
        pageSize: AUDIT_PAGE_SIZE,
      },
    });
  }
}
