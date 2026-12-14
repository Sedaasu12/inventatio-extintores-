/**
 * Reglas de archivos adjuntos aprobadas para la fase 3A.
 *
 * Los límites son explícitos y deliberadamente pequeños: el adjunto es
 * evidencia documental, no un repositorio de archivos. Si el propietario
 * necesita otros límites, se cambian aquí y se documentan en la decisión.
 */

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MAX_PER_ENTITY = 5;

export type AttachmentMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

export interface DetectedAttachmentType {
  mimeType: AttachmentMimeType;
  extension: 'pdf' | 'jpg' | 'png';
}

const PDF_SIGNATURE = Buffer.from('%PDF-', 'ascii');
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/**
 * Detecta el tipo real por firma binaria. No confía en el `Content-Type` que
 * envía el navegador ni en la extensión del nombre.
 */
export function detectAttachmentType(
  buffer: Buffer,
): DetectedAttachmentType | null {
  if (buffer.length === 0) {
    return null;
  }
  if (buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
    return { mimeType: 'application/pdf', extension: 'pdf' };
  }
  if (buffer.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }
  if (buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { mimeType: 'image/png', extension: 'png' };
  }
  return null;
}

/**
 * Limpia el nombre para mostrarlo y descargarlo: elimina rutas, caracteres de
 * control, comillas y saltos de línea. No se usa para construir rutas físicas.
 */
export function sanitizeAttachmentFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    // Se eliminan caracteres de control para que el nombre no rompa cabeceras.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const limited = cleaned.slice(0, 255).trim();
  return limited === '' || limited === '.' || limited === '..'
    ? 'adjunto'
    : limited;
}

/**
 * Multer/busboy entrega el nombre como latin1 aunque el navegador lo envíe en
 * UTF-8. Se decodifica solo cuando los bytes forman UTF-8 válido idéntico, de
 * modo que un nombre correcto no se altera.
 */
export function decodeUploadFileName(name: string): string {
  if (name === '' || !/[\u0080-\u00ff]/.test(name)) {
    return name;
  }
  const bytes = Buffer.from(name, 'latin1');
  const decoded = bytes.toString('utf8');
  return Buffer.from(decoded, 'utf8').equals(bytes) ? decoded : name;
}

export function isAllowedSize(size: number): boolean {
  return Number.isInteger(size) && size > 0 && size <= ATTACHMENT_MAX_BYTES;
}
