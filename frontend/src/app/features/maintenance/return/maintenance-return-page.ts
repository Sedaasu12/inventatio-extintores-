import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of, switchMap } from 'rxjs';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { OfflineDraftService } from '../../../core/offline/offline-draft.service';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LocationNode,
  MAINTENANCE_STATUS_LABEL_KEYS,
  MaintenanceOrderStatus,
} from '../../extinguishers/extinguisher.models';
import { toLocalInputValue } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderDetail,
  ReturnFromMaintenancePayload,
  isActiveOrder,
  maintenanceDestinationLabel,
  maintenanceStatusTone,
} from '../maintenance.models';

type FieldName =
  | 'destinationLocationId'
  | 'movedAt'
  | 'deliveredBy'
  | 'receivedBy'
  | 'authorizedBy'
  | 'reason'
  | 'documentRef'
  | 'notes';

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** Acepta vacío o un texto entre `min` y `max` caracteres. */
function optionalLength(min: number, max: number): ValidatorFn {
  return (control) => {
    const value = typeof control.value === 'string' ? control.value.trim() : '';
    if (value === '') {
      return null;
    }
    if (value.length < min) {
      return {
        minlength: { requiredLength: min, actualLength: value.length },
      };
    }
    if (value.length > max) {
      return {
        maxlength: { requiredLength: max, actualLength: value.length },
      };
    }
    return null;
  };
}

/**
 * Fecha por defecto del retorno: posterior al envío y al último servicio, y
 * no anterior al instante actual. El servidor exige esa relación.
 */
function defaultReturnMovedAt(order: MaintenanceOrderDetail): string {
  let baseline = new Date(order.openedAt).getTime();
  for (const service of order.services) {
    const performedAt = new Date(service.performedAt).getTime();
    if (performedAt > baseline) {
      baseline = performedAt;
    }
  }
  const candidate = Date.now() + 1000;
  return toLocalInputValue(
    new Date(candidate > baseline ? candidate : baseline + 1000),
  );
}

/**
 * Retorno de mantenimiento (`maintenance.manage`).
 *
 * Solo se puede cerrar una orden activa con al menos un servicio. El destino
 * es un almacén o área activa; un retorno desde proveedor externo exige
 * referencia documental. El origen y la versión del activo se validan en el
 * servidor.
 */
