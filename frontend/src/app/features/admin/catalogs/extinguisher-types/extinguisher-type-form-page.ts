import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../../core/api/api-error';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TPipe } from '../../../../core/i18n/t.pipe';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { CapacityUnit } from '../../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../../admin-nav/admin-nav';
import { CatalogsApi } from '../catalogs.api';
import { CatalogsNavComponent } from '../catalogs-nav/catalogs-nav';
import {
  CAPACITY_UNIT_LABEL_KEYS,
  CAPACITY_UNITS,
  ExtinguisherTypeView,
} from '../catalogs.models';

type FormMode = 'create' | 'edit';

const CODE_MIN_LENGTH = 2;
const CODE_MAX_LENGTH = 20;
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 100;
const AGENT_MIN_LENGTH = 1;
const AGENT_MAX_LENGTH = 60;
const CAPACITY_MIN = 0.01;
const CAPACITY_MAX = 99999999.99;
const USEFUL_LIFE_MIN = 1;
const USEFUL_LIFE_MAX = 65535;
const DESCRIPTION_MAX_LENGTH = 500;

const integerValidator: ValidatorFn = (control) => {
  const value = control.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return typeof value === 'number' && Number.isInteger(value)
    ? null
    : { integer: true };
};

const maxTwoDecimalsValidator: ValidatorFn = (control) => {
  const value = control.value;
  if (typeof value !== 'number') {
    return null;
  }
  const fraction = String(value).split('.')[1] ?? '';
  return fraction.length <= 2 ? null : { decimals: true };
};

/**
 * Alta y edición de tipos de extintor. El código solo se define al crear y no
 * se puede modificar. Cambiar la vida útil hace que el servidor recalcule los
 * vencimientos del equipo de los extintores de ese tipo; no se inventan fechas.
 */
@Component({
  selector: 'app-extinguisher-type-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AdminNavComponent,
    CatalogsNavComponent,
  ],
  templateUrl: './extinguisher-type-form-page.html',
  styleUrls: ['../../admin-page.scss', '../catalogs-page.scss'],
})
export class ExtinguisherTypeFormPage {
  private readonly api = inject(CatalogsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly mode: FormMode =
    this.route.snapshot.data['mode'] === 'edit' ? 'edit' : 'create';
  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly canManage = computed(() => this.permissions.has('catalogs.manage'));

  readonly form = this.formBuilder.nonNullable.group({
    code: [
      '',
      [
        Validators.required,
        Validators.minLength(CODE_MIN_LENGTH),
        Validators.maxLength(CODE_MAX_LENGTH),
      ],
    ],
    name: [
      '',
      [
        Validators.required,
        Validators.minLength(NAME_MIN_LENGTH),
        Validators.maxLength(NAME_MAX_LENGTH),
      ],
    ],
    agent: [
      '',
      [
        Validators.required,
        Validators.minLength(AGENT_MIN_LENGTH),
        Validators.maxLength(AGENT_MAX_LENGTH),
      ],
    ],
    nominalCapacity: [
      null as number | null,
      [
        Validators.required,
        Validators.min(CAPACITY_MIN),
        Validators.max(CAPACITY_MAX),
        maxTwoDecimalsValidator,
      ],
    ],
    capacityUnit: ['KG' as CapacityUnit, [Validators.required]],
    usefulLifeYears: [
      null as number | null,
      [
        Validators.min(USEFUL_LIFE_MIN),
        Validators.max(USEFUL_LIFE_MAX),
        integerValidator,
      ],
    ],
    description: ['', [Validators.maxLength(DESCRIPTION_MAX_LENGTH)]],
    active: [true],
  });

  readonly loading = signal(this.mode === 'edit');
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly savedMessage = signal<string | null>(null);
  readonly created = signal<ExtinguisherTypeView | null>(null);
  readonly submitted = signal(false);

  readonly codeMinLength = CODE_MIN_LENGTH;
  readonly codeMaxLength = CODE_MAX_LENGTH;
  readonly nameMinLength = NAME_MIN_LENGTH;
  readonly nameMaxLength = NAME_MAX_LENGTH;
  readonly agentMaxLength = AGENT_MAX_LENGTH;
  readonly capacityMin = CAPACITY_MIN;
  readonly capacityMax = CAPACITY_MAX;
  readonly usefulLifeMin = USEFUL_LIFE_MIN;
  readonly usefulLifeMax = USEFUL_LIFE_MAX;
  readonly descriptionMaxLength = DESCRIPTION_MAX_LENGTH;
  readonly capacityUnits = CAPACITY_UNITS;
  readonly capacityUnitKeys = CAPACITY_UNIT_LABEL_KEYS;

  constructor() {
    if (this.mode === 'edit') {
      this.loadType();
    }
  }

  showCodeError(): boolean {
    const control = this.form.controls.code;
    return control.invalid && (control.touched || this.submitted());
  }

  showNameError(): boolean {
    const control = this.form.controls.name;
    return control.invalid && (control.touched || this.submitted());
  }

  showAgentError(): boolean {
    const control = this.form.controls.agent;
    return control.invalid && (control.touched || this.submitted());
  }

  showCapacityError(): boolean {
    const control = this.form.controls.nominalCapacity;
    return control.invalid && (control.touched || this.submitted());
  }

  showUsefulLifeError(): boolean {
    const control = this.form.controls.usefulLifeYears;
    return control.invalid && (control.touched || this.submitted());
  }

  showDescriptionError(): boolean {
    const control = this.form.controls.description;
    return control.invalid && (control.touched || this.submitted());
  }

  retry(): void {
    this.loadType();
  }

  submit(): void {
    if (this.submitting() || !this.canManage()) {
      return;
    }
    this.submitted.set(true);
    this.savedMessage.set(null);
    this.submitError.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const name = value.name.trim();
    const agent = value.agent.trim();
    const description = value.description.trim();
    const capacity = value.nominalCapacity;

    if (capacity === null) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);

    if (this.mode === 'create') {
      this.api
        .createType({
          code: value.code.trim(),
          name,
          agent,
          nominalCapacity: capacity,
          capacityUnit: value.capacityUnit,
          usefulLifeYears: value.usefulLifeYears ?? null,
          description: description === '' ? null : description,
        })
        .subscribe({
          next: (type) => {
            this.submitting.set(false);
            this.created.set(type);
          },
          error: (error: unknown) => {
            this.submitting.set(false);
            this.submitError.set(this.errorText(error));
          },
        });
      return;
    }

    this.api
      .updateType(this.id, {
        name,
        agent,
        nominalCapacity: capacity,
        capacityUnit: value.capacityUnit,
        usefulLifeYears: value.usefulLifeYears ?? null,
        description: description === '' ? null : description,
        active: value.active,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.savedMessage.set(
            this.i18n.translate('admin.catalogTypes.saved'),
          );
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.submitError.set(this.errorText(error));
        },
      });
  }

  private loadType(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getType(this.id).subscribe({
      next: (type) => {
        this.form.patchValue({
          code: type.code,
          name: type.name,
          agent: type.agent,
          nominalCapacity: Number(type.nominalCapacity),
          capacityUnit: type.capacityUnit,
          usefulLifeYears: type.usefulLifeYears,
          description: type.description ?? '',
          active: type.active,
        });
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
