import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { AppNumberPipe } from '../../../core/i18n/number.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { toLocalInputValue } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { MaintenanceApi } from '../maintenance.api';
import {
  CorrectServicePayload,
  MaintenanceOrderDetail,
  MaintenanceService,
  MaintenanceServiceResult,
  MaintenanceServiceType,
  SERVICE_RESULTS,
  SERVICE_RESULT_LABEL_KEYS,
  SERVICE_TYPES,
  SERVICE_TYPE_LABEL_KEYS,
  isServiceResult,
  isServiceType,
  serviceResultTone,
} from '../maintenance.models';

type FieldName =
  | 'serviceType'
  | 'performedAt'
  | 'result'
  | 'certificateNo'
  | 'certificateDate'
  | 'nextDueDate'
  | 'cost'
  | 'currency'
  | 'documentRef'
  | 'notes'
  | 'reason';

const COST_PATTERN = /^(0|[1-9]\d*)(\.\d{1,2})?$/;
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const SERVICE_TYPE_OPTIONS = SERVICE_TYPES.map((value) => ({
  value,
  labelKey: SERVICE_TYPE_LABEL_KEYS[value],
}));

const SERVICE_RESULT_OPTIONS = SERVICE_RESULTS.map((value) => ({
  value,
  labelKey: SERVICE_RESULT_LABEL_KEYS[value],
}));

/**
 * Corrección de un servicio de mantenimiento. Se registra una fila nueva que
 * referencia al servicio original; la orden, el proveedor y el ejecutor se
 * conservan. El motivo queda en la auditoría del servidor.
 */
