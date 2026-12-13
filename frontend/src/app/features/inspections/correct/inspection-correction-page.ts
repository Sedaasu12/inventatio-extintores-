import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { toLocalInputValue } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { InspectionsApi } from '../inspections.api';
import {
  CorrectInspectionPayload,
  INSPECTION_RESULTS,
  INSPECTION_RESULT_LABEL_KEYS,
  InspectionChecklist,
  InspectionView,
  checklistEntries,
  inspectionResultTone,
  isInspectionResult,
} from '../inspections.models';

type FieldName =
  | 'inspectedAt'
  | 'inspectorName'
  | 'result'
  | 'nextDueDate'
  | 'documentRef'
  | 'notes'
  | 'reason';

interface ChecklistItem {
  id: number;
  label: string;
  value: string;
}

const RESULT_OPTIONS = INSPECTION_RESULTS.map((value) => ({
  value,
  labelKey: INSPECTION_RESULT_LABEL_KEYS[value],
}));

function optionalLength(min: number, max: number): ValidatorFn {
  return (control) => {
    const value = typeof control.value === 'string' ? control.value : '';
    if (value.trim() === '') {
      return null;
    }
    if (value.trim().length < min) {
      return { minlength: true };
    }
    if (value.length > max) {
      return { maxlength: true };
    }
    return null;
  };
}

/**
 * Corrección de una inspección. Se registra una inspección nueva enlazada con
 * `correctsId`; el registro original no se modifica ni se elimina. El motivo es
 * obligatorio y queda en la auditoría del servidor.
 */
