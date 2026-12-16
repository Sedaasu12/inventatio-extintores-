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
  Movement,
  MovementListResponse,
} from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import type { RetiredReportFilters } from '../reports.models';
import { RetiredReportPage } from './retired-report-page';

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

const MOVEMENT: Movement = {
  id: 'mov-9',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 9,
  type: 'BAJA',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'area-1',
    externalPartyId: null,
    label: 'Oficina 1 (UBI-000003)',
  },
  destination: {
    kind: 'NONE',
    locationId: null,
    externalPartyId: null,
    label: null,
  },
  movedAt: '2026-11-25T15:00:00.000Z',
  createdAt: '2026-11-25T15:01:00.000Z',
  requestedBy: null,
  authorizedBy: 'Jefatura de operaciones',
  deliveredBy: null,
  receivedBy: null,
  reason: 'Fin de vida útil',
  documentRef: null,
  notes: null,
  correctsMovementId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  captureMode: 'ONLINE',
  batch: null,
};

const LIST_RESPONSE: MovementListResponse = {
  data: [MOVEMENT],
  meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

class ReportsApiStub {
  listRetired = vi.fn<
    (filters: RetiredReportFilters) => Observable<MovementListResponse>
  >();
  exportRetired = vi.fn();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['reports.export'],
): {
  fixture: ComponentFixture<RetiredReportPage>;
  page: RetiredReportPage;
  api: ReportsApiStub;
  router: Router;
} {
  const api = new ReportsApiStub();
  api.listRetired.mockReturnValue(of(LIST_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [RetiredReportPage],
    providers: [
      provideRouter([]),
      { provide: ReportsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(RetiredReportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<RetiredReportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('RetiredReportPage', () => {
  it('lee los filtros de la URL y muestra bajas y ajustes', () => {
    const { fixture, api } = setup({
      type: 'BAJA',
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(api.listRetired).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'BAJA',
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Baja');
    expect(content).toContain('25/11/2026');
    expect(content).toContain('Fin de vida útil');
    expect(content).toContain('Jefatura de operaciones');
  });

  it('aplica el formulario y descarta un tipo no admitido', () => {
    const { page, router } = setup({ page: '2' });

    page.form.setValue({
      assetCode: ' EXT-9 ',
      type: 'TRASLADO',
      from: '',
      to: '',
      sort: 'movedAt',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { assetCode: 'EXT-9', sort: 'movedAt' },
      }),
    );
  });

  it('exporta el CSV con los filtros y respeta el permiso', () => {
    const { page, api } = setup({ type: 'AJUSTE' });
    api.exportRetired.mockReturnValue(
      of({ blob: new Blob(['a,b']), filename: 'bajas.csv' }),
    );

    page.exportReport('csv');

    expect(api.exportRetired).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'AJUSTE' }),
      'csv',
    );
    expect(page.exporting()).toBe(false);
  });

  it('exporta el PDF con los filtros aplicados', () => {
    const { page, api } = setup({ type: 'AJUSTE' });
    api.exportRetired.mockReturnValue(
      of({ blob: new Blob(['%PDF-']), filename: 'bajas.pdf' }),
    );

    page.exportReport('pdf');

    expect(api.exportRetired).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'AJUSTE' }),
      'pdf',
    );
    expect(page.exporting()).toBe(false);
  });

  it('exporta el Excel con los filtros aplicados', () => {
    const { page, api } = setup({ type: 'AJUSTE' });
    api.exportRetired.mockReturnValue(
      of({ blob: new Blob(['PK']), filename: 'bajas.xlsx' }),
    );

    page.exportReport('xlsx');

    expect(api.exportRetired).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'AJUSTE' }),
      'xlsx',
    );
    expect(page.exporting()).toBe(false);
  });

  it('oculta la exportación sin el permiso reports.export', () => {
    const { fixture } = setup({}, []);
    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).map((button) => button.textContent?.trim());

    expect(labels).not.toContain('Exportar CSV');
  });
});
