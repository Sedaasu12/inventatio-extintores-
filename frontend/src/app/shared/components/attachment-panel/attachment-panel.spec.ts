import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_ENTITY,
  type AttachmentEntityType,
  type AttachmentView,
} from '../../../core/attachments/attachment.models';
import { AttachmentsApi } from '../../../core/attachments/attachments.api';
import { AttachmentPanelComponent } from './attachment-panel';
import {
  CameraCaptureError,
  CameraCaptureService,
} from '../../../core/camera/camera-capture.service';

const ATTACHMENT: AttachmentView = {
  id: 'attachment-1',
  entityType: 'INSPECTION',
  entityId: 'inspection-1',
  fileName: 'acta de inspección.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  checksumSha256: 'a'.repeat(64),
  status: 'ACTIVE',
  uploadedBy: { id: 'user-1', fullName: 'Ana Admin' },
  uploadedAt: '2026-11-21T15:00:00.000Z',
  voidedBy: null,
  voidedAt: null,
  voidReason: null,
};

class AttachmentsApiStub {
  list = vi.fn<
    (type: AttachmentEntityType, id: string) => Observable<AttachmentView[]>
  >(() => of([]));
  upload = vi.fn<
    (type: AttachmentEntityType, id: string, file: File) => Observable<AttachmentView>
  >(() => of(ATTACHMENT));
  void = vi.fn<
    (
      type: AttachmentEntityType,
      id: string,
      attachmentId: string,
      reason: string,
    ) => Observable<AttachmentView>
  >(() => of(ATTACHMENT));
  save = vi.fn(() => of(undefined));
}

const PHOTO = new File(['jpeg'], 'foto-20261215-090507.jpg', {
  type: 'image/jpeg',
});
const STREAM = { id: 'stream' } as unknown as MediaStream;

class CameraServiceStub {
  supported = false;
  stream: MediaStream = STREAM;
  photo: File = PHOTO;
  failure: unknown = null;
  isSupported = vi.fn(() => this.supported);
  start = vi.fn((): Promise<MediaStream> =>
    this.failure === null
      ? Promise.resolve(this.stream)
      : Promise.reject(this.failure),
  );
  stop = vi.fn<(stream: MediaStream | null) => void>();
  capture = vi.fn((): Promise<File> => Promise.resolve(this.photo));
}

function selectFile(file: File | null): Event {
  return {
    target: { files: { item: () => file }, value: '' },
  } as unknown as Event;
}

function setup(options: {
  rows?: AttachmentView[];
  canManage?: boolean;
  camera?: CameraServiceStub;
} = {}): {
  fixture: ComponentFixture<AttachmentPanelComponent>;
  page: AttachmentPanelComponent;
  api: AttachmentsApiStub;
  camera: CameraServiceStub;
} {
  const api = new AttachmentsApiStub();
  api.list.mockReturnValue(of(options.rows ?? [ATTACHMENT]));
  const camera = options.camera ?? new CameraServiceStub();

  TestBed.configureTestingModule({
    imports: [AttachmentPanelComponent],
    providers: [
      { provide: AttachmentsApi, useValue: api },
      { provide: CameraCaptureService, useValue: camera },
    ],
  });

  const fixture = TestBed.createComponent(AttachmentPanelComponent);
  fixture.componentRef.setInput('entityType', 'INSPECTION');
  fixture.componentRef.setInput('entityId', 'inspection-1');
  fixture.componentRef.setInput('canManage', options.canManage ?? true);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, camera };
}

