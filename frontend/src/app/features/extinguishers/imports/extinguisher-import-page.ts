import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import type { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { AppNumberPipe } from '../../../core/i18n/number.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { ExtinguishersApi } from '../extinguishers.api';
import {
  IMPORT_COLUMNS,
  IMPORT_CONFIRM_STATUS_LABEL_KEYS,
  IMPORT_FORMATS,
  IMPORT_FORMAT_LABEL_KEYS,
  IMPORT_LOCATION_TYPE_LABEL_KEYS,
  IMPORT_MAX_FILE_BYTES,
  IMPORT_ROW_STATUS_LABEL_KEYS,
  IMPORT_VISIBLE_ROWS,
  ImportConfirmReport,
  ImportConfirmStatus,
  ImportDryRunReport,
  ImportDryRunRow,
  ImportFormat,
  ImportRequest,
  ImportRowStatus,
  isImportFormat,
} from './import.models';

type FieldName = 'format' | 'receivedBy' | 'documentRef' | 'reason';

interface PreviewSnapshot {
  file: File;
  request: ImportRequest;
  token: string;
}

const FORMAT_OPTIONS = IMPORT_FORMATS.map((value) => ({
  value,
  labelKey: IMPORT_FORMAT_LABEL_KEYS[value],
}));

function byteLabel(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/**
 * Carga inicial de extintores desde CSV o JSON (D-24). Es una conciliación:
 * primero se previsualiza el archivo y solo después se confirma con el
 * comprobante del dry-run. La página no interpreta reglas de negocio; muestra
 * el reporte por fila que devuelve el servidor.
 */
@Component({
  selector: 'app-extinguisher-import-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    AppDatePipe,
    AppNumberPipe,
    StatusChipComponent,
  ],
  templateUrl: './extinguisher-import-page.html',
  styleUrl: './extinguisher-import-page.scss',
})
export class ExtinguisherImportPage {
  private readonly api = inject(ExtinguishersApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly form = this.formBuilder.nonNullable.group({
    format: ['CSV' as ImportFormat, [Validators.required]],
    receivedBy: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    documentRef: ['', [Validators.required, Validators.maxLength(100)]],
    reason: [
      '',
      [Validators.required, Validators.minLength(5), Validators.maxLength(500)],
    ],
  });

  readonly file = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly previewing = signal(false);
  readonly confirming = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly errorReference = signal<string | null>(null);
  readonly report = signal<ImportDryRunReport | null>(null);
  readonly confirmation = signal<ImportConfirmReport | null>(null);

  private snapshot: PreviewSnapshot | null = null;

  readonly canImport = computed(() =>
    this.permissions.has('extinguishers.create'),
  );

  readonly canConfirm = computed(() => {
    const report = this.report();
    return (
      this.snapshot !== null &&
      report !== null &&
      report.summary.validRows > 0 &&
      this.confirmation() === null &&
      !this.confirming()
    );
  });

  readonly canPreview = computed(() => !this.previewing() && !this.confirming());

  readonly formatOptions = FORMAT_OPTIONS;
  readonly maxFileLabel = byteLabel(IMPORT_MAX_FILE_BYTES);
  readonly visibleRows = IMPORT_VISIBLE_ROWS;

  readonly dryRows = computed<ImportDryRunRow[]>(
    () => this.report()?.rows.slice(0, IMPORT_VISIBLE_ROWS) ?? [],
  );

  readonly hiddenDryRows = computed(() =>
    Math.max(0, (this.report()?.rows.length ?? 0) - IMPORT_VISIBLE_ROWS),
  );

  readonly confirmRows = computed(() =>
    this.confirmation()?.rows.slice(0, IMPORT_VISIBLE_ROWS) ?? [],
  );

  readonly hiddenConfirmRows = computed(() =>
    Math.max(0, (this.confirmation()?.rows.length ?? 0) - IMPORT_VISIBLE_ROWS),
  );

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.invalidatePreview();
      this.errorMessage.set(null);
      this.errorReference.set(null);
    });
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

  rowStatusKey(status: ImportRowStatus): TranslationKey {
    return IMPORT_ROW_STATUS_LABEL_KEYS[status];
  }

  confirmStatusKey(status: ImportConfirmStatus): TranslationKey {
    return IMPORT_CONFIRM_STATUS_LABEL_KEYS[status];
  }

  rowTone(status: ImportRowStatus): StatusTone {
    return status === 'VALID' ? 'success' : 'danger';
  }

  confirmTone(status: ImportConfirmStatus): StatusTone {
    if (status === 'IMPORTED' || status === 'REPLAYED') {
      return 'success';
    }
    return status === 'FAILED' ? 'danger' : 'neutral';
  }

  locationTypeKey(type: 'ALMACEN' | 'AREA'): TranslationKey {
    return IMPORT_LOCATION_TYPE_LABEL_KEYS[type];
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const selected = input.files?.item(0) ?? null;
    if (selected === null) {
      this.file.set(null);
      this.fileError.set(null);
      this.invalidatePreview();
      return;
    }
    if (selected.size > IMPORT_MAX_FILE_BYTES) {
      input.value = '';
      this.file.set(null);
      this.fileError.set(
        this.i18n.translate('imports.errors.fileTooLarge', {
          max: this.maxFileLabel,
        }),
      );
      this.invalidatePreview();
      return;
    }
    this.fileError.set(null);
    this.file.set(selected);
    this.invalidatePreview();
  }

  clearFile(): void {
    const input = this.fileInput()?.nativeElement;
    if (input !== undefined) {
      input.value = '';
    }
    this.file.set(null);
    this.fileError.set(null);
    this.invalidatePreview();
  }

  preview(): void {
    if (this.previewing() || this.confirming()) {
      return;
    }

    this.submitted.set(true);
    this.errorMessage.set(null);
    this.errorReference.set(null);

    const file = this.file();
    if (file === null) {
      this.fileError.set(this.i18n.translate('imports.errors.fileRequired'));
    }
    if (file === null || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const request = this.requestFromForm();
    this.previewing.set(true);
    this.api.importDryRun(file, request).subscribe({
      next: (report) => {
        this.previewing.set(false);
        this.report.set(report);
        this.confirmation.set(null);
        this.snapshot = { file, request, token: report.dryRunToken };
      },
      error: (error: unknown) => {
        this.previewing.set(false);
        this.report.set(null);
        this.snapshot = null;
        this.presentError(error);
      },
    });
  }

  confirm(): void {
    const snapshot = this.snapshot;
    const report = this.report();
    if (snapshot === null || report === null || !this.canConfirm()) {
      return;
    }

    this.confirming.set(true);
    this.errorMessage.set(null);
    this.errorReference.set(null);
    this.api
      .confirmImport(snapshot.file, {
        ...snapshot.request,
        dryRunToken: snapshot.token,
      })
      .subscribe({
        next: (confirmation) => {
          this.confirming.set(false);
          this.confirmation.set(confirmation);
        },
        error: (error: unknown) => {
          this.confirming.set(false);
          this.presentError(error);
        },
      });
  }

  reset(): void {
    this.form.reset({
      format: 'CSV',
      receivedBy: '',
      documentRef: '',
      reason: '',
    });
    this.file.set(null);
    this.fileError.set(null);
    this.submitted.set(false);
    this.report.set(null);
    this.confirmation.set(null);
    this.snapshot = null;
    this.errorMessage.set(null);
    this.errorReference.set(null);
  }

  /** Plantilla CSV con las columnas estables; el backend rechaza otras. */
  templateCsv(): string {
    return `${IMPORT_COLUMNS.join(',')}\r\n`;
  }

  downloadTemplate(): void {
    const blob = new Blob(['\uFEFF', this.templateCsv()], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'plantilla-carga-inicial.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private requestFromForm(): ImportRequest {
    const value = this.form.getRawValue();
    if (!isImportFormat(value.format)) {
      throw new Error('Formato de importación no válido');
    }
    return {
      format: value.format,
      receivedBy: value.receivedBy.trim(),
      documentRef: value.documentRef.trim(),
      reason: value.reason.trim(),
    };
  }

  private invalidatePreview(): void {
    this.snapshot = null;
    this.report.set(null);
    this.confirmation.set(null);
  }

  private presentError(error: unknown): void {
    if (!(error instanceof ApiClientError)) {
      this.errorMessage.set(this.i18n.translate('errors.generic'));
      return;
    }
    this.errorReference.set(error.requestId ?? null);
    this.errorMessage.set(this.i18n.translateError(error));
  }
}
