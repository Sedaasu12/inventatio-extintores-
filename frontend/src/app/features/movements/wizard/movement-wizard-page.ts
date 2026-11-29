import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  CONDITION_LABEL_KEYS,
  ExtinguisherDetail,
  LocationNode,
  LocationType,
  LOGISTICS_LABEL_KEYS,
  TechnicalCondition,
} from '../../extinguishers/extinguisher.models';
import { MovementsApi } from '../movements.api';
import {
  CreateMovementPayload,
  MOVEMENT_TYPE_LABEL_KEYS,
  OperationalMovementType,
  destinationLocationType,
  movementAvailability,
  toOperationalType,
} from '../movements.models';

type FieldName =
  | 'destinationLocationId'
  | 'movedAt'
  | 'requestedBy'
  | 'authorizedBy'
  | 'deliveredBy'
  | 'receivedBy'
  | 'reason'
  | 'documentRef'
  | 'notes';

interface DestinationGroup {
  sede: LocationNode;
  options: LocationNode[];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Valor que espera `<input type="datetime-local" step="1">` en la zona local. */
function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
}

/**
 * El servidor rechaza un `movedAt` anterior al último movimiento. El alta del
 * activo registra su `INGRESO` en el mismo segundo en que puede abrirse este
 * asistente; sumar un segundo evita que el valor por defecto quede antes.
 */
function defaultMovedAt(): string {
  return toLocalInputValue(new Date(Date.now() + 1000));
}

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Asistente de un solo paso para SALIDA, TRASLADO y RETORNO_ALMACEN. Solo
 * ofrece destinos que el servidor aceptará; la validación definitiva, la
 * transacción y la auditoría siguen en el backend.
 */
@Component({
  selector: 'app-movement-wizard-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe],
  templateUrl: './movement-wizard-page.html',
  styleUrl: './movement-wizard-page.scss',
})
export class MovementWizardPage {
  private readonly api = inject(MovementsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  private readonly typeParam = this.route.snapshot.paramMap.get('tipo');

  readonly extinguisherId = this.id;

  readonly type: OperationalMovementType | null = toOperationalType(
    this.typeParam,
  );
  readonly requestedByRequired =
    this.type !== null && this.type !== 'RETORNO_ALMACEN';

  readonly form = this.formBuilder.nonNullable.group({
    destinationLocationId: ['', [Validators.required]],
    movedAt: [defaultMovedAt(), [Validators.required]],
    requestedBy: [
      '',
      this.requestedByRequired
        ? [Validators.required, Validators.minLength(2), Validators.maxLength(150)]
        : [Validators.maxLength(150)],
    ],
    authorizedBy: ['', [Validators.maxLength(150)]],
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

  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);

  readonly pageTitle = computed(() => {
    if (this.type === null) {
      return this.i18n.translate('movement.wizard.titleFallback');
    }
    return this.i18n.translate('movement.wizard.title', {
      type: this.i18n.translate(MOVEMENT_TYPE_LABEL_KEYS[this.type]),
    });
  });

  readonly availability = computed(() => {
    const item = this.detail();
    if (item === null || this.type === null) {
      return null;
    }
    return movementAvailability(this.type, item);
  });

  readonly destinationType = computed<LocationType | null>(() => {
    const item = this.detail();
    if (item === null || this.type === null || item.currentLocation === null) {
      return null;
    }
    return destinationLocationType(this.type, item.currentLocation.type);
  });

  readonly destinationGroups = computed<DestinationGroup[]>(() => {
    const type = this.destinationType();
    const originId = this.detail()?.currentLocation?.id ?? '';
    if (type === null) {
      return [];
    }
    return this.locations()
      .map((sede) => ({
        sede,
        options: [sede, ...sede.children].filter(
          (option) => option.type === type && option.id !== originId,
        ),
      }))
      .filter((group) => group.options.length > 0);
  });

  readonly hasDestinations = computed(
    () => this.destinationGroups().length > 0,
  );

  readonly unavailableMessage = computed(() => {
    const state = this.availability();
    if (state === null || state.available || state.reasonKey === null) {
      return null;
    }
    return this.i18n.translate(state.reasonKey);
  });

  constructor() {
    if (this.type === null) {
      this.loading.set(false);
      this.errorMessage.set(
        this.i18n.translate('movement.wizard.invalidType'),
      );
      return;
    }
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

  conditionKey(condition: TechnicalCondition): TranslationKey {
    return CONDITION_LABEL_KEYS[condition];
  }

  originLabel(item: ExtinguisherDetail): string {
    if (item.currentLocation === null) {
      return '—';
    }
    return `${item.currentLocation.name} (${item.currentLocation.code})`;
  }

  destinationTypeKey(type: LocationType): TranslationKey {
    return type === 'ALMACEN' ? 'locationType.ALMACEN' : 'locationType.AREA';
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    const item = this.detail();
    if (this.type === null || item === null || item.currentLocation === null) {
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

    const payload: CreateMovementPayload = {
      type: this.type,
      originLocationId: item.currentLocation.id,
      destinationLocationId: value.destinationLocationId,
      movedAt: movedAt.toISOString(),
      deliveredBy: value.deliveredBy.trim(),
      receivedBy: value.receivedBy.trim(),
      reason: value.reason.trim(),
      rowVersion: item.rowVersion,
    };

    const requestedBy = optionalText(value.requestedBy);
    if (requestedBy !== undefined) {
      payload.requestedBy = requestedBy;
    }
    const authorizedBy = optionalText(value.authorizedBy);
    if (authorizedBy !== undefined) {
      payload.authorizedBy = authorizedBy;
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
    this.api.create(item.id, payload, newIdempotencyKey()).subscribe({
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
      this.errorMessage.set(this.i18n.translate('errors.codes.NOT_FOUND'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      detail: this.extinguishersApi.get(this.id),
      locations: this.extinguishersApi.locations(),
    }).subscribe({
      next: ({ detail, locations }) => {
        this.detail.set(detail);
        this.locations.set(locations.data);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.detail.set(null);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
        this.loading.set(false);
      },
    });
  }

  private presentError(error: unknown): void {
    if (error instanceof ApiClientError) {
      this.errorReference.set(error.requestId ?? null);
      this.submitError.set(this.i18n.translateError(error));
      this.showReload.set(
        error.status === 409 && error.code === ERROR_CODES.CONCURRENCY,
      );
      return;
    }

    this.submitError.set(this.i18n.translate('errors.generic'));
  }
}
