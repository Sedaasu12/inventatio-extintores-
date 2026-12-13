import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  InspectionFilters,
  InspectionListResponse,
  InspectionView,
} from '../../inspections/inspections.models';
import { ReportsApi } from '../reports.api';
import { InspectionsReportPage } from './inspections-report-page';

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:test'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

const INSPECTION: InspectionView = {
  id: 'ins-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  inspectedAt: '2026-11-21T15:00:00.000Z',
  inspectedOn: '2026-11-21',
  inspectorName: 'Luis Inspector',
  inspectorUser: { id: 'user-2', fullName: 'Luis Inspector' },
  result: 'APROBADO_CON_OBSERVACIONES',
  checklist: null,
  nextDueDate: '2027-05-21',
  notes: null,
  documentRef: null,
  correctsId: null,
  correctionId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-21T15:01:00.000Z',
};

const LIST_RESPONSE: InspectionListResponse = {
  data: [INSPECTION],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

class ReportsApiStub {
  listInspections = vi.fn<
    (filters: InspectionFilters) => Observable<InspectionListResponse>
  >();
  exportInspections = vi.fn();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['reports.export'],
): {
  fixture: ComponentFixture<InspectionsReportPage>;
  page: InspectionsReportPage;
  api: ReportsApiStub;
  router: Router;
} {
  const api = new ReportsApiStub();
  api.listInspections.mockReturnValue(of(LIST_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [InspectionsReportPage],
    providers: [
      provideRouter([]),
      { provide: ReportsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(InspectionsReportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<InspectionsReportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('InspectionsReportPage', () => {
  it('lee el periodo y el resultado de la URL y muestra las inspecciones', () => {
    const { fixture, api } = setup({
      result: 'APROBADO_CON_OBSERVACIONES',
      inspectedFrom: '2026-11-01',
      inspectedTo: '2026-11-30',
    });

    expect(api.listInspections).toHaveBeenCalledWith(
      expect.objectContaining({
        result: 'APROBADO_CON_OBSERVACIONES',
        inspectedFrom: '2026-11-01',
        inspectedTo: '2026-11-30',
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('21/11/2026');
    expect(content).toContain('Luis Inspector');
    expect(content).toContain('Aprobado con observaciones');
    expect(content).toContain('21/05/2027');
  });

  it('aplica los filtros del formulario y vuelve a la primera página', () => {
    const { page, router } = setup({ page: '2' });

    page.form.setValue({
      assetCode: ' EXT-9 ',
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

  it('pagina y exporta con los filtros aplicados', () => {
    const { page, api, router } = setup({ page: '1' });
    api.exportInspections.mockReturnValue(
      of({ blob: new Blob(['a,b']), filename: 'inspecciones.csv' }),
    );

    page.changePage(2);
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { page: '2' } }),
    );

    page.exportReport('csv');
    expect(api.exportInspections).toHaveBeenCalledWith(
      expect.anything(),
      'csv',
    );
  });

  it('exporta el PDF con los filtros aplicados', () => {
    const { page, api } = setup({ page: '1' });
    api.exportInspections.mockReturnValue(
      of({ blob: new Blob(['%PDF-']), filename: 'inspecciones.pdf' }),
    );

    page.exportReport('pdf');

    expect(api.exportInspections).toHaveBeenCalledWith(
      expect.anything(),
      'pdf',
    );
  });

  it('exporta el Excel con los filtros aplicados', () => {
    const { page, api } = setup({ page: '1' });
    api.exportInspections.mockReturnValue(
      of({ blob: new Blob(['PK']), filename: 'inspecciones.xlsx' }),
    );

    page.exportReport('xlsx');

    expect(api.exportInspections).toHaveBeenCalledWith(
      expect.anything(),
      'xlsx',
    );
  });

  it('oculta la exportación sin el permiso reports.export', () => {
    const { fixture } = setup({}, []);
    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).map((button) => button.textContent?.trim());

    expect(labels).not.toContain('Exportar CSV');
  });
});
