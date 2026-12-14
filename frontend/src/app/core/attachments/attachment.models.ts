/**
 * Contrato de adjuntos (fases 3A/3B y 4A/4B). Los límites son los del backend;
 * el cliente los usa para avisar antes de enviar, no para autorizar.
 */
export type AttachmentEntityType =
  | 'MAINTENANCE_SERVICE'
  | 'INSPECTION'
  | 'MOVEMENT';

export type AttachmentStatus = 'ACTIVE' | 'VOIDED';

export interface AttachmentReference {
  id: string;
  fullName: string;
}

export interface AttachmentView {
  id: string;
  entityType: AttachmentEntityType;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  status: AttachmentStatus;
  uploadedBy: AttachmentReference;
  uploadedAt: string;
  voidedBy: AttachmentReference | null;
  voidedAt: string | null;
  voidReason: string | null;
}

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MAX_PER_ENTITY = 5;
export const ATTACHMENT_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const ATTACHMENT_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const ATTACHMENT_VOID_REASON_MIN = 5;
export const ATTACHMENT_VOID_REASON_MAX = 500;

export function isAllowedAttachmentType(mimeType: string): boolean {
  return (ATTACHMENT_ALLOWED_MIME_TYPES as readonly string[]).includes(
    mimeType.toLowerCase(),
  );
}

export function isAllowedAttachmentSize(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes > 0 && sizeBytes <= ATTACHMENT_MAX_BYTES;
}
