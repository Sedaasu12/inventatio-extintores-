import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { MovementsApi } from '../movements.api';
import {
  MovementBatch,
  MovementBatchFilters,
  MovementBatchListResponse,
} from '../movements.models';
import { MovementBatchesListPage } from './movement-batches-list-page';

const BATCH: MovementBatch = {
  id: 'batch-1',
  code: 'LOTE-000001',
  type: 'SALIDA',
  movedAt: '2026-11-20T15:00:00.000Z',
  documentRef: 'ACTA-LOTE-2026-001',
  reason: 'Asignación operativa',
  notes: null,
  requestedBy: 'Jefatura',
  authorizedBy: null,
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-20T15:01:00.000Z',
  itemCount: 2,
};

const LIST_RESPONSE: MovementBatchListResponse = {
  data: [BATCH],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

class MovementsApiStub {
  listBatches = vi.fn<
    (filters: MovementBatchFilters) => Observable<MovementBatchListResponse>
  >();
}

function setup(params: Record<string, string> = {}): {
  fixture: ComponentFixture<MovementBatchesListPage>;
  page: MovementBatchesListPage;
  api: MovementsApiStub;
  router: Router;
} {
  const api = new MovementsApiStub();
  api.listBatches.mockReturnValue(of(LIST_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementBatchesListPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MovementBatchesListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MovementBatchesListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementBatchesListPage', () => {
  it('lee los filtros de la URL y muestra los lotes', () => {
    const { fixture, api } = setup({
      batchCode: 'LOTE-000001',
      type: 'SALIDA',
      page: '2',
    });

    expect(api.listBatches).toHaveBeenCalledWith(
      expect.objectContaining({
        batchCode: 'LOTE-000001',
        type: 'SALIDA',
        page: 2,
      }),
    );

    const content = text(fixture);
    expect(content).toContain('LOTE-000001');
    expect(content).toContain('Salida');
    expect(content).toContain('ACTA-LOTE-2026-001');
    expect(content).toContain('Ana Admin');
    expect(content).toContain('Mostrando 1 de 1 lotes.');
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      batchCode: '  LOTE-9 ',
      type: 'TRASLADO',
      from: '2026-11-01',
      to: '',
      sort: 'createdAt',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          batchCode: 'LOTE-9',
          type: 'TRASLADO',
          from: '2026-11-01',
          sort: 'createdAt',
        },
      }),
    );
  });

  it('muestra el estado vacío con filtros activos', () => {
    const { fixture, api } = setup({ batchCode: 'LOTE-999999' });
    api.listBatches.mockReturnValue(
      of({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      }),
    );

    const page = fixture.componentInstance;
    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Sin lotes');
    expect(text(fixture)).toContain(
      'Ningún lote coincide con los filtros aplicados.',
    );
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.listBatches.mockReturnValue(
      throwError(
        () => new ApiClientError(500, 'INTERNAL_ERROR', 'Fallo interno'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El servidor no pudo completar la operación',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'button.site-button--secondary',
      ),
    ).not.toBeNull();
  });

  it('enlaza el detalle del lote', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/movimientos/lotes/batch-1"]'),
    ).not.toBeNull();
  });
});
