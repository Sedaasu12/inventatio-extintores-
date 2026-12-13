import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { InspectionsApi } from '../inspections.api';
import {
  CorrectInspectionPayload,
  InspectionOperationResponse,
  InspectionView,
} from '../inspections.models';
import { InspectionCorrectionPage } from './inspection-correction-page';

const ORIGINAL: InspectionView = {
  id: 'inspection-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  inspectedAt: '2026-11-21T15:00:00.000Z',
  inspectedOn: '2026-11-21',
  inspectorName: 'Ana Torres',
  inspectorUser: { id: 'user-2', fullName: 'Ana Torres' },
  result: 'APROBADO',
  checklist: { presion: 'OK' },
  nextDueDate: '2027-05-10',
  notes: 'Inspección visual conforme.',
  documentRef: 'INS-2026-0456',
  correctsId: null,
  correctionId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  createdAt: '2026-11-21T15:05:00.000Z',
};

const CORRECTION: InspectionView = {
  ...ORIGINAL,
  id: 'inspection-2',
  correctsId: 'inspection-1',
  correctionId: null,
  result: 'APROBADO_CON_OBSERVACIONES',
  nextDueDate: '2027-06-10',
};

const ALREADY_CORRECTED: InspectionView = {
  ...ORIGINAL,
  correctionId: 'inspection-2',
};

class InspectionsApiStub {
  get = vi.fn<(id: string) => Observable<InspectionView>>();
  correct = vi.fn<
    (
      id: string,
      payload: CorrectInspectionPayload,
      key: string,
    ) => Observable<InspectionOperationResponse>
  >();
}

function setup(inspection: InspectionView = ORIGINAL): {
  fixture: ComponentFixture<InspectionCorrectionPage>;
  page: InspectionCorrectionPage;
  api: InspectionsApiStub;
  router: Router;
} {
  const api = new InspectionsApiStub();
  api.get.mockReturnValue(of(inspection));
  api.correct.mockReturnValue(
    of({
      inspection: CORRECTION,
      extinguisher: {} as InspectionOperationResponse['extinguisher'],
    }),
  );

  const route = {
    snapshot: { paramMap: convertToParamMap({ id: inspection.id }) },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [InspectionCorrectionPage],
    providers: [
      provideRouter([]),
      { provide: InspectionsApi, useValue: api },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(InspectionCorrectionPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<InspectionCorrectionPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function fill(page: InspectionCorrectionPage): void {
  page.form.patchValue({
    inspectedAt: '2026-11-21T10:00:00',
    inspectorName: 'Ana Torres',
    result: 'APROBADO',
    nextDueDate: '2027-06-10',
    documentRef: 'INS-2026-0456',
    notes: 'Inspección visual conforme.',
    reason: 'Error de digitación en el resultado',
  });
}

describe('InspectionCorrectionPage', () => {
  it('carga el original y registra una corrección con su motivo', () => {
    const { fixture, page, api, router } = setup();
    fill(page);

    expect(text(fixture)).toContain('EXT-000001');
    expect(page.canCorrect()).toBe(true);

    page.submit();

    expect(api.correct).toHaveBeenCalledTimes(1);
    const [id, payload] = api.correct.mock.calls[0];
    expect(id).toBe('inspection-1');
    expect(payload).toMatchObject({
      inspectorName: 'Ana Torres',
      result: 'APROBADO',
      nextDueDate: '2027-06-10',
      reason: 'Error de digitación en el resultado',
    });
    expect(router.navigate).toHaveBeenCalledWith(
      ['/app/inspecciones', 'inspection-2'],
      { queryParams: { corrected: 'true' } },
    );
  });

  it('exige un motivo de al menos cinco caracteres', () => {
    const { fixture, page, api } = setup();
    fill(page);
    page.form.controls.reason.setValue('mal');

    page.submit();
    fixture.detectChanges();

    expect(api.correct).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('El texto es demasiado corto.');
  });

  it('no permite corregir una inspección ya corregida', () => {
    const { fixture, page, api } = setup(ALREADY_CORRECTED);

    expect(page.canCorrect()).toBe(false);
    expect(text(fixture)).toContain(
      'Esta inspección ya tiene una corrección registrada.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('form'),
    ).toBeNull();
    expect(api.correct).not.toHaveBeenCalled();
  });

  it('no permite corregir una corrección existente', () => {
    const { fixture, page } = setup(CORRECTION);

    expect(page.canCorrect()).toBe(false);
    expect(text(fixture)).toContain(
      'Este registro ya es una corrección y no puede corregirse de nuevo.',
    );
  });
});
