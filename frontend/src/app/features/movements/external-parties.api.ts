import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { ExternalPartyListResponse } from './movements.models';

/** El backend limita `pageSize` a 100; el catálogo de contrapartes es pequeño. */
const PARTY_PAGE_SIZE = 100;

/**
 * Lectura del catálogo de contrapartes externas para el ajuste de colocación.
 * Requiere `catalogs.read`. La administración del catálogo llegará con la
 * fase 10H; aquí solo se consultan las activas.
 */
@Injectable({ providedIn: 'root' })
export class ExternalPartiesApi {
  private readonly api = inject(ApiClient);

  listActive(partyType?: string): Observable<ExternalPartyListResponse> {
    return this.api.get<ExternalPartyListResponse>('/external-parties', {
      params: {
        active: 'true',
        pageSize: PARTY_PAGE_SIZE,
        partyType,
      },
    });
  }
}
