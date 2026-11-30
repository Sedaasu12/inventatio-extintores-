import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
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
  CreateMovementPayload,
  MOVEMENT_TYPE_LABEL_KEYS,
  MovementOperationResponse,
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
  assetCode: string;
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
 * Movimiento para varios activos. El backend no tiene lote: se envía una
 * solicitud por extintor, con su propio origen, `rowVersion` e idempotencia.
 * Los resultados son por activo; un fallo no revierte los movimientos ya
 * confirmados.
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
    documentRef: ['', [Validators.maxLength(100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly items = signal<ExtinguisherDetail[]>([]);
  readonly locations = signal<LocationNode[]>([]);
  readonly results = signal<BulkResult[]>([]);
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

    this.submitError.set(null);
    this.submitting.set(true);

    const requests = pending.map((item) => {
      if (item.currentLocation === null) {
        return of<BulkResult>({
          extinguisherId: item.id,
          assetCode: item.assetCode,
          ok: false,
          movementId: null,
          message: this.i18n.translate('errors.generic'),
        });
      }

      const payload: CreateMovementPayload = {
        type,
        originLocationId: item.currentLocation.id,
        destinationLocationId: value.destinationLocationId,
        movedAt: movedAt.toISOString(),
        deliveredBy: value.deliveredBy.trim(),
        receivedBy: value.receivedBy.trim(),
        reason: value.reason.trim(),
        rowVersion: item.rowVersion,
      };
      if (type !== 'RETORNO_ALMACEN') {
        payload.requestedBy = value.requestedBy.trim();
      }
      const documentRef = optionalText(value.documentRef);
      if (documentRef !== undefined) {
        payload.documentRef = documentRef;
      }
      const notes = optionalText(value.notes);
      if (notes !== undefined) {
        payload.notes = notes;
      }

      return this.api.create(item.id, payload, newIdempotencyKey()).pipe(
        map<MovementOperationResponse, BulkResult>((response) => ({
          extinguisherId: item.id,
          assetCode: item.assetCode,
          ok: true,
          movementId: response.movement.id,
          message: this.i18n.translate('bulkMovements.results.success'),
        })),
        catchError((error: unknown) =>
          of<BulkResult>({
            extinguisherId: item.id,
            assetCode: item.assetCode,
            ok: false,
            movementId: null,
            message:
              error instanceof ApiClientError
                ? this.i18n.translateError(error)
                : this.i18n.translate('errors.generic'),
          }),
        ),
      );
    });

    forkJoin(requests).subscribe((outcome) => {
      this.submitting.set(false);
      this.results.update((previous) => {
        const merged = new Map(
          previous.map((result) => [result.extinguisherId, result]),
        );
        for (const result of outcome) {
          merged.set(result.extinguisherId, result);
        }
        return [...merged.values()];
      });
      this.ensureTypeForPending();
    });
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
