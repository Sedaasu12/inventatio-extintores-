import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../../core/api/api-error';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TPipe } from '../../../../core/i18n/t.pipe';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { AdminNavComponent } from '../../admin-nav/admin-nav';
import { CatalogsApi } from '../catalogs.api';
import { CatalogsNavComponent } from '../catalogs-nav/catalogs-nav';
import {
  EXTERNAL_PARTY_TYPE_LABEL_KEYS,
  EXTERNAL_PARTY_TYPES,
  ExternalPartyType,
  ExternalPartyView,
} from '../catalogs.models';

type FormMode = 'create' | 'edit';

const CODE_MIN_LENGTH = 2;
const CODE_MAX_LENGTH = 30;
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 150;
const TAX_ID_MAX_LENGTH = 20;
const CONTACT_MAX_LENGTH = 150;
const PHONE_MAX_LENGTH = 30;
const EMAIL_MAX_LENGTH = 255;
const ADDRESS_MAX_LENGTH = 255;

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Alta y edición de contrapartes externas. El código solo se define al crear.
 * El tipo se puede corregir en cualquier momento y la desactivación conserva
 * las órdenes y extintores que ya la referencian.
 */
@Component({
  selector: 'app-external-party-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AdminNavComponent,
    CatalogsNavComponent,
  ],
  templateUrl: './external-party-form-page.html',
  styleUrls: ['../../admin-page.scss', '../catalogs-page.scss'],
})
export class ExternalPartyFormPage {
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
    partyType: ['PROVEEDOR_MANTENIMIENTO' as ExternalPartyType, [Validators.required]],
    taxId: ['', [Validators.maxLength(TAX_ID_MAX_LENGTH)]],
    contactName: ['', [Validators.maxLength(CONTACT_MAX_LENGTH)]],
    phone: ['', [Validators.maxLength(PHONE_MAX_LENGTH)]],
    email: ['', [Validators.maxLength(EMAIL_MAX_LENGTH), Validators.email]],
    address: ['', [Validators.maxLength(ADDRESS_MAX_LENGTH)]],
    notes: [''],
    active: [true],
  });

  readonly loading = signal(this.mode === 'edit');
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly savedMessage = signal<string | null>(null);
  readonly created = signal<ExternalPartyView | null>(null);
  readonly submitted = signal(false);

  readonly codeMinLength = CODE_MIN_LENGTH;
  readonly codeMaxLength = CODE_MAX_LENGTH;
  readonly nameMinLength = NAME_MIN_LENGTH;
  readonly nameMaxLength = NAME_MAX_LENGTH;
  readonly taxIdMaxLength = TAX_ID_MAX_LENGTH;
  readonly contactMaxLength = CONTACT_MAX_LENGTH;
  readonly phoneMaxLength = PHONE_MAX_LENGTH;
  readonly emailMaxLength = EMAIL_MAX_LENGTH;
  readonly addressMaxLength = ADDRESS_MAX_LENGTH;
  readonly partyTypes = EXTERNAL_PARTY_TYPES;
  readonly partyTypeKeys = EXTERNAL_PARTY_TYPE_LABEL_KEYS;

  constructor() {
    if (this.mode === 'edit') {
      this.loadParty();
    }
  }

  showError(
    name:
      | 'code'
      | 'name'
      | 'taxId'
      | 'contactName'
      | 'phone'
      | 'email'
      | 'address',
  ): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  retry(): void {
    this.loadParty();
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
    const payload = {
      name: value.name.trim(),
      partyType: value.partyType,
      taxId: optionalText(value.taxId),
      contactName: optionalText(value.contactName),
      phone: optionalText(value.phone),
      email: optionalText(value.email),
      address: optionalText(value.address),
      notes: optionalText(value.notes),
    };
    this.submitting.set(true);

    if (this.mode === 'create') {
      this.api
        .createParty({ ...payload, code: value.code.trim() })
        .subscribe({
          next: (party) => {
            this.submitting.set(false);
            this.created.set(party);
          },
          error: (error: unknown) => {
            this.submitting.set(false);
            this.submitError.set(this.errorText(error));
          },
        });
      return;
    }

    this.api
      .updateParty(this.id, { ...payload, active: value.active })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.savedMessage.set(
            this.i18n.translate('admin.catalogParties.saved'),
          );
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.submitError.set(this.errorText(error));
        },
      });
  }

  private loadParty(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getParty(this.id).subscribe({
      next: (party) => {
        this.form.patchValue({
          code: party.code,
          name: party.name,
          partyType: party.partyType,
          taxId: party.taxId ?? '',
          contactName: party.contactName ?? '',
          phone: party.phone ?? '',
          email: party.email ?? '',
          address: party.address ?? '',
          notes: party.notes ?? '',
          active: party.active,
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
