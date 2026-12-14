import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_ENTITY,
  decodeUploadFileName,
  detectAttachmentType,
  isAllowedSize,
  sanitizeAttachmentFileName,
} from './attachment-policy';

const PDF = Buffer.concat([
  Buffer.from('%PDF-1.7\n', 'ascii'),
  Buffer.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]),
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);

describe('attachment-policy', () => {
  describe('detectAttachmentType', () => {
    it('detecta PDF por la firma binaria', () => {
      expect(detectAttachmentType(PDF)).toEqual({
        mimeType: 'application/pdf',
        extension: 'pdf',
      });
    });

    it('detecta JPEG por la firma binaria', () => {
      expect(detectAttachmentType(JPEG)).toEqual({
        mimeType: 'image/jpeg',
        extension: 'jpg',
      });
    });

    it('detecta PNG por la firma binaria', () => {
      expect(detectAttachmentType(PNG)).toEqual({
        mimeType: 'image/png',
        extension: 'png',
      });
    });

    it('rechaza un archivo vacío', () => {
      expect(detectAttachmentType(Buffer.alloc(0))).toBeNull();
    });

    it('rechaza un tipo no permitido aunque el nombre parezca válido', () => {
      expect(detectAttachmentType(Buffer.from('GIF89a', 'ascii'))).toBeNull();
      expect(
        detectAttachmentType(Buffer.from('<html></html>', 'utf8')),
      ).toBeNull();
    });

    it('no se deja engañar por una extensión .pdf en un archivo de texto', () => {
      const fake = Buffer.from('no soy un pdf', 'utf8');
      expect(detectAttachmentType(fake)).toBeNull();
    });
  });

  describe('isAllowedSize', () => {
    it('acepta un archivo entre 1 byte y el máximo', () => {
      expect(isAllowedSize(1)).toBe(true);
      expect(isAllowedSize(ATTACHMENT_MAX_BYTES)).toBe(true);
    });

    it('rechaza vacío, negativo, decimal y superior al máximo', () => {
      expect(isAllowedSize(0)).toBe(false);
      expect(isAllowedSize(-1)).toBe(false);
      expect(isAllowedSize(1.5)).toBe(false);
      expect(isAllowedSize(ATTACHMENT_MAX_BYTES + 1)).toBe(false);
    });

    it('mantiene el límite aprobado de 5 MB y 5 adjuntos activos', () => {
      expect(ATTACHMENT_MAX_BYTES).toBe(5 * 1024 * 1024);
      expect(ATTACHMENT_MAX_PER_ENTITY).toBe(5);
    });
  });

  describe('decodeUploadFileName', () => {
    it('recupera un nombre UTF-8 entregado como latin1', () => {
      expect(decodeUploadFileName('acta de inspecciÃ³n.pdf')).toBe(
        'acta de inspección.pdf',
      );
    });

    it('no altera nombres ASCII ni nombres que ya son UTF-8', () => {
      expect(decodeUploadFileName('acta.pdf')).toBe('acta.pdf');
      expect(decodeUploadFileName('acta de inspección.pdf')).toBe(
        'acta de inspección.pdf',
      );
    });
  });

  describe('sanitizeAttachmentFileName', () => {
    it('quita la ruta y conserva solo el nombre base', () => {
      expect(sanitizeAttachmentFileName('C:\\temp\\acta.pdf')).toBe('acta.pdf');
      expect(sanitizeAttachmentFileName('/var/tmp/acta.pdf')).toBe('acta.pdf');
      expect(sanitizeAttachmentFileName('../../etc/passwd')).toBe('passwd');
    });

    it('elimina caracteres de control y de cabecera', () => {
      expect(sanitizeAttachmentFileName('acta\u0000\n"x".pdf')).toBe(
        'acta___x_.pdf',
      );
    });

    it('usa un nombre por defecto si queda vacío', () => {
      expect(sanitizeAttachmentFileName('   ')).toBe('adjunto');
      expect(sanitizeAttachmentFileName('..')).toBe('adjunto');
    });

    it('limita la longitud a 255 caracteres', () => {
      const name = `${'a'.repeat(300)}.pdf`;
      expect(sanitizeAttachmentFileName(name).length).toBeLessThanOrEqual(255);
    });
  });
});
