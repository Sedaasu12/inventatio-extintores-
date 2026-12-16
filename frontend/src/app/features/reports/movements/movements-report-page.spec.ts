import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import type { LocationTreeResponse } from '../../extinguishers/extinguisher.models';
import {
  Movement,
  MovementFilters,
  MovementListResponse,
} from '../../movements/movements.models';
import { ReportsApi } from '../reports.api';
import { MovementsReportPage } from './movements-report-page';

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
  id: 'mov-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 1,
  type: 'TRASLADO',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'area-1',
    externalPartyId: null,
    label: 'Oficina 1 (UBI-000003)',
  },
  destination: {
    kind: 'LOCATION',
    locationId: 'area-2',
    externalPartyId: null,
    label: 'Oficina 2 (UBI-000004)',
  },
  movedAt: '2026-11-20T15:00:00.000Z',
  createdAt: '2026-11-20T15:00:00.000Z',
  requestedBy: null,
  authorizedBy: null,
  deliveredBy: null,
  receivedBy: null,
  reason: 'Reubicación',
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

const LOCATIONS_RESPONSE: LocationTreeResponse = {
  data: [
    {
      id: 'sede-1',
      code: 'UBI-000001',
      name: 'Sede Central',
      type: 'SEDE',
      parentId: null,
      address: null,
      active: true,
      children: [],
    },
  ],
};

class ReportsApiStub {
  listMovements = vi.fn<
    (filters: MovementFilters) => Observable<MovementListResponse>
  >();
  exportMovements = vi.fn();
}

class ExtinguishersApiStub {
  locations = vi.fn<() => Observable<LocationTreeResponse>>();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  params: Record<string, string> = {},
  allowed: string[] = ['locations.read', 'reports.export'],
): {
  fixture: ComponentFixture<MovementsReportPage>;
  page: MovementsReportPage;
  api: ReportsApiStub;
  router: Router;
} {
  const api = new ReportsApiStub();
  api.listMovements.mockReturnValue(of(LIST_RESPONSE));

  const extinguishers = new ExtinguishersApiStub();
  extinguishers.locations.mockReturnValue(of(LOCATIONS_RESPONSE));

  const route = {
    queryParamMap: of(convertToParamMap(params)),
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementsReportPage],
    providers: [
      provideRouter([]),
      { provide: ReportsApi, useValue: api },
      { provide: ExtinguishersApi, useValue: extinguishers },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MovementsReportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MovementsReportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementsReportPage', () => {
  it('lee el periodo y el tipo de la URL y lista los movimientos', () => {
    const { fixture, api } = setup({
      type: 'TRASLADO',
      from: '2026-11-01',
      to: '2026-11-30',
      sort: 'movedAt',
    });

    expect(api.listMovements).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'TRASLADO',
        from: '2026-11-01',
        to: '2026-11-30',
        sort: 'movedAt',
      }),
    );

    const content = text(fixture);
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Traslado');
    expect(content).toContain('Oficina 1 (UBI-000003)');
    expect(content).toContain('Ana Admin');
  });

  it('aplica el formulario y descarta valores fuera del contrato', () => {
    const { page, router } = setup({ page: '2' });

    page.form.setValue({
      assetCode: ' EXT-9 ',
      type: 'NO_EXISTE',
      locationId: '',
      from: '',
      to: '',
      sort: 'tampoco',
    });
    page.applyFilters();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { assetCode: 'EXT-9' },
      }),
    );
  });

  it('exporta el CSV con los filtros aplicados', () => {
    const { page, api } = setup({ type: 'SALIDA' });
    api.exportMovements.mockReturnValue(
      of({ blob: new Blob(['a,b']), filename: 'movimientos.csv' }),
    );

    page.exportReport('csv');

    expect(api.exportMovements).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SALIDA' }),
      'csv',
    );
  });

  it('exporta el PDF con los filtros aplicados', () => {
    const { page, api } = setup({ type: 'SALIDA' });
    api.exportMovements.mockReturnValue(
      of({ blob: new Blob(['%PDF-']), filename: 'movimientos.pdf' }),
    );

    page.exportReport('pdf');

    expect(api.exportMovements).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SALIDA' }),
      'pdf',
    );
  });

  it('exporta el Excel con los filtros aplicados', () => {
    const { page, api } = setup({ type: 'SALIDA' });
    api.exportMovements.mockReturnValue(
      of({ blob: new Blob(['PK']), filename: 'movimientos.xlsx' }),
    );

    page.exportReport('xlsx');

    expect(api.exportMovements).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SALIDA' }),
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
