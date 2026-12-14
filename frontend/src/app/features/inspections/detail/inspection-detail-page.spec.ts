import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AttachmentsApi } from '../../../core/attachments/attachments.api';
import { InspectionsApi } from '../inspections.api';
import { InspectionView } from '../inspections.models';
import { InspectionDetailPage } from './inspection-detail-page';

const INSPECTION: InspectionView = {
  id: 'inspection-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  inspectedAt: '2026-11-21T15:00:00.000Z',
  inspectedOn: '2026-11-21',
  inspectorName: 'Ana Torres',
  inspectorUser: { id: 'user-2', fullName: 'Ana Torres' },
  result: 'APROBADO',
  checklist: { presion: 'OK', senalizacion: 'Falta' },
  nextDueDate: '2027-05-10',
  notes: 'Inspección visual conforme.',
  documentRef: 'INS-2026-0456',
  correctsId: null,
  correctionId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-21T15:05:00.000Z',
};

class InspectionsApiStub {
  get = vi.fn<(id: string) => Observable<InspectionView>>();
}

class AttachmentsApiStub {
  list = vi.fn(() => of([]));
  upload = vi.fn();
  void = vi.fn();
  save = vi.fn();
}

function setup(order: InspectionView = INSPECTION): {
  fixture: ComponentFixture<InspectionDetailPage>;
  page: InspectionDetailPage;
  api: InspectionsApiStub;
} {
  const api = new InspectionsApiStub();
  api.get.mockReturnValue(of(order));

  const route = {
    snapshot: {
      paramMap: convertToParamMap({ id: 'inspection-1' }),
      queryParamMap: convertToParamMap({}),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [InspectionDetailPage],
    providers: [
      provideRouter([]),
      { provide: InspectionsApi, useValue: api },
      { provide: AttachmentsApi, useValue: new AttachmentsApiStub() },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(InspectionDetailPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<InspectionDetailPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('InspectionDetailPage', () => {
  it('muestra el resumen, el checklist ordenado y las observaciones', () => {
    const { fixture, page } = setup();
    const content = text(fixture);

    expect(content).toContain('EXT-000001');
    expect(content).toContain('Aprobado');
    expect(content).toContain('Ana Torres');
    expect(content).toContain('INS-2026-0456');
    expect(content).toContain('Inspección visual conforme.');
    expect(page.checklist().map((item) => item.label)).toEqual([
      'presion',
      'senalizacion',
    ]);
    expect(content).toContain('Falta');
  });

  it('informa cuando no hay checklist ni próxima fecha', () => {
    const { fixture } = setup({
      ...INSPECTION,
      checklist: null,
      nextDueDate: null,
      notes: null,
    });
    const content = text(fixture);

    expect(page(fixture).checklist()).toEqual([]);
    expect(content).toContain('No se registraron puntos de checklist.');
    expect(content).toContain('Sin próxima fecha indicada.');
    expect(content).toContain('Sin observaciones.');
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.get.mockReturnValue(
      throwError(
        () => new ApiClientError(404, 'INSPECTION_NOT_FOUND', 'No existe'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('La inspección no existe.');
  });

  it('enlaza la ficha del activo', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('a[href="/app/extintores/ext-1"]')).not.toBeNull();
  });
});

function page(fixture: ComponentFixture<InspectionDetailPage>): InspectionDetailPage {
  return fixture.componentInstance;
}
