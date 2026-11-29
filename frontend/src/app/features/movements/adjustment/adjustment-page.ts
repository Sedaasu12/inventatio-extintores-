import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of, switchMap } from 'rxjs';
import { ApiClientError, ERROR_CODES } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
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
import { ExternalPartiesApi } from '../external-parties.api';
import { MovementsApi } from '../movements.api';
import { defaultMovedAt } from '../movement-datetime';
import { newIdempotencyKey } from '../movement-idempotency';
import {
  AdjustmentPlacement,
  AdjustMovementPayload,
  ExternalPartyOption,
  Movement,
  defaultMovementFilters,
} from '../movements.models';

type FieldName =
  | 'placementType'
  | 'locationId'
  | 'externalPartyId'
  | 'movedAt'
  | 'authorizedBy'
  | 'reason'
  | 'documentRef'
  | 'correctsMovementId'
  | 'notes';

interface LocationGroup {
  sede: LocationNode;
  options: LocationNode[];
}

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Ajuste excepcional de colocación (`movements.adjust`, solo ADMIN).
 *
 * No edita la ficha: registra un movimiento `AJUSTE` con evidencia y, si el
 * activo estaba dado de baja, exige indicar la baja que se corrige para
 * reactivarlo. La sede no es una colocación válida y un extintor no operativo
 * no puede ajustarse a un área.
 */
