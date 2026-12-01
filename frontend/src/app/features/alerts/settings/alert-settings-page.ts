import { Component, DestroyRef, inject, signal } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  DUE_DATE_LABEL_KEYS,
  DueDateEventType,
} from '../../extinguishers/extinguisher.models';
import { AlertsApi } from '../alerts.api';
import { AlertSetting } from '../alerts.models';

interface SettingRow {
  eventType: DueDateEventType;
  form: FormGroup<{
    enabled: FormControl<boolean>;
    /** `<input type="number">` entrega números; vacío llega como cadena. */
    daysBefore: FormControl<string | number>;
  }>;
}

/**
 * Configuración de umbrales de alerta. No se siembran valores por defecto
 * (D-11): una categoría sin días configurados solo reporta vencido, vigente y
 * sin fecha, nunca "por vencer".
 */
@Component({
  selector: 'app-alert-settings-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, AppDatePipe],
  templateUrl: './alert-settings-page.html',
  styleUrl: './alert-settings-page.scss',
})
export class AlertSettingsPage {
  private readonly api = inject(AlertsApi);
  private readonly i18n = inject(I18nService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly settings = signal<AlertSetting[]>([]);
  readonly rows = signal<SettingRow[]>([]);
  readonly savingType = signal<DueDateEventType | null>(null);
  readonly savedType = signal<DueDateEventType | null>(null);
  readonly savingError = signal<string | null>(null);

  readonly dirtyTypes = signal<ReadonlySet<DueDateEventType>>(new Set());

  constructor() {
    this.load();
  }

  retry(): void {
    this.load();
  }

  labelKey(eventType: DueDateEventType): TranslationKey {
    return DUE_DATE_LABEL_KEYS[eventType];
  }

  fieldId(eventType: DueDateEventType, field: string): string {
    return `${field}-${eventType}`;
  }

  settingFor(eventType: DueDateEventType): AlertSetting | undefined {
    return this.settings().find((item) => item.eventType === eventType);
  }

  showError(row: SettingRow): boolean {
    const control = row.form.controls.daysBefore;
    return control.invalid && (control.touched || control.dirty);
  }

  isDirty(eventType: DueDateEventType): boolean {
    return this.dirtyTypes().has(eventType);
  }

  isSaving(eventType: DueDateEventType): boolean {
    return this.savingType() === eventType;
  }

  save(row: SettingRow): void {
    if (this.savingType() !== null) {
      return;
    }
    const control = row.form.controls.daysBefore;
    if (control.invalid) {
      control.markAsTouched();
      return;
    }

    const raw = String(control.value).trim();
    const daysBefore = raw === '' ? null : Number(raw);
    if (daysBefore !== null && (!Number.isInteger(daysBefore) || daysBefore < 0)) {
      control.markAsTouched();
      return;
    }

    this.savingError.set(null);
    this.savedType.set(null);
    this.savingType.set(row.eventType);

    this.api
      .updateSetting(row.eventType, {
        daysBefore,
        enabled: row.form.controls.enabled.value,
      })
      .subscribe({
        next: () => {
          this.savingType.set(null);
          this.savedType.set(row.eventType);
          row.form.markAsPristine();
          this.clearDirty(row.eventType);
          this.reloadSettings();
        },
        error: (error: unknown) => {
          this.savingType.set(null);
          this.savingError.set(
            error instanceof ApiClientError
              ? this.i18n.translateError(error)
              : this.i18n.translate('errors.generic'),
          );
        },
      });
  }

  private load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.savingError.set(null);
    this.savedType.set(null);

    this.api.getSettings().subscribe({
      next: (response) => {
        this.settings.set(response.data);
        this.rows.set(
          response.data.map((setting) => this.buildRow(setting)),
        );
        this.dirtyTypes.set(new Set());
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.settings.set([]);
        this.rows.set([]);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
        this.loading.set(false);
      },
    });
  }

  private reloadSettings(): void {
    this.api.getSettings().subscribe({
      next: (response) => this.settings.set(response.data),
      error: () => {
        // El cambio ya se guardó; la auditoría se refresca al recargar.
      },
    });
  }

  private buildRow(setting: AlertSetting): SettingRow {
    const row: SettingRow = {
      eventType: setting.eventType,
      form: this.formBuilder.group({
        enabled: this.formBuilder.nonNullable.control<boolean>(setting.enabled),
        daysBefore: this.formBuilder.nonNullable.control<string | number>(
          setting.daysBefore === null ? '' : setting.daysBefore,
          Validators.pattern(/^\d+$/),
        ),
      }),
    };

    row.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.markDirty(row.eventType);
        this.savedType.set(null);
      });

    return row;
  }

  private markDirty(eventType: DueDateEventType): void {
    this.dirtyTypes.update((current) => {
      const next = new Set(current);
      next.add(eventType);
      return next;
    });
  }

  private clearDirty(eventType: DueDateEventType): void {
    this.dirtyTypes.update((current) => {
      const next = new Set(current);
      next.delete(eventType);
      return next;
    });
  }
}
