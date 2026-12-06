import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../api/api-client';
import {
  SubmitDraftsResponse,
  SyncDeviceView,
  SyncDraft,
  SyncScopeView,
  SyncStatusView,
} from './sync.models';

/** Cliente de los endpoints de dispositivos y sincronización (fase 11). */
@Injectable({ providedIn: 'root' })
export class SyncApiService {
  private readonly api = inject(ApiClient);

  listMine(): Observable<{ data: SyncDeviceView[] }> {
    return this.api.get<{ data: SyncDeviceView[] }>('/devices/mine');
  }

  status(deviceId: string): Observable<SyncStatusView> {
    return this.api.get<SyncStatusView>('/sync/status', {
      params: { deviceId },
    });
  }

  scope(deviceId: string): Observable<SyncScopeView> {
    return this.api.get<SyncScopeView>('/sync/scope', {
      params: { deviceId },
    });
  }

  submitDrafts(
    deviceId: string,
    drafts: SyncDraft[],
  ): Observable<SubmitDraftsResponse> {
    return this.api.post<SubmitDraftsResponse>('/sync/drafts', {
      deviceId,
      drafts,
    });
  }
}
