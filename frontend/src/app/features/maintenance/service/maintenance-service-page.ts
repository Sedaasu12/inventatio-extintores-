import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import {
  MAINTENANCE_STATUS_LABEL_KEYS,
  MaintenanceOrderStatus,
} from '../../extinguishers/extinguisher.models';
import { defaultMovedAt } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { MaintenanceApi } from '../maintenance.api';
import {
  CreateServicePayload,
  MaintenanceOrderDetail,
  MaintenanceServiceResult,
  MaintenanceServiceType,
  SERVICE_RESULTS,
  SERVICE_RESULT_LABEL_KEYS,
  SERVICE_TYPES,
  SERVICE_TYPE_LABEL_KEYS,
  isActiveOrder,
  isServiceResult,
  isServiceType,
  maintenanceDestinationLabel,
  maintenanceStatusTone,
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
  | 'notes';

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
 * Registro de un servicio dentro de una orden de mantenimiento.
 *
 * En una orden externa el proveedor se toma de la orden y el servicio se
 * informa a nombre de ese proveedor. En una orden interna el responsable es el
 * usuario autenticado (suposición documentada: no hay selector de usuarios
 * porque `maintenance.manage` no incluye `users.read`).
 */
@Component({
  selector: 'app-maintenance-service-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-service-page.html',
  styleUrl: './maintenance-service-page.scss',
})
export class MaintenanceServicePage {
  private readonly api = inject(MaintenanceApi);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly orderId = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    serviceType: ['' as MaintenanceServiceType | '', [Validators.required]],
    performedAt: [defaultMovedAt(), [Validators.required]],
    result: ['' as MaintenanceServiceResult | '', [Validators.required]],
    certificateNo: ['', [Validators.maxLength(100)]],
    certificateDate: [''],
    nextDueDate: [''],
    cost: ['', [Validators.pattern(COST_PATTERN)]],
    currency: ['', [Validators.pattern(CURRENCY_PATTERN)]],
    documentRef: ['', [Validators.maxLength(100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly order = signal<MaintenanceOrderDetail | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);

  readonly canManage = computed(() =>
    this.permissions.has('maintenance.manage'),
  );

  readonly isActive = computed(() => {
    const order = this.order();
    return order !== null && isActiveOrder(order);
  });

  readonly canSubmit = computed(() => this.canManage() && this.isActive());

  readonly serviceTypeOptions = SERVICE_TYPE_OPTIONS;
  readonly serviceResultOptions = SERVICE_RESULT_OPTIONS;

  readonly performedByLabel = computed(() => {
    const order = this.order();
    if (order === null) {
      return '—';
    }
    if (order.provider !== null) {
      return `${order.provider.name} (${order.provider.code})`;
    }
    return this.auth.user()?.fullName ?? '—';
  });

  readonly performedByHintKey = computed<TranslationKey>(() =>
    this.order()?.provider !== null
      ? 'maintenance.service.performedByExternal'
      : 'maintenance.service.performedByInternal',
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
    if (errors['pattern']) {
      return 'common.invalid';
    }
    return 'common.invalid';
  }

  costCurrencyMismatch(): boolean {
    const cost = this.form.controls.cost.value.trim();
    const currency = this.form.controls.currency.value.trim();
    return (cost === '') !== (currency === '');
  }

  statusKey(status: MaintenanceOrderStatus): TranslationKey {
    return MAINTENANCE_STATUS_LABEL_KEYS[status];
  }

  statusTone(status: MaintenanceOrderStatus): ReturnType<
    typeof maintenanceStatusTone
  > {
    return maintenanceStatusTone(status);
  }

  destinationLabel(order: MaintenanceOrderDetail): string {
    return maintenanceDestinationLabel(order);
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    const order = this.order();
    if (order === null || !this.isActive() || !this.canManage()) {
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

    const payload: CreateServicePayload = {
      serviceType: value.serviceType,
      performedAt: performedAt.toISOString(),
      result: value.result,
    };

    if (order.provider !== null) {
      payload.providerId = order.provider.id;
    } else {
      const user = this.auth.user();
      if (user === null) {
        this.submitError.set(this.i18n.translate('errors.generic'));
        return;
      }
      payload.performedByUserId = user.id;
    }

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
      .registerService(order.id, payload, newIdempotencyKey())
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/app/mantenimiento', order.id], {
            queryParams: { serviceCreated: 'true' },
          });
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.presentError(error);
        },
      });
  }

  private load(): void {
    if (this.orderId === '') {
      this.loading.set(false);
      this.errorMessage.set(
        this.i18n.translate('maintenance.service.invalid'),
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    this.api.get(this.orderId).subscribe({
      next: (order) => {
        this.order.set(order);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.order.set(null);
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
