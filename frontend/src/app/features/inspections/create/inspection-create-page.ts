import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { OfflineDraftService } from '../../../core/offline/offline-draft.service';
import { scopeDetail } from '../../../core/offline/offline-scope.mapper';
import { isWindowOpen } from '../../../core/offline/sync.models';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  CONDITION_LABEL_KEYS,
  ExtinguisherDetail,
  LOGISTICS_LABEL_KEYS,
} from '../../extinguishers/extinguisher.models';
import { conditionTone, logisticsTone } from '../../extinguishers/extinguisher-status';
import { toLocalInputValue } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { InspectionsApi } from '../inspections.api';
import {
  CreateInspectionPayload,
  INSPECTION_RESULTS,
  INSPECTION_RESULT_LABEL_KEYS,
  InspectionChecklist,
  isInspectionResult,
} from '../inspections.models';

type FieldName =
  | 'inspectedAt'
  | 'inspectorName'
  | 'result'
  | 'nextDueDate'
  | 'documentRef'
  | 'notes';

interface ChecklistItem {
  id: number;
  label: string;
  value: string;
}

const RESULT_OPTIONS = INSPECTION_RESULTS.map((value) => ({
  value,
  labelKey: INSPECTION_RESULT_LABEL_KEYS[value],
}));

/** Longitud opcional: vacío es válido; con valor exige el rango. */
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
 * Registro de una inspección desde la ficha del activo. El servidor valida el
 * instante, la próxima fecha indicada, el resultado y la proyección de
 * vencimientos; la inspección no cambia la condición técnica ni la ubicación.
 */
@Component({
  selector: 'app-inspection-create-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    StatusChipComponent,
  ],
  templateUrl: './inspection-create-page.html',
  styleUrl: './inspection-create-page.scss',
})
export class InspectionCreatePage {
  private readonly api = inject(InspectionsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly offline = inject(OfflineDraftService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    inspectedAt: [toLocalInputValue(new Date()), [Validators.required]],
    inspectorName: [
      this.auth.displayName(),
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    result: ['', [Validators.required]],
    nextDueDate: [''],
    documentRef: ['', [optionalLength(1, 100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly checklistError = signal<string | null>(null);
  readonly checklist = signal<ChecklistItem[]>([]);
  readonly offlineLoaded = signal(false);
  readonly savingDraft = signal(false);
  readonly draftMessage = signal<string | null>(null);
  readonly draftError = signal<string | null>(null);

  readonly resultOptions = RESULT_OPTIONS;

  readonly isRetired = computed(() => {
    const item = this.detail();
    return item !== null && item.retiredAt !== null;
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

  logisticsKey(item: ExtinguisherDetail): TranslationKey {
    return LOGISTICS_LABEL_KEYS[item.logisticsStatus];
  }

  conditionKey(item: ExtinguisherDetail): TranslationKey {
    return CONDITION_LABEL_KEYS[item.technicalCondition];
  }

  readonly logisticsTone = logisticsTone;
  readonly conditionTone = conditionTone;

  locationLabel(item: ExtinguisherDetail): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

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
    this.api.create(payload.item.id, payload.body, newIdempotencyKey()).subscribe({
      next: (response) => {
        this.submitting.set(false);
        void this.router.navigate(['/app/inspecciones', response.inspection.id], {
          queryParams: { created: 'true' },
        });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.presentError(error);
      },
    });
  }

  async saveDraft(): Promise<void> {
    if (this.savingDraft()) {
      return;
    }
    const payload = this.preparePayload();
    if (payload === null) {
      return;
    }

    this.savingDraft.set(true);
    this.draftMessage.set(null);
    this.draftError.set(null);
    const result = await this.offline.save({
      kind: 'INSPECTION',
      extinguisherId: payload.item.id,
      payload: payload.body,
      permission: 'inspections.create',
    });
    this.savingDraft.set(false);

    if (result.ok) {
      this.draftMessage.set(
        this.i18n.translate('offline.capture.saved'),
      );
      return;
    }
    this.draftError.set(this.i18n.translate(result.errorKey));
  }

  private preparePayload(): {
    item: ExtinguisherDetail;
    body: CreateInspectionPayload;
  } | null {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.checklistError.set(null);

    const item = this.detail();
    if (item === null || this.isRetired() || this.form.invalid) {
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

    const body: CreateInspectionPayload = {
      inspectedAt: inspectedAt.toISOString(),
      inspectorName: value.inspectorName.trim(),
      result: value.result,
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

    return { item, body };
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
      this.errorMessage.set(
        this.i18n.translate('errors.codes.ASSET_NOT_FOUND'),
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.extinguishersApi.get(this.id).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        void this.loadOffline(error);
      },
    });
  }

  private async loadOffline(error: unknown): Promise<void> {
    const offline =
      error instanceof ApiClientError &&
      (error.status === 0 || error.code === 'NETWORK_ERROR');
    if (!offline) {
      this.detail.set(null);
      this.loading.set(false);
      this.errorMessage.set(
        error instanceof ApiClientError
          ? this.i18n.translateError(error)
          : this.i18n.translate('errors.generic'),
      );
      return;
    }

    const cached = await this.offline.loadScope();
    if (
      cached !== null &&
      cached.scope.device.active &&
      isWindowOpen(cached.scope.syncWindow) &&
      Date.now() <= new Date(cached.expiresAt).getTime()
    ) {
      const detail = scopeDetail(cached.scope, this.id);
      if (detail !== null) {
        this.detail.set(detail);
        this.offlineLoaded.set(true);
        this.errorMessage.set(null);
        this.loading.set(false);
        return;
      }
    }

    this.detail.set(null);
    this.loading.set(false);
    this.errorMessage.set(this.i18n.translateError(error));
  }
}
