import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import { logisticsTone } from '../../extinguishers/extinguisher-status';
import {
  ExtinguisherDetail,
  LOGISTICS_LABEL_KEYS,
} from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import { defaultMovedAt } from '../movement-datetime';
import { newIdempotencyKey } from '../movement-idempotency';
import {
  RetireExtinguisherPayload,
  retirementAvailability,
} from '../movements.models';

type FieldName =
  | 'movedAt'
  | 'authorizedBy'
  | 'reason'
  | 'documentRef'
  | 'notes';

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Baja de un extintor. No borra nada: registra un movimiento `BAJA` con
 * autorización, motivo y referencia documental, y deja el activo en estado
 * `DADO_DE_BAJA`. La reactivación solo es posible con un ajuste que corrija
 * este movimiento.
 */
@Component({
  selector: 'app-retirement-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    ConfirmDialogComponent,
    StatusChipComponent,
  ],
  templateUrl: './retirement-page.html',
  styleUrl: './retirement-page.scss',
})
export class RetirementPage {
  private readonly api = inject(MovementsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    movedAt: [defaultMovedAt(), [Validators.required]],
    authorizedBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
    documentRef: [
      '',
      [Validators.required, Validators.minLength(1), Validators.maxLength(100)],
    ],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly confirmOpen = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);

  readonly availability = computed(() => {
    const item = this.detail();
    return item === null ? null : retirementAvailability(item);
  });

  readonly unavailableMessage = computed(() => {
    const state = this.availability();
    if (state === null || state.available || state.reasonKey === null) {
      return null;
    }
    return this.i18n.translate(state.reasonKey);
  });

  readonly confirmMessage = computed(() =>
    this.i18n.translate('retirement.confirmMessage', {
      assetCode: this.detail()?.assetCode ?? '',
    }),
  );

  constructor() {
    this.load();
  }

  retry(): void {
    this.load();
  }

  reload(): void {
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

  readonly logisticsTone = logisticsTone;

  locationLabel(item: ExtinguisherDetail): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

  /** Valida y pide confirmación antes de registrar una acción irreversible. */
  requestConfirmation(): void {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.availability()?.available !== true) {
      return;
    }
    this.confirmOpen.set(true);
  }

  cancelConfirmation(): void {
    this.confirmOpen.set(false);
  }

  confirm(): void {
    this.confirmOpen.set(false);
    this.submit();
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    const item = this.detail();
    if (item === null || this.availability()?.available !== true) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const movedAt = new Date(value.movedAt);
    if (Number.isNaN(movedAt.getTime())) {
      this.submitError.set(
        this.i18n.translate('movement.wizard.invalidDate'),
      );
      return;
    }

    const payload: RetireExtinguisherPayload = {
      movedAt: movedAt.toISOString(),
      authorizedBy: value.authorizedBy.trim(),
      reason: value.reason.trim(),
      documentRef: value.documentRef.trim(),
      rowVersion: item.rowVersion,
    };
    const notes = optionalText(value.notes);
    if (notes !== undefined) {
      payload.notes = notes;
    }

    this.submitting.set(true);
    this.api.retire(item.id, payload, newIdempotencyKey()).subscribe({
      next: (response) => {
        this.submitting.set(false);
        void this.router.navigate(
          ['/app/movimientos', response.movement.id],
          { queryParams: { created: 'true' } },
        );
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.presentError(error);
      },
    });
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
    this.errorReference.set(null);
    this.showReload.set(false);

    this.extinguishersApi.get(this.id).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.detail.set(null);
        this.loading.set(false);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }

  private presentError(error: unknown): void {
    if (!(error instanceof ApiClientError)) {
      this.submitError.set(this.i18n.translate('errors.generic'));
      return;
    }

    this.errorReference.set(error.requestId ?? null);
    this.submitError.set(this.i18n.translateError(error));
    this.showReload.set(
      error.status === 409 && error.code === ERROR_CODES.CONCURRENCY,
    );
  }
}
