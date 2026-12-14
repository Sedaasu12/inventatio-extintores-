import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AttachmentsApi } from './attachments.api';
import type { AttachmentView } from './attachment.models';

const ATTACHMENT: AttachmentView = {
  id: 'attachment-1',
  entityType: 'INSPECTION',
  entityId: 'inspection-1',
  fileName: 'acta.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1024,
  checksumSha256: 'a'.repeat(64),
  status: 'ACTIVE',
  uploadedBy: { id: 'user-1', fullName: 'Ana Admin' },
  uploadedAt: '2026-11-21T15:00:00.000Z',
  voidedBy: null,
  voidedAt: null,
  voidReason: null,
};

function setup(): {
  service: AttachmentsApi;
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  getBlobResponse: ReturnType<typeof vi.fn>;
} {
  const get = vi.fn(() => of([ATTACHMENT]));
  const post = vi.fn(() => of(ATTACHMENT));
  const getBlobResponse = vi.fn(() =>
    of(
      new HttpResponse({
        body: new Blob(['pdf'], { type: 'application/pdf' }),
        headers: new HttpHeaders({
          'Content-Disposition': 'attachment; filename="acta.pdf"',
        }),
      }),
    ),
  );

  TestBed.configureTestingModule({
    providers: [
      AttachmentsApi,
      {
        provide: ApiClient,
        useValue: { get, post, getBlobResponse },
      },
    ],
  });

  return {
    service: TestBed.inject(AttachmentsApi),
    get,
    post,
    getBlobResponse,
  };
}

describe('AttachmentsApi', () => {
  it('lista los adjuntos con la ruta del módulo correspondiente', () => {
    const { service, get } = setup();

    service.list('INSPECTION', 'inspection-1').subscribe();
    service.list('MAINTENANCE_SERVICE', 'service-1').subscribe();
    service.list('MOVEMENT', 'movement-1').subscribe();

    expect(get).toHaveBeenNthCalledWith(1, '/inspections/inspection-1/attachments');
    expect(get).toHaveBeenNthCalledWith(
      2,
      '/maintenance-services/service-1/attachments',
    );
    expect(get).toHaveBeenNthCalledWith(3, '/movements/movement-1/attachments');
  });

  it('sube el archivo como multipart al registro correcto', () => {
    const { service, post } = setup();
    const file = new File(['%PDF-1.7'], 'acta.pdf', {
      type: 'application/pdf',
    });

    service.upload('INSPECTION', 'inspection-1', file).subscribe();

    expect(post).toHaveBeenCalledTimes(1);
    const [path, body] = post.mock.calls[0] as [string, FormData];
    expect(path).toBe('/inspections/inspection-1/attachments');
    expect(body).toBeInstanceOf(FormData);
    const sent = body.get('file') as File;
    expect(sent.name).toBe('acta.pdf');
    expect(sent.type).toBe('application/pdf');
  });

  it('anula con el motivo en el cuerpo', () => {
    const { service, post } = setup();

    service
      .void('MAINTENANCE_SERVICE', 'service-1', 'attachment-1', 'Motivo válido')
      .subscribe();

    expect(post).toHaveBeenCalledWith(
      '/maintenance-services/service-1/attachments/attachment-1/void',
      { reason: 'Motivo válido' },
    );
  });

  it('descarga y conserva el nombre del archivo', () => {
    const { service, getBlobResponse } = setup();
    let received: { blob: Blob; filename: string } | undefined;

    service
      .download('INSPECTION', 'inspection-1', 'attachment-1')
      .subscribe((value) => {
        received = value;
      });

    expect(getBlobResponse).toHaveBeenCalledWith(
      '/inspections/inspection-1/attachments/attachment-1/download',
    );
    expect(received?.filename).toBe('acta.pdf');
    expect(received?.blob.size).toBe(3);
  });
});
