import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  ExtinguisherDetail,
  LOGISTICS_LABEL_KEYS,
  LocationNode,
  LogisticsStatus,
} from '../../extinguishers/extinguisher.models';
import {
  BulkDestinationGroup,
  BulkTypeAvailability,
  availableBulkTypes,
  bulkDestinationGroups,
  bulkTypeAvailability,
} from '../bulk-movements';
import { MovementsApi } from '../movements.api';
import { defaultMovedAt } from '../movement-datetime';
import { newIdempotencyKey } from '../movement-idempotency';
import {
  CreateMovementBatchPayload,
  MOVEMENT_TYPE_LABEL_KEYS,
  MovementBatch,
  MovementBatchItemPayload,
  MovementBatchItemResult,
  MovementBatchOperationResponse,
  OPERATIONAL_MOVEMENT_TYPES,
  OperationalMovementType,
  toOperationalType,
} from '../movements.models';

type FieldName =
  | 'type'
  | 'destinationLocationId'
  | 'movedAt'
  | 'requestedBy'
  | 'deliveredBy'
  | 'receivedBy'
  | 'reason'
  | 'documentRef'
  | 'notes';

interface TypeChoice extends BulkTypeAvailability {
  type: OperationalMovementType;
  labelKey: TranslationKey;
}

interface BulkResult {
  extinguisherId: string;
  assetCode: string | null;
  ok: boolean;
  movementId: string | null;
  message: string;
}

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function parseIds(value: string | null): string[] {
  if (value === null) {
    return [];
  }
  return [...new Set(value.split(',').map((id) => id.trim()))].filter(
    (id) => id !== '',
  );
}

/**
 * Movimiento para varios activos. Desde la fase 7 se envía **una** solicitud de
 * lote con el mismo tipo, fecha, destino y documento; el origen y `rowVersion`
 * siguen siendo por activo. El resultado es por extintor y un rechazo de
 * negocio no revierte los movimientos ya confirmados (D-25 / D-34).
 */