@Component({
  selector: 'app-adjustment-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    ConfirmDialogComponent,
    StatusChipComponent,
  ],
  templateUrl: './adjustment-page.html',
  styleUrl: './adjustment-page.scss',
})
export class AdjustmentPage {
  private readonly api = inject(MovementsApi);
  private readonly extinguishersApi = inject(ExtinguishersApi);
  private readonly partiesApi = inject(ExternalPartiesApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly form = this.formBuilder.nonNullable.group({
    placementType: ['INTERNAL' as AdjustmentPlacement, [Validators.required]],
    locationId: [''],
    externalPartyId: [''],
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
    correctsMovementId: [''],
    notes: ['', [Validators.maxLength(2000)]],
  });

  readonly detail = signal<ExtinguisherDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly parties = signal<ExternalPartyOption[]>([]);
  readonly bajaMovements = signal<Movement[]>([]);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly confirmOpen = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly submitError = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly showReload = signal(false);

  readonly isRetired = computed(
    () => this.detail()?.logisticsStatus === 'DADO_DE_BAJA',
  );

  readonly placement = computed<AdjustmentPlacement>(
    () => this.form.controls.placementType.value,
  );

  /** La sede no es colocación y el área no admite un activo no operativo. */
  readonly locationGroups = computed<LocationGroup[]>(() => {
    const item = this.detail();
    const currentId = item?.currentLocation?.id ?? '';
    const allowArea = item?.technicalCondition !== 'NO_OPERATIVO';

    return this.locations()
      .map((sede) => ({
        sede,
        options: sede.children.filter(
          (option) =>
            option.type !== 'SEDE' &&
            option.id !== currentId &&
            (allowArea || option.type !== 'AREA'),
        ),
      }))
      .filter((group) => group.options.length > 0);
  });

  readonly hasInternalTargets = computed(
    () => this.locationGroups().length > 0,
  );

  readonly partyOptions = computed<ExternalPartyOption[]>(() => {
    const currentId = this.detail()?.currentExternalParty?.id ?? '';
    return this.parties().filter((party) => party.id !== currentId);
  });

  readonly hasExternalTargets = computed(() => this.partyOptions().length > 0);

  readonly conditionBlocksAreas = computed(
    () => this.detail()?.technicalCondition === 'NO_OPERATIVO',
  );

  readonly confirmMessage = computed(() =>
    this.i18n.translate('adjustment.confirmMessage', {
      assetCode: this.detail()?.assetCode ?? '',
      target: this.targetLabel(),
    }),
  );

  constructor() {
    this.form.controls.placementType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((placement) => this.applyPlacementValidators(placement));
    this.applyPlacementValidators(
      this.form.controls.placementType.value,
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
    return this.i18n.translate('adjustment.currentPlacementNone');
  }

  targetLabel(): string {
    const value = this.form.getRawValue();
    if (value.placementType === 'INTERNAL') {
      for (const group of this.locationGroups()) {
        const match = group.options.find(
          (option) => option.id === value.locationId,
        );
        if (match !== undefined) {
          return `${match.name} (${match.code})`;
        }
      }
      return this.i18n.translate('adjustment.targetPending');
    }
    const party = this.partyOptions().find(
      (option) => option.id === value.externalPartyId,
    );
    return party === undefined
      ? this.i18n.translate('adjustment.targetPending')
      : `${party.name} (${party.code})`;
  }

  requestConfirmation(): void {
    this.submitted.set(true);
    this.submitError.set(null);
    this.errorReference.set(null);
    this.showReload.set(false);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.hasTargetForPlacement()) {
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
    if (item === null || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.hasTargetForPlacement()) {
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

    const payload: AdjustMovementPayload = {
      placementType: value.placementType,
      movedAt: movedAt.toISOString(),
      authorizedBy: value.authorizedBy.trim(),
      reason: value.reason.trim(),
      documentRef: value.documentRef.trim(),
      rowVersion: item.rowVersion,
    };

    if (value.placementType === 'INTERNAL') {
      payload.locationId = value.locationId;
    } else {
      payload.externalPartyId = value.externalPartyId;
    }

    const correctsMovementId = optionalText(value.correctsMovementId);
    if (correctsMovementId !== undefined) {
      payload.correctsMovementId = correctsMovementId;
    }
    const notes = optionalText(value.notes);
    if (notes !== undefined) {
      payload.notes = notes;
    }

    this.submitting.set(true);
    this.api.adjust(item.id, payload, newIdempotencyKey()).subscribe({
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

  private hasTargetForPlacement(): boolean {
    return this.placement() === 'INTERNAL'
      ? this.hasInternalTargets()
      : this.hasExternalTargets();
  }

  private applyPlacementValidators(
    placement: AdjustmentPlacement,
    clearOther = true,
  ): void {
    const location = this.form.controls.locationId;
    const party = this.form.controls.externalPartyId;

    if (placement === 'INTERNAL') {
      location.setValidators([Validators.required]);
      party.clearValidators();
      if (clearOther) {
        party.setValue('', { emitEvent: false });
      }
    } else {
      party.setValidators([Validators.required]);
      location.clearValidators();
      if (clearOther) {
        location.setValue('', { emitEvent: false });
      }
    }
    location.updateValueAndValidity({ emitEvent: false });
    party.updateValueAndValidity({ emitEvent: false });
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
            bajas:
              detail.logisticsStatus === 'DADO_DE_BAJA'
                ? this.api.listByExtinguisher(detail.id, {
                    ...defaultMovementFilters(),
                    type: 'BAJA',
                  })
                : of(null),
          }),
        ),
      )
      .subscribe({
        next: ({ detail, locations, parties, bajas }) => {
          this.detail.set(detail);
          this.locations.set(locations.data);
          this.parties.set(parties.data);
          this.bajaMovements.set(bajas?.data ?? []);
          this.applyReactivationRule(detail, bajas?.data ?? []);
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

  /** Reactivar exige indicar la baja corregida; se preselecciona si es única. */
  private applyReactivationRule(
    detail: ExtinguisherDetail,
    bajas: Movement[],
  ): void {
    const control = this.form.controls.correctsMovementId;
    if (detail.logisticsStatus === 'DADO_DE_BAJA') {
      control.setValidators([Validators.required]);
      if (bajas.length === 1) {
        control.setValue(bajas[0].id, { emitEvent: false });
      }
    } else {
      control.clearValidators();
      control.setValue('', { emitEvent: false });
    }
    control.updateValueAndValidity({ emitEvent: false });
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
