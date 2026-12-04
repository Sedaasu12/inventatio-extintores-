import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client';
import {
  CATALOG_PAGE_SIZE,
  CreateExtinguisherTypePayload,
  CreateExternalPartyPayload,
  ExtinguisherTypeFilters,
  ExtinguisherTypeListResponse,
  ExtinguisherTypeView,
  ExternalPartyFilters,
  ExternalPartyListResponse,
  ExternalPartyView,
  UpdateExtinguisherTypePayload,
  UpdateExternalPartyPayload,
} from './catalogs.models';

/**
 * Contrato administrativo de los catálogos ya existente en el backend.
 * La unicidad de códigos, la inmutabilidad del código, la vida útil y la
 * recalculación de vencimientos se validan en el servidor.
 */
@Injectable({ providedIn: 'root' })
export class CatalogsApi {
  private readonly api = inject(ApiClient);

  listTypes(
    filters: ExtinguisherTypeFilters,
  ): Observable<ExtinguisherTypeListResponse> {
    return this.api.get<ExtinguisherTypeListResponse>('/extinguisher-types', {
      params: {
        search: filters.search === '' ? undefined : filters.search,
        active: filters.active === 'all' ? undefined : filters.active,
        page: filters.page,
        pageSize: CATALOG_PAGE_SIZE,
      },
    });
  }

  /**
   * Los formularios de extintor solo ofrecen tipos activos, por eso el alta de
   * catálogo necesita la lista completa desde la vista administrativa.
   */
  getType(id: string): Observable<ExtinguisherTypeView> {
    return this.api.get<ExtinguisherTypeView>(`/extinguisher-types/${id}`);
  }

  createType(
    payload: CreateExtinguisherTypePayload,
  ): Observable<ExtinguisherTypeView> {
    return this.api.post<ExtinguisherTypeView>('/extinguisher-types', payload);
  }

  updateType(
    id: string,
    payload: UpdateExtinguisherTypePayload,
  ): Observable<ExtinguisherTypeView> {
    return this.api.patch<ExtinguisherTypeView>(
      `/extinguisher-types/${id}`,
      payload,
    );
  }

  listParties(
    filters: ExternalPartyFilters,
  ): Observable<ExternalPartyListResponse> {
    return this.api.get<ExternalPartyListResponse>('/external-parties', {
      params: {
        search: filters.search === '' ? undefined : filters.search,
        active: filters.active === 'all' ? undefined : filters.active,
        partyType: filters.partyType === '' ? undefined : filters.partyType,
        page: filters.page,
        pageSize: CATALOG_PAGE_SIZE,
      },
    });
  }

  getParty(id: string): Observable<ExternalPartyView> {
    return this.api.get<ExternalPartyView>(`/external-parties/${id}`);
  }

  createParty(
    payload: CreateExternalPartyPayload,
  ): Observable<ExternalPartyView> {
    return this.api.post<ExternalPartyView>('/external-parties', payload);
  }

  updateParty(
    id: string,
    payload: UpdateExternalPartyPayload,
  ): Observable<ExternalPartyView> {
    return this.api.patch<ExternalPartyView>(
      `/external-parties/${id}`,
      payload,
    );
  }
}
