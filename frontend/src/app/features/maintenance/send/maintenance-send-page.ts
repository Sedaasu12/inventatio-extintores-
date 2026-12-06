import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of, switchMap } from 'rxjs';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { OfflineDraftService } from '../../../core/offline/offline-draft.service';
import {
  buildLocationTree,
  scopeDetail,
  scopeParties,
} from '../../../core/offline/offline-scope.mapper';
import { isWindowOpen } from '../../../core/offline/sync.models';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../../extinguishers/extinguishers.api';
import {
  conditionTone,
  logisticsTone,
} from '../../extinguishers/extinguisher-status';
import {
  CONDITION_LABEL_KEYS,
  ExtinguisherDetail,
  LocationNode,
  LOGISTICS_LABEL_KEYS,
} from '../../extinguishers/extinguisher.models';
import { ExternalPartiesApi } from '../../movements/external-parties.api';
import { defaultMovedAt } from '../../movements/movement-datetime';
import { newIdempotencyKey } from '../../movements/movement-idempotency';
import { ExternalPartyOption } from '../../movements/movements.models';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceDestinationChoice,
  SendToMaintenancePayload,
  isMaintenancePartyType,
  maintenanceSendAvailability,
} from '../maintenance.models';

type FieldName =
  | 'destinationKind'
  | 'providerId'
  | 'workshopLocationId'
  | 'expectedReturnDate'
  | 'movedAt'
  | 'authorizedBy'
  | 'deliveredBy'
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
 * Envío de un extintor a mantenimiento (`maintenance.manage`).
 *
 * El destino es exactamente un proveedor externo o un taller interno. El
 * proveedor externo exige referencia documental. El origen lo resuelve el
 * servidor a partir de la ubicación actual del activo; el formulario no lo
 * envía.
 */