function text(fixture: ComponentFixture<AttachmentPanelComponent>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('AttachmentPanelComponent', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn(() => 'blob:photo');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lista los adjuntos con su autor, tamaño y estado', () => {
    const { fixture } = setup();

    expect(text(fixture)).toContain('acta de inspección.pdf');
    expect(text(fixture)).toContain('Ana Admin');
    expect(text(fixture)).toContain('2 KB');
    expect(text(fixture)).toContain('1 de 5 adjuntos activos.');
  });

  it('rechaza en el cliente un tipo no permitido sin llamar a la API', () => {
    const { fixture, page, api } = setup();
    const file = new File(['texto'], 'nota.txt', { type: 'text/plain' });

    page.onFileSelected(selectFile(file));
    fixture.detectChanges();

    expect(page.selectedFile()).toBeNull();
    expect(text(fixture)).toContain('Solo se admiten archivos PDF, JPG o PNG.');
    expect(api.upload).not.toHaveBeenCalled();
  });

  it('rechaza en el cliente un archivo mayor a 5 MB', () => {
    const { fixture, page } = setup();
    const file = new File([new Uint8Array(ATTACHMENT_MAX_BYTES + 1)], 'grande.pdf', {
      type: 'application/pdf',
    });

    page.onFileSelected(selectFile(file));
    fixture.detectChanges();

    expect(page.selectedFile()).toBeNull();
    expect(text(fixture)).toContain('El archivo supera el máximo de 5 MB.');
  });

  it('sube el archivo al enviar el formulario y lo agrega a la lista', () => {
    const { fixture, page, api } = setup({ rows: [] });
    const created: AttachmentView = { ...ATTACHMENT, id: 'attachment-2' };
    api.upload.mockReturnValue(of(created));

    const file = new File(['%PDF-1.7'], 'nuevo.pdf', {
      type: 'application/pdf',
    });
    page.onFileSelected(selectFile(file));
    fixture.detectChanges();

    expect(page.selectedFile()).toBe(file);

    const form = (fixture.nativeElement as HTMLElement).querySelector(
      'form.attachments__upload',
    ) as HTMLFormElement;
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    fixture.detectChanges();

    expect(submit.defaultPrevented).toBe(true);
    expect(api.upload).toHaveBeenCalledWith('INSPECTION', 'inspection-1', file);
    expect(page.attachments()[0]?.id).toBe('attachment-2');
    expect(page.selectedFile()).toBeNull();
    expect(text(fixture)).toContain('Adjunto agregado.');
  });

  it('muestra el error del servidor al subir y conserva el archivo', () => {
    const { fixture, page, api } = setup({ rows: [] });
    api.upload.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            409,
            'ATTACHMENT_DUPLICATE',
            'El mismo archivo ya está adjunto a este registro.',
          ),
      ),
    );

    const file = new File(['%PDF-1.7'], 'nuevo.pdf', {
      type: 'application/pdf',
    });
    page.onFileSelected(selectFile(file));
    page.upload();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'El mismo archivo ya está adjunto a este registro.',
    );
    expect(page.selectedFile()).toBe(file);
    expect(page.uploading()).toBe(false);
  });

  it('exige un motivo de al menos 5 caracteres antes de anular', () => {
    const { fixture, page, api } = setup();

    page.askVoid(ATTACHMENT);
    page.voidReason.set('mal');
    fixture.detectChanges();
    page.confirmVoid(ATTACHMENT);
    fixture.detectChanges();

    expect(api.void).not.toHaveBeenCalled();
    expect(text(fixture)).toContain(
      'El motivo debe tener al menos 5 caracteres.',
    );
  });

  it('anula con motivo y conserva el registro actualizado', () => {
    const { fixture, page, api } = setup();
    const voided: AttachmentView = {
      ...ATTACHMENT,
      status: 'VOIDED',
      voidedBy: { id: 'user-2', fullName: 'Luis Supervisor' },
      voidedAt: '2026-11-22T10:00:00.000Z',
      voidReason: 'Archivo equivocado.',
    };
    api.void.mockReturnValue(of(voided));

    page.askVoid(ATTACHMENT);
    page.voidReason.set('Archivo equivocado.');
    page.confirmVoid(ATTACHMENT);
    fixture.detectChanges();

    expect(api.void).toHaveBeenCalledWith(
      'INSPECTION',
      'inspection-1',
      'attachment-1',
      'Archivo equivocado.',
    );
    expect(page.attachments()[0]?.status).toBe('VOIDED');
    expect(text(fixture)).toContain('Archivo equivocado.');
    expect(text(fixture)).toContain(
      'Adjunto anulado; el archivo y el registro se conservan.',
    );
  });

  it('descarga el adjunto con la sesión activa', () => {
    const { page, api } = setup();

    page.download(ATTACHMENT);

    expect(api.save).toHaveBeenCalledWith('INSPECTION', 'inspection-1', ATTACHMENT);
  });

  it('oculta el formulario y muestra el límite con cinco adjuntos activos', () => {
    const rows = Array.from({ length: ATTACHMENT_MAX_PER_ENTITY }, (_, index) => ({
      ...ATTACHMENT,
      id: `attachment-${index}`,
    }));
    const { fixture, page } = setup({ rows });

    expect(page.canUpload()).toBe(false);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#attachment-file'),
    ).toBeNull();
    expect(text(fixture)).toContain(
      'Este registro ya tiene 5 adjuntos activos. Anula uno para subir otro.',
    );
  });

  it('muestra solo lectura cuando el usuario no puede gestionar', () => {
    const { fixture, page } = setup({ canManage: false });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#attachment-file'),
    ).toBeNull();
    expect(page.canUpload()).toBe(false);
    expect(text(fixture)).toContain('Solo lectura');
  });

  it('muestra el error de carga y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.list.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            403,
            'FORBIDDEN',
            'No tienes permiso para realizar esta acción.',
          ),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'No tienes permiso para realizar esta acción.',
    );
  });

  describe('captura con cámara', () => {
    it('oculta la acción cuando el navegador no la admite', () => {
      const { fixture, camera } = setup();

      expect(camera.isSupported).toHaveBeenCalled();
      expect(text(fixture)).not.toContain('Tomar foto');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('video'),
      ).toBeNull();
    });

    it('muestra la acción cuando la cámara está disponible', () => {
      const camera = new CameraServiceStub();
      camera.supported = true;

      const { fixture } = setup({ camera });

      expect(text(fixture)).toContain('Tomar foto');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('video'),
      ).not.toBeNull();
    });

    it('captura, previsualiza y sube la foto por el endpoint existente', async () => {
      const camera = new CameraServiceStub();
      camera.supported = true;
      const { fixture, page, api } = setup({ camera, rows: [] });
      api.upload.mockReturnValue(
        of({
          ...ATTACHMENT,
          fileName: PHOTO.name,
          mimeType: 'image/jpeg',
        }),
      );

      await page.startCamera();
      fixture.detectChanges();

      expect(camera.isSupported).toHaveBeenCalled();
      expect(camera.start).toHaveBeenCalledOnce();
      expect(page.cameraState()).toBe('active');

      await page.capturePhoto();
      fixture.detectChanges();

      expect(camera.capture).toHaveBeenCalledOnce();
      expect(page.selectedFile()).toBe(PHOTO);
      expect(page.previewUrl()).toBe('blob:photo');
      expect(camera.stop).toHaveBeenCalledWith(STREAM);
      expect(text(fixture)).toContain('Foto capturada. Revise la vista previa.');

      page.upload();
      fixture.detectChanges();

      expect(api.upload).toHaveBeenCalledWith(
        'INSPECTION',
        'inspection-1',
        PHOTO,
      );
      expect(page.selectedFile()).toBeNull();
      expect(page.previewUrl()).toBeNull();
      expect(text(fixture)).toContain('Adjunto agregado.');
    });

    it('mantiene el selector de archivos y explica el permiso denegado', async () => {
      const camera = new CameraServiceStub();
      camera.supported = true;
      camera.failure = new CameraCaptureError('denied', 'NotAllowedError');
      const { fixture, page } = setup({ camera });

      await page.startCamera();
      fixture.detectChanges();

      expect(page.cameraState()).toBe('error');
      expect(page.cameraError()).toContain('No se pudo acceder a la cámara');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('#attachment-file'),
      ).not.toBeNull();
      expect(text(fixture)).toContain('Tomar foto');
    });

    it('detiene la cámara al cancelar y al destruir el panel', async () => {
      const camera = new CameraServiceStub();
      camera.supported = true;
      const { fixture, page } = setup({ camera });

      await page.startCamera();
      page.cancelCamera();

      expect(camera.stop).toHaveBeenCalledWith(STREAM);
      expect(page.cameraState()).toBe('idle');

      await page.startCamera();
      fixture.destroy();

      expect(camera.stop).toHaveBeenCalledTimes(2);
    });
  });
});