@Component({
  selector: 'app-maintenance-service-correction-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    AppNumberPipe,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-service-correction-page.html',
  styleUrl: './maintenance-service-correction-page.scss',
})
export class MaintenanceServiceCorrectionPage {
  private readonly api = inject(MaintenanceApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly orderId = this.route.snapshot.paramMap.get('id') ?? '';
  readonly serviceId = this.route.snapshot.paramMap.get('serviceId') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    serviceType: ['' as MaintenanceServiceType | '', [Validators.required]],
    performedAt: ['', [Validators.required]],
    result: ['' as MaintenanceServiceResult | '', [Validators.required]],
    certificateNo: ['', [Validators.maxLength(100)]],
    certificateDate: [''],
    nextDueDate: [''],
    cost: ['', [Validators.pattern(COST_PATTERN)]],
    currency: ['', [Validators.pattern(CURRENCY_PATTERN)]],
    documentRef: ['', [Validators.maxLength(100)]],
    notes: ['', [Validators.maxLength(2000)]],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
  });

  readonly order = signal<MaintenanceOrderDetail | null>(null);
  readonly service = signal<MaintenanceService | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);

  readonly canManage = computed(() =>
    this.permissions.has('maintenance.manage'),
  );

  readonly canCorrect = computed(() => {
    const service = this.service();
    return (
      this.canManage() &&
      service !== null &&
      service.correctsId === null &&
      service.correctionId === null
    );
  });

  readonly serviceTypeOptions = SERVICE_TYPE_OPTIONS;
  readonly serviceResultOptions = SERVICE_RESULT_OPTIONS;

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
    if (errors['pattern']) {
      return 'common.invalid';
    }
    return 'common.invalid';
  }

  serviceTypeKey(type: MaintenanceServiceType): TranslationKey {
    return SERVICE_TYPE_LABEL_KEYS[type];
  }

  serviceResultKey(result: MaintenanceServiceResult): TranslationKey {
    return SERVICE_RESULT_LABEL_KEYS[result];
  }

  serviceResultTone(result: MaintenanceServiceResult): ReturnType<
    typeof serviceResultTone
  > {
    return serviceResultTone(result);
  }

  performedByLabel(service: MaintenanceService): string {
    if (service.provider !== null) {
      return `${service.provider.name} (${service.provider.code})`;
    }
    return service.performedByUser?.fullName ?? '—';
  }

  currencyLabel(currency: string | null): string {
    if (currency === null) {
      return '';
    }
    return currency === 'PEN' ? 'S/' : currency;
  }

  costCurrencyMismatch(): boolean {
    const cost = this.form.controls.cost.value.trim();
    const currency = this.form.controls.currency.value.trim();
    return (cost === '') !== (currency === '');
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);

    const service = this.service();
    if (service === null || !this.canCorrect()) {
      return;
    }
    if (this.form.invalid || this.costCurrencyMismatch()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    if (!isServiceType(value.serviceType) || !isServiceResult(value.result)) {
      this.form.markAllAsTouched();
      return;
    }

    const performedAt = new Date(value.performedAt);
    if (Number.isNaN(performedAt.getTime())) {
      this.submitError.set(
        this.i18n.translate('movement.wizard.invalidDate'),
      );
      return;
    }

    const payload: CorrectServicePayload = {
      serviceType: value.serviceType,
      performedAt: performedAt.toISOString(),
      result: value.result,
      reason: value.reason.trim(),
    };

    const certificateNo = optionalText(value.certificateNo);
    if (certificateNo !== undefined) {
      payload.certificateNo = certificateNo;
    }
    const certificateDate = optionalText(value.certificateDate);
    if (certificateDate !== undefined) {
      payload.certificateDate = certificateDate;
    }
    const nextDueDate = optionalText(value.nextDueDate);
    if (nextDueDate !== undefined) {
      payload.nextDueDate = nextDueDate;
    }
    const cost = optionalText(value.cost);
    if (cost !== undefined) {
      payload.cost = Number(cost);
    }
    const currency = optionalText(value.currency);
    if (currency !== undefined) {
      payload.currency = currency.toUpperCase();
    }
    const documentRef = optionalText(value.documentRef);
    if (documentRef !== undefined) {
      payload.documentRef = documentRef;
    }
    const notes = optionalText(value.notes);
    if (notes !== undefined) {
      payload.notes = notes;
    }

    this.submitting.set(true);
    this.api
      .correctService(service.id, payload, newIdempotencyKey())
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/app/mantenimiento', this.orderId], {
            queryParams: { serviceCorrected: 'true' },
          });
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.presentError(error);
        },
      });
  }

  private load(): void {
    if (this.orderId === '' || this.serviceId === '') {
      this.loading.set(false);
      this.errorMessage.set(this.i18n.translate('maintenance.order.invalid'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.orderId).subscribe({
      next: (order) => {
        this.order.set(order);
        const service = order.services.find(
          (item) => item.id === this.serviceId,
        );
        if (service === undefined) {
          this.service.set(null);
          this.loading.set(false);
          this.errorMessage.set(
            this.i18n.translate('errors.codes.MAINTENANCE_SERVICE_NOT_FOUND'),
          );
          return;
        }
        this.service.set(service);
        this.fillForm(service);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.order.set(null);
        this.service.set(null);
        this.loading.set(false);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }

  private fillForm(service: MaintenanceService): void {
    this.form.patchValue({
      serviceType: service.serviceType,
      performedAt: toLocalInputValue(new Date(service.performedAt)),
      result: service.result,
      certificateNo: service.certificateNo ?? '',
      certificateDate: service.certificateDate ?? '',
      nextDueDate: service.nextDueDate ?? '',
      cost: service.cost ?? '',
      currency: service.currency ?? '',
      documentRef: service.documentRef ?? '',
      notes: service.notes ?? '',
      reason: '',
    });
  }

  private presentError(error: unknown): void {
    if (!(error instanceof ApiClientError)) {
      this.submitError.set(this.i18n.translate('errors.generic'));
      return;
    }
    this.errorReference.set(error.requestId ?? null);
    this.submitError.set(this.i18n.translateError(error));
  }
}
