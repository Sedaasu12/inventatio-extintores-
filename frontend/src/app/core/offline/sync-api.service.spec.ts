import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SyncApiService } from './sync-api.service';
import { SyncDraft } from './sync.models';

const DEVICE_ID = 'device-1';

const DRAFT: SyncDraft = {
  clientUuid: '4d1e0f43-6a1e-4a5d-9f8b-7c3b2a1d0e9f',
  kind: 'MOVEMENT',
  extinguisherId: 'extinguisher-1',
  clientClockAt: '2026-12-04T15:00:00.000Z',
  payload: {
    type: 'SALIDA',
    originLocationId: 'location-1',
    destinationLocationId: 'location-2',
    movedAt: '2026-12-04T15:00:00.000Z',
    reason: 'Instalación en el área',
    rowVersion: 1,
  },
};

describe('SyncApiService', () => {
  let service: SyncApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SyncApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lista los dispositivos asignados al usuario', () => {
    const received: unknown[] = [];
    service.listMine().subscribe((body) => received.push(body));

    const request = http.expectOne('/api/v1/devices/mine');
    expect(request.request.method).toBe('GET');
    request.flush({ data: [] });

    expect(received).toEqual([{ data: [] }]);
  });

  it('consulta el estado con el deviceId como parámetro', () => {
    service.status(DEVICE_ID).subscribe();

    const request = http.expectOne(
      (candidate) => candidate.url === '/api/v1/sync/status',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('deviceId')).toBe(DEVICE_ID);
    request.flush({});
  });

  it('descarga el alcance con el deviceId como parámetro', () => {
    service.scope(DEVICE_ID).subscribe();

    const request = http.expectOne(
      (candidate) => candidate.url === '/api/v1/sync/scope',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('deviceId')).toBe(DEVICE_ID);
    request.flush({});
  });

  it('envía el lote de borradores con dispositivo y payload', () => {
    service.submitDrafts(DEVICE_ID, [DRAFT]).subscribe();

    const request = http.expectOne('/api/v1/sync/drafts');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      deviceId: DEVICE_ID,
      drafts: [DRAFT],
    });
    request.flush({});
  });
});
