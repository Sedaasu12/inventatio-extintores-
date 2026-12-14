import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { downloadBlob, filenameFromContentDisposition } from '../../shared/utils/download';
import type {
  AttachmentEntityType,
  AttachmentView,
} from './attachment.models';

export interface AttachmentDownload {
  blob: Blob;
  filename: string;
}

/**
 * Acceso a los adjuntos de mantenimiento, inspecciones y movimientos. El
 * servidor decide qué se puede ver o modificar según el permiso de cada módulo;
 * el cliente no reutiliza una ruta de un tipo de registro para el otro.
 */
@Injectable({ providedIn: 'root' })
export class AttachmentsApi {
  private readonly api = inject(ApiClient);

  list(
    entityType: AttachmentEntityType,
    entityId: string,
  ): Observable<AttachmentView[]> {
    return this.api.get<AttachmentView[]>(this.collection(entityType, entityId));
  }

  upload(
    entityType: AttachmentEntityType,
    entityId: string,
    file: File,
  ): Observable<AttachmentView> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.api.post<AttachmentView>(
      this.collection(entityType, entityId),
      body,
    );
  }

  void(
    entityType: AttachmentEntityType,
    entityId: string,
    attachmentId: string,
    reason: string,
  ): Observable<AttachmentView> {
    return this.api.post<AttachmentView>(
      `${this.collection(entityType, entityId)}/${attachmentId}/void`,
      { reason },
    );
  }

  download(
    entityType: AttachmentEntityType,
    entityId: string,
    attachmentId: string,
  ): Observable<AttachmentDownload> {
    return this.api
      .getBlobResponse(
        `${this.collection(entityType, entityId)}/${attachmentId}/download`,
      )
      .pipe(
        map((response) => ({
          blob: response.body ?? new Blob([], { type: 'application/octet-stream' }),
          filename: filenameFromContentDisposition(
            response.headers.get('Content-Disposition'),
            'adjunto',
          ),
        })),
      );
  }

  /** Descarga y entrega el archivo al navegador. */
  save(
    entityType: AttachmentEntityType,
    entityId: string,
    attachment: Pick<AttachmentView, 'id' | 'fileName'>,
  ): Observable<void> {
    return this.download(entityType, entityId, attachment.id).pipe(
      map(({ blob, filename }) => {
        downloadBlob(blob, filename === 'adjunto' ? attachment.fileName : filename);
      }),
    );
  }

  private collection(
    entityType: AttachmentEntityType,
    entityId: string,
  ): string {
    const resource =
      entityType === 'INSPECTION'
        ? 'inspections'
        : entityType === 'MOVEMENT'
          ? 'movements'
          : 'maintenance-services';
    return `/${resource}/${entityId}/attachments`;
  }
}
