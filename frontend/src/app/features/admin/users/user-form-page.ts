import { Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AdminNavComponent } from '../admin-nav/admin-nav';
import { AdminApi } from '../admin.api';
import { RoleView, UserView } from '../admin.models';

type FormMode = 'create' | 'edit';

interface CreatedUser {
  user: UserView;
  temporaryPassword?: string;
  providedPassword: boolean;
}

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;

/** La contraseña es opcional: solo se valida cuando el administrador la escribe. */
const optionalPassword: ValidatorFn = (control) => {
  const value = control.value;
  if (typeof value !== 'string' || value === '') {
    return null;
  }
  if (value.length < PASSWORD_MIN_LENGTH) {
    return { minlength: true };
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    return { maxlength: true };
  }
  return null;
};

/**
 * Alta y edición de usuarios. El correo es inmutable y los roles propios no se
 * pueden cambiar: el backend rechaza el autobloqueo y aquí se refleja para que
 * la interfaz no ofrezca una acción que va a fallar.
 */
@Component({
  selector: 'app-user-form-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, AdminNavComponent],
  templateUrl: './user-form-page.html',
  styleUrls: ['../admin-page.scss'],
})
export class UserFormPage {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);

  readonly mode: FormMode =
    this.route.snapshot.data['mode'] === 'edit' ? 'edit' : 'create';
  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly canManage = computed(() => this.permissions.has('users.manage'));
  readonly isSelf = computed(
    () => this.mode === 'edit' && this.auth.user()?.id === this.id,
  );
  readonly rolesLocked = computed(() => this.isSelf());

  readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    fullName: [
      '',
      [Validators.required, Validators.maxLength(150)],
    ],
    password: ['', [optionalPassword]],
  });

  readonly loading = signal(this.mode === 'edit');
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly savedMessage = signal<string | null>(null);
  readonly created = signal<CreatedUser | null>(null);
  readonly roles = signal<RoleView[]>([]);
  readonly rolesError = signal<string | null>(null);
  readonly selectedRoles = signal<string[]>([]);
  readonly submitted = signal(false);

  readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  readonly passwordMaxLength = PASSWORD_MAX_LENGTH;

  constructor() {
    this.loadRoles();
    if (this.mode === 'edit') {
      this.loadUser();
    }
  }

  isRoleSelected(code: string): boolean {
    return this.selectedRoles().includes(code);
  }

  toggleRole(code: string, checked: boolean): void {
    if (this.rolesLocked()) {
      return;
    }
    this.selectedRoles.update((current) =>
      checked
        ? [...new Set([...current, code])].sort()
        : current.filter((item) => item !== code),
    );
  }

  showError(field: 'email' | 'fullName' | 'password'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || this.submitted());
  }

  retry(): void {
    this.loadUser();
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
    this.submitting.set(true);

    if (this.mode === 'create') {
      const password = value.password.trim();
      this.api
        .createUser({
          email: value.email.trim(),
          fullName: value.fullName.trim(),
          ...(password === '' ? {} : { password }),
          roleCodes: this.selectedRoles(),
        })
        .subscribe({
          next: (response) => {
            this.submitting.set(false);
            this.created.set({
              user: response.user,
              ...(response.temporaryPassword === undefined
                ? {}
                : { temporaryPassword: response.temporaryPassword }),
              providedPassword: password !== '',
            });
          },
          error: (error: unknown) => {
            this.submitting.set(false);
            this.submitError.set(this.errorText(error));
          },
        });
      return;
    }

    this.api
      .updateUser(this.id, {
        fullName: value.fullName.trim(),
        ...(this.rolesLocked() ? {} : { roleCodes: this.selectedRoles() }),
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.savedMessage.set(this.i18n.translate('admin.userForm.saved'));
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.submitError.set(this.errorText(error));
        },
      });
  }

  private loadUser(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getUser(this.id).subscribe({
      next: (user) => {
        this.form.patchValue(
          { email: user.email, fullName: user.fullName },
          { emitEvent: false },
        );
        this.selectedRoles.set([...user.roles].sort());
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(this.errorText(error));
        this.loading.set(false);
      },
    });
  }

  private loadRoles(): void {
    this.rolesError.set(null);
    this.api.listRoles().subscribe({
      next: (roles) => this.roles.set(roles),
      error: (error: unknown) => this.rolesError.set(this.errorText(error)),
    });
  }

  private errorText(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
