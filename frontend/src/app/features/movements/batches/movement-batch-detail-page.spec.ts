import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { MovementsApi } from '../movements.api';
import {
  Movement,
  MovementBatch,
  MovementBatchDetailResponse,
} from '../movements.models';
import { MovementBatchDetailPage } from './movement-batch-detail-page';

const BATCH: MovementBatch = {
  id: 'batch-1',
  code: 'LOTE-000001',
  type: 'SALIDA',
  movedAt: '2026-11-20T15:00:00.000Z',
  documentRef: 'ACTA-LOTE-2026-001',
  reason: 'Asignación operativa',
  notes: 'Entrega en recepción',
  requestedBy: 'Jefatura',
  authorizedBy: null,
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-20T15:01:00.000Z',
  itemCount: 2,
};

const MOVEMENT: Movement = {
  id: 'mov-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 2,
  type: 'SALIDA',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'loc-1',
    externalPartyId: null,
    label: 'Almacén Central (UBI-000002)',
  },
  destination: {
    kind: 'LOCATION',
    locationId: 'loc-2',
    externalPartyId: null,
    label: 'Área de Desarrollo (UBI-000003)',
  },
  movedAt: '2026-11-20T15:00:00.000Z',
  createdAt: '2026-11-20T15:01:00.000Z',
  requestedBy: 'Jefatura',
  authorizedBy: null,
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  reason: 'Asignación operativa',
  documentRef: 'ACTA-LOTE-2026-001',
  notes: null,
  correctsMovementId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  captureMode: 'ONLINE',
  batch: { id: 'batch-1', code: 'LOTE-000001' },
};

const DETAIL_RESPONSE: MovementBatchDetailResponse = {
  batch: BATCH,
  movements: [MOVEMENT],
};

class MovementsApiStub {
  getBatch = vi.fn<
    (id: string) => Observable<MovementBatchDetailResponse>
  >();
}

function setup(
  id = 'batch-1',
): {
  fixture: ComponentFixture<MovementBatchDetailPage>;
  page: MovementBatchDetailPage;
  api: MovementsApiStub;
} {
  const api = new MovementsApiStub();
  api.getBatch.mockReturnValue(of(DETAIL_RESPONSE));

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id }),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementBatchDetailPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(MovementBatchDetailPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<MovementBatchDetailPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementBatchDetailPage', () => {
  it('muestra la cabecera, el documento y los responsables', () => {
    const { fixture } = setup();

    const content = text(fixture);
    expect(content).toContain('LOTE-000001');
    expect(content).toContain('Salida');
    expect(content).toContain('ACTA-LOTE-2026-001');
    expect(content).toContain('2');
    expect(content).toContain('Jefatura');
    expect(content).toContain('Ana Admin');
    expect(content).toContain('Entrega en recepción');
  });

  it('lista los movimientos enlazados con su origen y destino', () => {
    const { fixture } = setup();

    const content = text(fixture);
    expect(content).toContain('Movimientos enlazados');
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(content).toContain('Área de Desarrollo (UBI-000003)');

    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('a[href="/app/movimientos/mov-1"]'),
    ).not.toBeNull();
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.getBatch.mockReturnValue(
      throwError(
        () => new ApiClientError(404, 'NOT_FOUND', 'El lote no existe.'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('El recurso solicitado no existe.');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'button.site-button--secondary',
      ),
    ).not.toBeNull();
  });
});