@Component({
  selector: 'app-maintenance-return-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    ConfirmDialogComponent,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-return-page.html',
  styleUrl: './maintenance-return-page.scss',
})
export class MaintenanceReturnPage {
  private readonly api = inject(MaintenanceApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly permissions = inject(PermissionService);
  private readonly offline = inject(OfflineDraftService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly orderId = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    destinationLocationId: ['', [Validators.required]],
    movedAt: ['', [Validators.required]],
    deliveredBy: ['', [optionalLength(2, 150)]],
    receivedBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    authorizedBy: ['', [optionalLength(2, 150)]],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
    documentRef: ['', [optionalLength(1, 100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly order = signal<MaintenanceOrderDetail | null>(null);
  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly confirmOpen = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);
  readonly savingDraft = signal(false);
  readonly draftMessage = signal<string | null>(null);
  readonly draftError = signal<string | null>(null);

  readonly canManage = computed(() =>
    this.permissions.has('maintenance.manage'),
  );

  readonly isActive = computed(() => {
    const order = this.order();
    return order !== null && isActiveOrder(order);
  });

  readonly serviceCount = computed(() => this.order()?.services.length ?? 0);

  readonly canReturn = computed(
    () => this.canManage() && this.isActive() && this.serviceCount() > 0,
  );

  readonly isExternal = computed(
    () => this.order()?.provider !== null && this.order() !== null,
  );

  readonly destinations = computed<LocationNode[]>(() =>
    this.locations()
      .flatMap((sede) => [sede, ...sede.children])
      .filter(
        (location) =>
          location.active &&
          (location.type === 'ALMACEN' || location.type === 'AREA'),
      ),
  );

  readonly confirmMessage = (): string =>
    this.i18n.translate('maintenance.return.confirmMessage', {
      assetCode: this.order()?.extinguisher.assetCode ?? '',
      destination: this.targetLabel(),
    });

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

  originLabel(): string {
    const item = this.detail();
    if (item === null) {
      return '—';
    }
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

  targetLabel(): string {
    const selected = this.destinations().find(
      (location) =>
        location.id === this.form.controls.destinationLocationId.value,
    );
    return selected === undefined
      ? this.i18n.translate('maintenance.return.targetPending')
      : `${selected.name} (${selected.code})`;
  }

  requestConfirmation(): void {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    if (!this.canReturn()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.destinations().length === 0) {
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

    const prepared = this.preparePayload();
    if (prepared === null) {
      return;
    }

    this.submitting.set(true);
    this.api
      .returnFromMaintenance(
        prepared.orderId,
        prepared.body,
        newIdempotencyKey(),
      )
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/app/mantenimiento', prepared.orderId], {
            queryParams: { returned: 'true' },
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
    const prepared = this.preparePayload();
    if (prepared === null) {
      return;
    }

    this.savingDraft.set(true);
    this.draftMessage.set(null);
    this.draftError.set(null);
    const result = await this.offline.save({
      kind: 'MAINTENANCE_RETURN',
      orderId: prepared.orderId,
      extinguisherId: prepared.extinguisherId,
      payload: prepared.body,
      permission: 'maintenance.manage',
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
    orderId: string;
    extinguisherId: string;
    body: ReturnFromMaintenancePayload;
  } | null {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    const order = this.order();
    const item = this.detail();
    if (
      order === null ||
      item === null ||
      !this.canReturn() ||
      this.form.invalid
    ) {
      this.form.markAllAsTouched();
      return null;
    }

    const value = this.form.getRawValue();
    const movedAt = new Date(value.movedAt);
    if (Number.isNaN(movedAt.getTime())) {
      this.submitError.set(
        this.i18n.translate('movement.wizard.invalidDate'),
      );
      return null;
    }

    const body: ReturnFromMaintenancePayload = {
      destinationLocationId: value.destinationLocationId,
      movedAt: movedAt.toISOString(),
      receivedBy: value.receivedBy.trim(),
      reason: value.reason.trim(),
      rowVersion: item.rowVersion,
    };

    const deliveredBy = optionalText(value.deliveredBy);
    if (deliveredBy !== undefined) {
      body.deliveredBy = deliveredBy;
    }
    const authorizedBy = optionalText(value.authorizedBy);
    if (authorizedBy !== undefined) {
      body.authorizedBy = authorizedBy;
    }
    const documentRef = optionalText(value.documentRef);
    if (documentRef !== undefined) {
      body.documentRef = documentRef;
    }
    const notes = optionalText(value.notes);
    if (notes !== undefined) {
      body.notes = notes;
    }

    return { orderId: order.id, extinguisherId: item.id, body };
  }

  private load(): void {
    if (this.orderId === '') {
      this.loading.set(false);
      this.errorMessage.set(
        this.i18n.translate('maintenance.return.invalid'),
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    this.api
      .get(this.orderId)
      .pipe(
        switchMap((order) =>
          forkJoin({
            order: of(order),
            detail: this.extinguishersApi.get(order.extinguisher.id),
            locations: this.extinguishersApi.locations(),
          }),
        ),
      )
      .subscribe({
        next: ({ order, detail, locations }) => {
          this.order.set(order);
          this.detail.set(detail);
          this.locations.set(locations.data);
          this.form.controls.movedAt.setValue(defaultReturnMovedAt(order));
          this.applyDocumentValidators(order);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.order.set(null);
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

  private applyDocumentValidators(order: MaintenanceOrderDetail): void {
    const documentRef = this.form.controls.documentRef;
    documentRef.setValidators(
      order.provider !== null
        ? [Validators.required, optionalLength(1, 100)]
        : [optionalLength(1, 100)],
    );
    documentRef.updateValueAndValidity({ emitEvent: false });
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