@Component({
  selector: 'app-inspection-correction-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    StatusChipComponent,
  ],
  templateUrl: './inspection-correction-page.html',
  styleUrl: './inspection-correction-page.scss',
})
export class InspectionCorrectionPage {
  private readonly api = inject(InspectionsApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    inspectedAt: ['', [Validators.required]],
    inspectorName: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    result: ['', [Validators.required]],
    nextDueDate: [''],
    documentRef: ['', [optionalLength(1, 100)]],
    notes: ['', [Validators.maxLength(2000)]],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
  });

  readonly inspection = signal<InspectionView | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly checklistError = signal<string | null>(null);
  readonly checklist = signal<ChecklistItem[]>([]);

  readonly resultOptions = RESULT_OPTIONS;

  readonly canCorrect = computed(() => {
    const item = this.inspection();
    return item !== null && item.correctsId === null && item.correctionId === null;
  });

  private checklistSequence = 0;

  constructor() {
    this.load();
  }

  retry(): void {
    this.load();
  }

  showError(name: FieldName): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  errorKey(name: FieldName): TranslationKey {
    const errors = this.form.controls[name].errors;
    if (errors === null) {
      return 'common.invalid';
    }
    if (errors['required']) {
      return 'common.required';
    }
    if (errors['maxlength']) {
      return 'common.tooLong';
    }
    if (errors['minlength']) {
      return 'extinguisherForm.errors.tooShort';
    }
    return 'common.invalid';
  }

  resultKey(result: InspectionView['result']): TranslationKey {
    return INSPECTION_RESULT_LABEL_KEYS[result];
  }

  readonly resultTone = inspectionResultTone;

  addChecklistItem(): void {
    this.checklistError.set(null);
    this.checklist.update((items) => [
      ...items,
      { id: ++this.checklistSequence, label: '', value: '' },
    ]);
  }

  removeChecklistItem(id: number): void {
    this.checklistError.set(null);
    this.checklist.update((items) => items.filter((item) => item.id !== id));
  }

  updateChecklistItem(
    id: number,
    field: 'label' | 'value',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement).value;
    this.checklistError.set(null);
    this.checklist.update((items) =>
      items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    const payload = this.preparePayload();
    if (payload === null) {
      return;
    }

    this.submitting.set(true);
    this.api.correct(this.id, payload, newIdempotencyKey()).subscribe({
      next: (response) => {
        this.submitting.set(false);
        void this.router.navigate(['/app/inspecciones', response.inspection.id], {
          queryParams: { corrected: 'true' },
        });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.presentError(error);
      },
    });
  }

  private preparePayload(): CorrectInspectionPayload | null {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.checklistError.set(null);

    const item = this.inspection();
    if (item === null || !this.canCorrect() || this.form.invalid) {
      this.form.markAllAsTouched();
      return null;
    }

    const value = this.form.getRawValue();
    const inspectedAt = new Date(value.inspectedAt);
    if (Number.isNaN(inspectedAt.getTime())) {
      this.submitError.set(
        this.i18n.translate('inspections.create.invalidDate'),
      );
      return null;
    }

    if (!isInspectionResult(value.result)) {
      this.submitError.set(this.i18n.translate('common.invalid'));
      return null;
    }

    const checklist = this.buildChecklist();
    if (checklist === null) {
      return null;
    }

    const body: CorrectInspectionPayload = {
      inspectedAt: inspectedAt.toISOString(),
      inspectorName: value.inspectorName.trim(),
      result: value.result,
      reason: value.reason.trim(),
    };

    const nextDueDate = value.nextDueDate.trim();
    if (nextDueDate !== '') {
      body.nextDueDate = nextDueDate;
    }
    const documentRef = value.documentRef.trim();
    if (documentRef !== '') {
      body.documentRef = documentRef;
    }
    const notes = value.notes.trim();
    if (notes !== '') {
      body.notes = notes;
    }
    if (checklist !== undefined) {
      body.checklist = checklist;
    }

    return body;
  }

  private buildChecklist(): InspectionChecklist | undefined | null {
    const items = this.checklist();
    if (items.length === 0) {
      return undefined;
    }

    const result: InspectionChecklist = {};
    const seen = new Set<string>();
    for (const item of items) {
      const label = item.label.trim();
      const value = item.value.trim();
      if (label === '' && value === '') {
        continue;
      }
      if (label === '') {
        this.checklistError.set(
          this.i18n.translate('inspections.create.checklist.labelRequired'),
        );
        return null;
      }
      const key = label.toLocaleLowerCase('es-PE');
      if (seen.has(key)) {
        this.checklistError.set(
          this.i18n.translate('inspections.create.checklist.duplicate'),
        );
        return null;
      }
      seen.add(key);
      result[label] = value;
    }

    if (Object.keys(result).length === 0) {
      return undefined;
    }
    if (JSON.stringify(result).length > 20000) {
      this.checklistError.set(
        this.i18n.translate('inspections.create.checklist.tooLarge'),
      );
      return null;
    }
    return result;
  }

  private presentError(error: unknown): void {
    if (!(error instanceof ApiClientError)) {
      this.submitError.set(this.i18n.translate('errors.generic'));
      return;
    }
    this.errorReference.set(error.requestId ?? null);
    this.submitError.set(this.i18n.translateError(error));
  }

  private load(): void {
    if (this.id === '') {
      this.loading.set(false);
      this.errorMessage.set(this.i18n.translate('inspections.detail.invalid'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.id).subscribe({
      next: (inspection) => {
        this.inspection.set(inspection);
        this.fillForm(inspection);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.inspection.set(null);
        this.loading.set(false);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }

  private fillForm(inspection: InspectionView): void {
    this.form.patchValue({
      inspectedAt: toLocalInputValue(new Date(inspection.inspectedAt)),
      inspectorName: inspection.inspectorName,
      result: inspection.result,
      nextDueDate: inspection.nextDueDate ?? '',
      documentRef: inspection.documentRef ?? '',
      notes: inspection.notes ?? '',
      reason: '',
    });

    this.checklist.set(
      checklistEntries(inspection.checklist).map((entry) => ({
        id: ++this.checklistSequence,
        label: entry.label,
        value: entry.value,
      })),
    );
  }
}
