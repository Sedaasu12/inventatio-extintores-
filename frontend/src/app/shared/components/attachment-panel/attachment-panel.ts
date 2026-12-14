import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiClientError } from '../../../core/api/api-error';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_ENTITY,
  ATTACHMENT_VOID_REASON_MAX,
  ATTACHMENT_VOID_REASON_MIN,
  type AttachmentEntityType,
  type AttachmentView,
  isAllowedAttachmentSize,
  isAllowedAttachmentType,
} from '../../../core/attachments/attachment.models';
import { AttachmentsApi } from '../../../core/attachments/attachments.api';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { AppNumberPipe } from '../../../core/i18n/number.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import type { StatusTone } from '../status-chip/status-chip';
import { StatusChipComponent } from '../status-chip/status-chip';

/**
 * Panel reutilizable de adjuntos de un servicio de mantenimiento o de una
 * inspecciÃ³n. El padre decide `canManage`; el servidor vuelve a autorizar cada
 * operaciÃ³n. Los archivos se validan por tipo y tamaÃ±o antes de enviarse, pero
 * la firma binaria se comprueba en el backend.
 */
@Component({
  selector: 'app-attachment-panel',
  imports: [FormsModule, TPipe, AppDatePipe, AppNumberPipe, StatusChipComponent],
  templateUrl: './attachment-panel.html',
  styleUrl: './attachment-panel.scss',
})
export class AttachmentPanelComponent {
  readonly entityType = input.required<AttachmentEntityType>();
  readonly entityId = input.required<string>();
  readonly canManage = input(false);

  private readonly api = inject(AttachmentsApi);
  private readonly i18n = inject(I18nService);
  private readonly fileInput =
    viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly attachments = signal<AttachmentView[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly uploadError = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);

  readonly voidingId = signal<string | null>(null);
  readonly voidReason = signal('');
  readonly voidError = signal<string | null>(null);
  readonly voidSaving = signal(false);

  readonly accept = ATTACHMENT_ACCEPT;
  readonly maxPerEntity = ATTACHMENT_MAX_PER_ENTITY;
  readonly maxSizeLabel = `${ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB`;

  readonly activeCount = computed(
    () => this.attachments().filter((item) => item.status === 'ACTIVE').length,
  );

  readonly canUpload = computed(
    () => this.canManage() && this.activeCount() < ATTACHMENT_MAX_PER_ENTITY,
  );

  constructor() {
    effect(() => {
      const entityType = this.entityType();
      const entityId = this.entityId();
      this.load(entityType, entityId);
    });
  }

  retry(): void {
    this.load(this.entityType(), this.entityId());
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0) ?? null;
    this.uploadError.set(null);
    this.successMessage.set(null);

    if (file === null) {
      this.selectedFile.set(null);
      return;
    }

    if (!isAllowedAttachmentSize(file.size)) {
      this.selectedFile.set(null);
      input.value = '';
      this.uploadError.set(
        this.i18n.translate('attachments.error.tooLarge', { max: this.maxSizeLabel }),
      );
      return;
    }

    if (file.type !== '' && !isAllowedAttachmentType(file.type)) {
      this.selectedFile.set(null);
      input.value = '';
      this.uploadError.set(this.i18n.translate('attachments.error.type'));
      return;
    }

    this.selectedFile.set(file);
  }

  clearFile(): void {
    this.selectedFile.set(null);
    this.uploadError.set(null);
    const input = this.fileInput()?.nativeElement;
    if (input !== undefined) {
      input.value = '';
    }
  }

  upload(): void {
    const file = this.selectedFile();
    if (file === null || this.uploading()) {
      return;
    }

    this.uploading.set(true);
    this.uploadError.set(null);
    this.successMessage.set(null);

    this.api.upload(this.entityType(), this.entityId(), file).subscribe({
      next: (created) => {
        this.attachments.update((rows) => [created, ...rows]);
        this.uploading.set(false);
        this.clearFile();
        this.successMessage.set(
          this.i18n.translate('attachments.success.uploaded'),
        );
      },
      error: (error: unknown) => {
        this.uploadError.set(this.messageFor(error));
        this.uploading.set(false);
      },
    });
  }

  download(item: AttachmentView): void {
    if (this.downloadingId() !== null) {
      return;
    }
    this.downloadingId.set(item.id);
    this.actionError.set(null);

    this.api.save(this.entityType(), this.entityId(), item).subscribe({
      next: () => this.downloadingId.set(null),
      error: (error: unknown) => {
        this.actionError.set(this.messageFor(error));
        this.downloadingId.set(null);
      },
    });
  }

  askVoid(item: AttachmentView): void {
    this.voidingId.set(item.id);
    this.voidReason.set('');
    this.voidError.set(null);
    this.successMessage.set(null);
  }

  cancelVoid(): void {
    this.voidingId.set(null);
    this.voidReason.set('');
    this.voidError.set(null);
  }

  confirmVoid(item: AttachmentView): void {
    if (this.voidSaving()) {
      return;
    }
    const reason = this.voidReason().trim();
    if (reason.length < ATTACHMENT_VOID_REASON_MIN) {
      this.voidError.set(
        this.i18n.translate('attachments.void.reasonTooShort', {
          min: ATTACHMENT_VOID_REASON_MIN,
        }),
      );
      return;
    }
    if (reason.length > ATTACHMENT_VOID_REASON_MAX) {
      this.voidError.set(
        this.i18n.translate('attachments.void.reasonTooLong', {
          max: ATTACHMENT_VOID_REASON_MAX,
        }),
      );
      return;
    }

    this.voidSaving.set(true);
    this.voidError.set(null);

    this.api
      .void(this.entityType(), this.entityId(), item.id, reason)
      .subscribe({
        next: (updated) => {
          this.attachments.update((rows) =>
            rows.map((row) => (row.id === updated.id ? updated : row)),
          );
          this.voidSaving.set(false);
          this.cancelVoid();
          this.successMessage.set(
            this.i18n.translate('attachments.success.voided'),
          );
        },
        error: (error: unknown) => {
          this.voidError.set(this.messageFor(error));
          this.voidSaving.set(false);
        },
      });
  }

  statusKey(item: AttachmentView): 'attachments.status.ACTIVE' | 'attachments.status.VOIDED' {
    return item.status === 'ACTIVE'
      ? 'attachments.status.ACTIVE'
      : 'attachments.status.VOIDED';
  }

  statusTone(item: AttachmentView): StatusTone {
    return item.status === 'ACTIVE' ? 'success' : 'neutral';
  }

  isVoiding(item: AttachmentView): boolean {
    return this.voidingId() === item.id;
  }

  private load(entityType: AttachmentEntityType, entityId: string): void {
    if (entityId === '') {
      this.loading.set(false);
      this.loadError.set(this.i18n.translate('errors.generic'));
      return;
    }

    this.loading.set(true);
    this.loadError.set(null);

    this.api.list(entityType, entityId).subscribe({
      next: (rows) => {
        this.attachments.set(rows);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.attachments.set([]);
        this.loadError.set(this.messageFor(error));
        this.loading.set(false);
      },
    });
  }

  private messageFor(error: unknown): string {
    return error instanceof ApiClientError
      ? this.i18n.translateError(error)
      : this.i18n.translate('errors.generic');
  }
}
