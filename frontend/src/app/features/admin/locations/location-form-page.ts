import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClientError } from '../../../core/api/api-error';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  LOCATION_TYPE_LABEL_KEYS,
  LocationType,
} from '../../extinguishers/extinguisher.models';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { LocationsApi } from './locations.api';
import {
  LocationDetail,
  LocationParent,
  LOCATION_TYPES,
  parentOptions,
} from './locations.models';

type FormMode = 'create' | 'edit';

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 150;
const ADDRESS_MAX_LENGTH = 255;

/**
 * Alta y edición de ubicaciones. El tipo y la sede padre solo se eligen al
 * crear: el backend no permite cambiarlos y el MVP no ofrece una acción que
 * vaya a rechazarse. El código lo genera el servidor.
 */
@Component({
  selector: 'app-location-form-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, AdminNavComponent],
  templateUrl: './location-form-page.html',
  styleUrls: ['../admin-page.scss'],
})
export class LocationFormPage {
  private readonly api = inject(LocationsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly mode: FormMode =
    this.route.snapshot.data['mode'] === 'edit' ? 'edit' : 'create';
  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly canManage = computed(() =>
    this.permissions.has('locations.manage'),
  );

  readonly form = this.formBuilder.nonNullable.group({
    name: [
      '',
      [
        Validators.required,
        Validators.minLength(NAME_MIN_LENGTH),
        Validators.maxLength(NAME_MAX_LENGTH),
      ],
    ],
    type: ['ALMACEN' as LocationType, [Validators.required]],
    parentId: [''],
    address: ['', [Validators.maxLength(ADDRESS_MAX_LENGTH)]],
  });

  readonly loading = signal(this.mode === 'edit');
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly savedMessage = signal<string | null>(null);
  readonly created = signal<LocationDetail | null>(null);
  readonly parentOptions = signal<LocationParent[]>([]);
  readonly parentOptionsError = signal<string | null>(null);
  readonly existingParent = signal<LocationParent | null>(null);
  readonly submitted = signal(false);

  readonly nameMinLength = NAME_MIN_LENGTH;
  readonly nameMaxLength = NAME_MAX_LENGTH;
  readonly addressMaxLength = ADDRESS_MAX_LENGTH;
  readonly typeLabelKeys = LOCATION_TYPE_LABEL_KEYS;
  readonly typeOptions = LOCATION_TYPES;

  constructor() {
    if (this.mode === 'create') {
      this.loadParentOptions();
    } else {
      this.loadLocation();
    }

    this.form.controls.type.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((type) => {
        if (type === 'SEDE') {
          this.form.controls.parentId.setValue('');
        }
      });
  }

  requiresParent(): boolean {
    return this.form.controls.type.value !== 'SEDE';
  }

  showNameError(): boolean {
    const control = this.form.controls.name;
    return control.invalid && (control.touched || this.submitted());
  }

  showAddressError(): boolean {
    const control = this.form.controls.address;
    return control.invalid && (control.touched || this.submitted());
  }

  showParentError(): boolean {
    return (
      this.mode === 'create' &&
      this.requiresParent() &&
      this.form.controls.parentId.value === '' &&
      this.submitted()
    );
  }

  retry(): void {
    if (this.mode === 'edit') {
      this.loadLocation();
    } else {
      this.loadParentOptions();
    }
  }

  submit(): void {
    if (this.submitting() || !this.canManage()) {
      return;
    }
    this.submitted.set(true);
    this.savedMessage.set(null);
    this.submitError.set(null);

    if (this.form.invalid || this.showParentError()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    if (value.type === 'SEDE') {
      this.form.controls.parentId.setValue('', { emitEvent: false });
    }
    const name = value.name.trim();
    const address = value.address.trim();
    this.submitting.set(true);

    if (this.mode === 'create') {
      this.api
        .create({
          name,
          type: value.type,
          parentId:
            value.type === 'SEDE' ? null : value.parentId,
          address: address === '' ? null : address,
        })
        .subscribe({
          next: (location) => {
            this.submitting.set(false);
            this.created.set(location);
          },
          error: (error: unknown) => {
            this.submitting.set(false);
            this.submitError.set(this.errorText(error));
          },
        });
      return;
    }

    this.api
      .update(this.id, {
        name,
        address: address === '' ? null : address,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.savedMessage.set(
            this.i18n.translate('admin.locationForm.saved'),
          );
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.submitError.set(this.errorText(error));
        },
      });
  }

  private loadLocation(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.get(this.id).subscribe({
      next: (location) => {
        this.form.patchValue(
          {
            name: location.name,
            type: location.type,
            parentId: location.parentId ?? '',
            address: location.address ?? '',
          },
          { emitEvent: false },
        );
        this.existingParent.set(location.parent);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private loadParentOptions(): void {
    this.parentOptionsError.set(null);
    this.api.tree().subscribe({
      next: (response) =>
        this.parentOptions.set(parentOptions(response.data)),
      error: (error: unknown) =>
        this.parentOptionsError.set(this.errorText(error)),
    });
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
