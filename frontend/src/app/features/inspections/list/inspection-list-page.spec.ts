import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { InspectionsApi } from '../inspections.api';
import {
  InspectionFilters,
  InspectionListResponse,
  InspectionView,
} from '../inspections.models';
import { InspectionListPage } from './inspection-list-page';

const INSPECTION: InspectionView = {
  id: 'inspection-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  inspectedAt: '2026-11-21T15:00:00.000Z',
  inspectedOn: '2026-11-21',
  inspectorName: 'Ana Torres',
  inspectorUser: null,
  result: 'APROBADO_CON_OBSERVACIONES',
  checklist: null,
  nextDueDate: '2027-05-10',
  notes: null,
  documentRef: 'INS-1',
  correctsId: null,
  correctionId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-21T15:05:00.000Z',
};

const LIST_RESPONSE: InspectionListResponse = {
  data: [INSPECTION],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

class InspectionsApiStub {
  list = vi.fn<(filters: InspectionFilters) => Observable<InspectionListResponse>>();
}

function setup(
  params: Record<string, string> = {},
): {
  fixture: ComponentFixture<InspectionListPage>;
  page: InspectionListPage;
  api: InspectionsApiStub;
  router: Router;
} {
  const api = new InspectionsApiStub();
  api.list.mockReturnValue(of(LIST_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [InspectionListPage],
    providers: [
      provideRouter([]),
      { provide: InspectionsApi, useValue: api },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(InspectionListPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<InspectionListPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('InspectionListPage', () => {
  it('lee los filtros de la URL y muestra las inspecciones', () => {
    const { fixture, api } = setup({
      assetCode: 'EXT-000001',
      result: 'APROBADO_CON_OBSERVACIONES',
      inspectedFrom: '2026-11-01',
      page: '2',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        assetCode: 'EXT-000001',
        result: 'APROBADO_CON_OBSERVACIONES',
        inspectedFrom: '2026-11-01',
        page: 2,
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Aprobado con observaciones');
    expect(content).toContain('21/11/2026');
    expect(content).toContain('Mostrando 1 de 1 inspecciones.');
  });

  it('descarta filtros y orden inválidos de la URL', () => {
    const { api } = setup({
      result: 'NO_EXISTE',
      sort: 'inventado',
      inspectedFrom: 'ayer',
      page: '0',
    });

    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({
        result: '',
        sort: '-inspectedAt',
        inspectedFrom: '',
        page: 1,
      }),
    );
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '3' });

    page.form.setValue({
      assetCode: '  EXT-9 ',
      result: 'RECHAZADO',
      inspectedFrom: '2026-11-01',
      inspectedTo: '2026-11-30',
      sort: 'inspectedAt',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          assetCode: 'EXT-9',
          result: 'RECHAZADO',
          inspectedFrom: '2026-11-01',
          inspectedTo: '2026-11-30',
          sort: 'inspectedAt',
        },
      }),
    );
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.list.mockReturnValue(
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

  it('enlaza el detalle de la inspección', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/inspecciones/inspection-1"]'),
    ).not.toBeNull();
  });
});
