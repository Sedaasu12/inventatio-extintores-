import {
  Component,
  ElementRef,
  OnDestroy,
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
import {
  CameraCaptureError,
  CameraCaptureService,
  type CameraErrorReason,
} from '../../../core/camera/camera-capture.service';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { type TranslationKey } from '../../../core/i18n/es-PE';
import { AppNumberPipe } from '../../../core/i18n/number.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import type { StatusTone } from '../status-chip/status-chip';
import { StatusChipComponent } from '../status-chip/status-chip';

type CameraState = 'idle' | 'starting' | 'active' | 'capturing' | 'error';

const CAMERA_ERROR_KEYS: Record<CameraErrorReason, TranslationKey> = {
  denied: 'attachments.camera.error.denied',
  unavailable: 'attachments.camera.error.unavailable',
  unsupported: 'attachments.camera.error.unsupported',
  tooLarge: 'attachments.camera.error.tooLarge',
  error: 'attachments.camera.error.generic',
};

/**
 * Panel reutilizable de adjuntos de un servicio de mantenimiento, una
 * inspección o un movimiento. El padre decide `canManage`; el servidor vuelve a
 * autorizar cada operación. Los archivos se validan por tipo y tamaño antes de
 * enviarse, pero la firma binaria se comprueba en el backend. Desde la fase 6
 * también permite capturar una foto con la cámara del dispositivo.
 */
@Component({
  selector: 'app-attachment-panel',
  imports: [FormsModule, TPipe, AppDatePipe, AppNumberPipe, StatusChipComponent],
  templateUrl: './attachment-panel.html',
  styleUrl: './attachment-panel.scss',
})
export class AttachmentPanelComponent implements OnDestroy {
  readonly entityType = input.required<AttachmentEntityType>();
  readonly entityId = input.required<string>();
  readonly canManage = input(false);

  private readonly api = inject(AttachmentsApi);
  private readonly camera = inject(CameraCaptureService);
  private readonly i18n = inject(I18nService);
  private readonly fileInput =
    viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private readonly cameraVideo =
    viewChild<ElementRef<HTMLVideoElement>>('cameraVideo');

  private stream: MediaStream | null = null;
  private previewObjectUrl: string | null = null;

  readonly attachments = signal<AttachmentView[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly uploadError = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);

  readonly cameraSupported = signal(false);
  readonly cameraState = signal<CameraState>('idle');
  readonly cameraError = signal<string | null>(null);
  readonly videoReady = signal(false);
  readonly previewUrl = signal<string | null>(null);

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

  /** Muestra el botón de cámara cuando no hay vista previa ni captura en curso. */
  readonly showCameraStart = computed(() => {
    const state = this.cameraState();
    return (
      (state === 'idle' || state === 'error') && this.previewUrl() === null
    );
  });

  constructor() {
    this.cameraSupported.set(this.camera.isSupported());

    effect(() => {
      const entityType = this.entityType();
      const entityId = this.entityId();
      this.load(entityType, entityId);
    });
  }

  ngOnDestroy(): void {
    this.stopStream();
    this.revokePreview();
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

    this.stopStream();
    this.revokePreview();
    this.cameraState.set('idle');
    this.cameraError.set(null);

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
    this.clearSelection();
    this.cancelCamera();
  }

  /**
   * Pide la cámara y muestra la vista previa. No solicita nada al cargar el
   * panel: solo se ejecuta desde la acción explícita del usuario.
   */
  async startCamera(): Promise<void> {
    const state = this.cameraState();
    if (
      !this.cameraSupported() ||
      state === 'starting' ||
      state === 'active' ||
      state === 'capturing'
    ) {
      return;
    }

    this.cameraError.set(null);
    this.uploadError.set(null);
    this.successMessage.set(null);
    this.clearSelection();
    this.cameraState.set('starting');
    this.videoReady.set(false);

    try {
      const stream = await this.camera.start();
      const video = this.cameraVideo()?.nativeElement;
      if (video === undefined) {
        this.camera.stop(stream);
        throw new CameraCaptureError('error', 'missing-video');
      }

      this.stream = stream;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Algunos navegadores bloquean la reproducción automática; la vista
        // previa sigue disponible y el usuario puede capturar igualmente.
      }
      this.cameraState.set('active');
    } catch (error: unknown) {
      this.stopStream();
      this.cameraState.set('error');
      this.cameraError.set(this.cameraMessage(error));
    }
  }

  /** Captura el fotograma, lo reduce y lo deja listo para subir. */
  async capturePhoto(): Promise<void> {
    if (this.cameraState() !== 'active') {
      return;
    }

    const video = this.cameraVideo()?.nativeElement;
    this.cameraError.set(null);
    this.cameraState.set('capturing');

    try {
      if (video === undefined) {
        throw new CameraCaptureError('error', 'missing-video');
      }
      const file = await this.camera.capture(video);
      this.stopStream();
      this.revokePreview();
      this.selectedFile.set(file);
      this.previewObjectUrl = URL.createObjectURL(file);
      this.previewUrl.set(this.previewObjectUrl);
      this.cameraState.set('idle');
      this.successMessage.set(
        this.i18n.translate('attachments.camera.captured'),
      );
    } catch (error: unknown) {
      this.stopStream();
      this.cameraState.set('error');
      this.cameraError.set(this.cameraMessage(error));
    }
  }

  /** Descarta la foto actual y vuelve a abrir la cámara. */
  async retakePhoto(): Promise<void> {
    this.clearSelection();
    this.cameraState.set('idle');
    this.cameraError.set(null);
    await this.startCamera();
  }

  cancelCamera(): void {
    this.stopStream();
    this.cameraState.set('idle');
    this.cameraError.set(null);
  }

  /** La captura se habilita cuando el navegador ya entrega fotogramas. */
  onVideoReady(): void {
    const video = this.cameraVideo()?.nativeElement;
    if (video !== undefined && video.videoWidth > 0 && video.videoHeight > 0) {
      this.videoReady.set(true);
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

  private clearSelection(): void {
    this.selectedFile.set(null);
    this.uploadError.set(null);
    this.revokePreview();
    const input = this.fileInput()?.nativeElement;
    if (input !== undefined) {
      input.value = '';
    }
  }

  private stopStream(): void {
    this.camera.stop(this.stream);
    this.stream = null;
    this.videoReady.set(false);
    const video = this.cameraVideo()?.nativeElement;
    if (video !== undefined) {
      video.srcObject = null;
    }
  }

  private revokePreview(): void {
    if (this.previewObjectUrl !== null) {
      URL.revokeObjectURL(this.previewObjectUrl);
      this.previewObjectUrl = null;
    }
    this.previewUrl.set(null);
  }

  private cameraMessage(error: unknown): string {
    const reason = error instanceof CameraCaptureError ? error.reason : 'error';
    if (reason === 'tooLarge') {
      return this.i18n.translate('attachments.camera.error.tooLarge', {
        max: this.maxSizeLabel,
      });
    }
    return this.i18n.translate(CAMERA_ERROR_KEYS[reason]);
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