@Component({
  selector: 'app-bulk-movement-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, ConfirmDialogComponent],
  templateUrl: './bulk-movement-page.html',
  styleUrl: './bulk-movement-page.scss',
})
export class BulkMovementPage {
  private readonly api = inject(MovementsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly ids = parseIds(this.route.snapshot.queryParamMap.get('ids'));

  readonly form = this.formBuilder.nonNullable.group({
    type: [''],
    destinationLocationId: ['', [Validators.required]],
    movedAt: [defaultMovedAt(), [Validators.required]],
    requestedBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    deliveredBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    receivedBy: [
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

  readonly items = signal<ExtinguisherDetail[]>([]);
  readonly locations = signal<LocationNode[]>([]);
  readonly results = signal<BulkResult[]>([]);
  readonly createdBatches = signal<MovementBatch[]>([]);
  readonly selectedType = signal<OperationalMovementType | ''>('');
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly confirmOpen = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);

  readonly typeChoices = computed<TypeChoice[]>(() =>
    OPERATIONAL_MOVEMENT_TYPES.map((type) => ({
      type,
      labelKey: MOVEMENT_TYPE_LABEL_KEYS[type],
      ...bulkTypeAvailability(type, this.pendingItems()),
    })),
  );

  readonly pendingItems = computed(() => {
    const succeeded = new Set(
      this.results()
        .filter((result) => result.ok)
        .map((result) => result.extinguisherId),
    );
    return this.items().filter((item) => !succeeded.has(item.id));
  });

  readonly succeededCount = computed(
    () => this.results().filter((result) => result.ok).length,
  );

  readonly allDone = computed(
    () => this.items().length > 0 && this.pendingItems().length === 0,
  );

  readonly noTypes = computed(
    () =>
      this.pendingItems().length > 0 &&
      availableBulkTypes(this.pendingItems()).length === 0,
  );

  readonly destinationGroups = computed<BulkDestinationGroup[]>(() => {
    const type = this.selectedType();
    return type === ''
      ? []
      : bulkDestinationGroups(type, this.pendingItems(), this.locations());
  });

  readonly hasDestination = computed(
    () => this.destinationGroups().length > 0,
  );

  readonly resultsSummary = computed(() =>
    this.i18n.translate('bulkMovements.results.summary', {
      success: this.succeededCount(),
      total: this.items().length,
    }),
  );

  readonly confirmMessage = computed(() => {
    const type = this.selectedType();
    return this.i18n.translate('bulkMovements.confirmMessage', {
      type:
        type === ''
          ? ''
          : this.i18n.translate(MOVEMENT_TYPE_LABEL_KEYS[type]),
      count: this.pendingItems().length,
      destination: this.destinationLabel(),
    });
  });

  constructor() {
    this.form.controls.type.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => {
        const type = toOperationalType(value);
        this.selectedType.set(type ?? '');
        this.form.controls.destinationLocationId.setValue('', {
          emitEvent: false,
        });
        this.applyTypeValidators(type);
      });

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

  logisticsKey(status: LogisticsStatus): TranslationKey {
    return LOGISTICS_LABEL_KEYS[status];
  }

  locationLabel(item: ExtinguisherDetail): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

  reasonText(choice: TypeChoice): string {
    if (choice.reasonKey === null) {
      return '';
    }
    const reason = this.i18n.translate(choice.reasonKey);
    return choice.blockedAssetCode === null
      ? reason
      : this.i18n.translate('bulkMovements.unavailable.asset', {
          assetCode: choice.blockedAssetCode,
          reason,
        });
  }

  destinationLabel(): string {
    const selected = this.form.controls.destinationLocationId.value;
    for (const group of this.destinationGroups()) {
      const match = group.options.find((option) => option.id === selected);
      if (match !== undefined) {
        return `${match.name} (${match.code})`;
      }
    }
    return this.i18n.translate('bulkMovements.destinationPlaceholder');
  }

  requestConfirmation(): void {
    this.submitted.set(true);
    this.submitError.set(null);

    if (
      this.form.invalid ||
      this.selectedType() === '' ||
      !this.hasDestination()
    ) {
      this.form.markAllAsTouched();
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

    const type = this.selectedType();
    const pending = this.pendingItems();
    if (
      type === '' ||
      pending.length === 0 ||
      this.form.invalid ||
      !this.hasDestination()
    ) {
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

    const items: MovementBatchItemPayload[] = [];
    for (const item of pending) {
      if (item.currentLocation === null) {
        this.submitError.set(
          this.i18n.translate('movement.unavailable.external'),
        );
        return;
      }
      items.push({
        extinguisherId: item.id,
        originLocationId: item.currentLocation.id,
        rowVersion: item.rowVersion,
      });
    }

    this.submitError.set(null);
    this.submitting.set(true);

    const payload: CreateMovementBatchPayload = {
      type,
      destinationLocationId: value.destinationLocationId,
      movedAt: movedAt.toISOString(),
      deliveredBy: value.deliveredBy.trim(),
      receivedBy: value.receivedBy.trim(),
      reason: value.reason.trim(),
      documentRef: value.documentRef.trim(),
      items,
    };
    if (type !== 'RETORNO_ALMACEN') {
      payload.requestedBy = value.requestedBy.trim();
    }
    const notes = optionalText(value.notes);
    if (notes !== undefined) {
      payload.notes = notes;
    }

    this.api.createBatch(payload, newIdempotencyKey()).subscribe({
      next: (response) => {
        this.submitting.set(false);
        this.applyBatchResponse(response);
        this.ensureTypeForPending();
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        const rejected = this.rejectedItems(error);
        if (rejected.length > 0) {
          this.mergeResults(rejected);
          this.submitError.set(
            this.i18n.translate('bulkMovements.results.noneCreated'),
          );
          this.ensureTypeForPending();
          return;
        }
        this.submitError.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }

  private applyBatchResponse(response: MovementBatchOperationResponse): void {
    this.createdBatches.update((previous) =>
      previous.some((batch) => batch.id === response.batch.id)
        ? previous
        : [...previous, response.batch],
    );
    this.mergeResults(
      response.results.map((result) => this.toBulkResult(result)),
    );
  }

  private toBulkResult(result: MovementBatchItemResult): BulkResult {
    if (result.ok) {
      return {
        extinguisherId: result.extinguisherId,
        assetCode: result.assetCode,
        ok: true,
        movementId: result.movementId,
        message: this.i18n.translate('bulkMovements.results.success'),
      };
    }

    return {
      extinguisherId: result.extinguisherId,
      assetCode:
        result.assetCode ?? this.assetCodeOf(result.extinguisherId),
      ok: false,
      movementId: null,
      message: this.i18n.translateError(
        new ApiClientError(422, result.code, result.message),
      ),
    };
  }

  /**
   * Un lote sin ningún activo válido responde 422 y detalla el error por
   * activo en `details.items`; se muestran igual que los rechazos parciales.
   */
  private rejectedItems(error: unknown): BulkResult[] {
    if (!(error instanceof ApiClientError)) {
      return [];
    }
    const details = error.details;
    if (typeof details !== 'object' || details === null) {
      return [];
    }
    const items = (details as { items?: unknown }).items;
    if (!Array.isArray(items)) {
      return [];
    }

    return items.flatMap((item: unknown) => {
      if (typeof item !== 'object' || item === null) {
        return [];
      }
      const row = item as {
        extinguisherId?: unknown;
        assetCode?: unknown;
        code?: unknown;
        message?: unknown;
      };
      if (typeof row.extinguisherId !== 'string') {
        return [];
      }
      return [
        this.toBulkResult({
          extinguisherId: row.extinguisherId,
          assetCode:
            typeof row.assetCode === 'string' ? row.assetCode : null,
          ok: false,
          code: typeof row.code === 'string' ? row.code : 'VALIDATION_ERROR',
          message: typeof row.message === 'string' ? row.message : '',
        }),
      ];
    });
  }

  private mergeResults(outcome: BulkResult[]): void {
    this.results.update((previous) => {
      const merged = new Map(
        previous.map((result) => [result.extinguisherId, result]),
      );
      for (const result of outcome) {
        merged.set(result.extinguisherId, result);
      }
      return [...merged.values()];
    });
  }

  private assetCodeOf(id: string): string | null {
    return (
      this.items().find((item) => item.id === id)?.assetCode ?? null
    );
  }

  private load(): void {
    if (this.ids.length === 0) {
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      items: forkJoin(
        this.ids.map((id) => this.extinguishersApi.get(id)),
      ),
      locations: this.extinguishersApi.locations(),
    }).subscribe({
      next: ({ items, locations }) => {
        this.items.set(items);
        this.locations.set(locations.data);
        this.loading.set(false);
        this.ensureTypeForPending();
      },
      error: (error: unknown) => {
        this.items.set([]);
        this.loading.set(false);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
      },
    });
  }

  /** Elige el primer tipo válido y ajusta los validadores del formulario. */
  private ensureTypeForPending(): void {
    const available = availableBulkTypes(this.pendingItems());
    const current = this.selectedType();
    if (current !== '' && available.includes(current)) {
      return;
    }
    const next: OperationalMovementType | '' =
      available.length > 0 ? available[0] : '';
    this.selectedType.set(next);
    this.form.controls.type.setValue(next, { emitEvent: false });
    this.applyTypeValidators(next === '' ? null : next);
  }

  private applyTypeValidators(type: OperationalMovementType | null): void {
    const requestedBy = this.form.controls.requestedBy;
    if (type === 'SALIDA' || type === 'TRASLADO') {
      requestedBy.setValidators([
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(150),
      ]);
    } else {
      requestedBy.clearValidators();
    }
    requestedBy.updateValueAndValidity({ emitEvent: false });
  }
}