@Component({
  selector: 'app-maintenance-send-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    ConfirmDialogComponent,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-send-page.html',
  styleUrl: './maintenance-send-page.scss',
})
export class MaintenanceSendPage {
  private readonly api = inject(MaintenanceApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly partiesApi = inject(ExternalPartiesApi);
  private readonly offline = inject(OfflineDraftService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    destinationKind: [
      'EXTERNAL' as MaintenanceDestinationChoice,
      [Validators.required],
    ],
    providerId: [''],
    workshopLocationId: [''],
    expectedReturnDate: [''],
    movedAt: [defaultMovedAt(), [Validators.required]],
    authorizedBy: ['', [optionalLength(2, 150)]],
    deliveredBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
    documentRef: ['', [optionalLength(1, 100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly parties = signal<ExternalPartyOption[]>([]);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly confirmOpen = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);
  readonly offlineLoaded = signal(false);
  readonly savingDraft = signal(false);
  readonly draftMessage = signal<string | null>(null);
  readonly draftError = signal<string | null>(null);

  readonly destinationKind = signal<MaintenanceDestinationChoice>('EXTERNAL');

  readonly availability = computed(() => {
    const item = this.detail();
    return item === null ? null : maintenanceSendAvailability(item);
  });

  readonly isUnavailable = computed(
    () => this.availability()?.available === false,
  );

  readonly providers = computed<ExternalPartyOption[]>(() =>
    this.parties().filter((party) => isMaintenancePartyType(party.partyType)),
  );

  readonly workshops = computed<LocationNode[]>(() =>
    this.locations()
      .flatMap((sede) => [sede, ...sede.children])
      .filter((location) => location.type === 'TALLER' && location.active),
  );

  readonly hasDestinationOptions = computed(
    () => this.providers().length > 0 || this.workshops().length > 0,
  );

  readonly hasOptionsForDestination = computed(() =>
    this.destinationKind() === 'EXTERNAL'
      ? this.providers().length > 0
      : this.workshops().length > 0,
  );

  readonly confirmMessage = (): string =>
    this.i18n.translate('maintenance.send.confirmMessage', {
      assetCode: this.detail()?.assetCode ?? '',
      destination: this.targetLabel(),
    });

  constructor() {
    this.form.controls.destinationKind.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((kind) => {
        this.destinationKind.set(kind);
        this.applyDestinationValidators(kind);
      });
    this.destinationKind.set(this.form.controls.destinationKind.value);
    this.applyDestinationValidators(
      this.form.controls.destinationKind.value,
      false,
    );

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

  conditionKey(item: ExtinguisherDetail): TranslationKey {
    return CONDITION_LABEL_KEYS[item.technicalCondition];
  }

  readonly logisticsTone = logisticsTone;
  readonly conditionTone = conditionTone;

  currentPlacementLabel(item: ExtinguisherDetail): string {
    if (item.currentLocation !== null) {
      return `${item.currentLocation.name} (${item.currentLocation.code})`;
    }
    if (item.currentExternalParty !== null) {
      return `${item.currentExternalParty.name} (${item.currentExternalParty.code})`;
    }
    return '—';
  }

  targetLabel(): string {
    const value = this.form.getRawValue();
    if (value.destinationKind === 'EXTERNAL') {
      const provider = this.providers().find(
        (option) => option.id === value.providerId,
      );
      return provider === undefined
        ? this.i18n.translate('maintenance.send.targetPending')
        : `${provider.name} (${provider.code})`;
    }
    const workshop = this.workshops().find(
      (option) => option.id === value.workshopLocationId,
    );
    return workshop === undefined
      ? this.i18n.translate('maintenance.send.targetPending')
      : `${workshop.name} (${workshop.code})`;
  }

  requestConfirmation(): void {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    if (this.isUnavailable()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.hasOptionsForDestination()) {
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
      .send(prepared.item.id, prepared.body, newIdempotencyKey())
      .subscribe({
        next: (response) => {
          this.submitting.set(false);
          void this.router.navigate(
            ['/app/mantenimiento', response.maintenanceOrder.id],
            { queryParams: { created: 'true' } },
          );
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
      kind: 'MAINTENANCE_SEND',
      extinguisherId: prepared.item.id,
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
    item: ExtinguisherDetail;
    body: SendToMaintenancePayload;
  } | null {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    const item = this.detail();
    if (
      item === null ||
      this.form.invalid ||
      this.isUnavailable() ||
      !this.hasOptionsForDestination()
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

    const body: SendToMaintenancePayload = {
      movedAt: movedAt.toISOString(),
      deliveredBy: value.deliveredBy.trim(),
      reason: value.reason.trim(),
      rowVersion: item.rowVersion,
    };

    if (value.destinationKind === 'EXTERNAL') {
      body.providerId = value.providerId;
    } else {
      body.workshopLocationId = value.workshopLocationId;
    }

    const expectedReturnDate = optionalText(value.expectedReturnDate);
    if (expectedReturnDate !== undefined) {
      body.expectedReturnDate = expectedReturnDate;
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

    return { item, body };
  }

  private applyDestinationValidators(
    kind: MaintenanceDestinationChoice,
    clearOther = true,
  ): void {
    const provider = this.form.controls.providerId;
    const workshop = this.form.controls.workshopLocationId;
    const documentRef = this.form.controls.documentRef;

    if (kind === 'EXTERNAL') {
      provider.setValidators([Validators.required]);
      workshop.clearValidators();
      documentRef.setValidators([Validators.required, optionalLength(1, 100)]);
      if (clearOther) {
        workshop.setValue('', { emitEvent: false });
      }
    } else {
      workshop.setValidators([Validators.required]);
      provider.clearValidators();
      documentRef.setValidators([optionalLength(1, 100)]);
      if (clearOther) {
        provider.setValue('', { emitEvent: false });
      }
    }
    provider.updateValueAndValidity({ emitEvent: false });
    workshop.updateValueAndValidity({ emitEvent: false });
    documentRef.updateValueAndValidity({ emitEvent: false });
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

    this.extinguishersApi
      .get(this.id)
      .pipe(
        switchMap((detail) =>
          forkJoin({
            detail: of(detail),
            locations: this.extinguishersApi.locations(),
            parties: this.partiesApi.listActive(),
          }),
        ),
      )
      .subscribe({
        next: ({ detail, locations, parties }) => {
          this.detail.set(detail);
          this.locations.set(locations.data);
          this.parties.set(parties.data);
          this.applyDefaultDestination();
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
        this.locations.set(buildLocationTree(cached.scope.locations));
        this.parties.set(scopeParties(cached.scope));
        this.applyDefaultDestination();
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

  /**
   * Si no hay proveedores pero sí talleres, el formulario arranca en el taller
   * interno para no obligar a corregir un destino inválido.
   */
  private applyDefaultDestination(): void {
    if (this.providers().length === 0 && this.workshops().length > 0) {
      this.form.controls.destinationKind.setValue('INTERNAL');
    }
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
