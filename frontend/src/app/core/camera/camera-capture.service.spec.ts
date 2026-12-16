import { ATTACHMENT_MAX_BYTES } from '../attachments/attachment.models';
import {
  CameraCaptureError,
  CameraCaptureService,
} from './camera-capture.service';

const VIDEO = { videoWidth: 3200, videoHeight: 1600 } as HTMLVideoElement;

const canvasContext = {
  drawImage: vi.fn(),
};

function installMediaDevices(
  getUserMedia: (constraints?: MediaStreamConstraints) => Promise<MediaStream>,
): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
}

function installCanvas(
  toBlob: (
    callback: BlobCallback,
    type?: string,
    quality?: number,
  ) => void,
): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    canvasContext as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);
}

function blobOf(size: number, type = 'image/jpeg'): Blob {
  return new Blob([new Uint8Array(size)], { type });
}

describe('CameraCaptureService', () => {
  const service = new CameraCaptureService();
  const originalMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    canvasContext.drawImage.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  describe('isSupported', () => {
    it('es falso sin mediaDevices', () => {
      expect(service.isSupported()).toBe(false);
    });

    it('es verdadero con getUserMedia en contexto seguro', () => {
      installMediaDevices(() => Promise.resolve({} as MediaStream));
      expect(service.isSupported()).toBe(true);
    });
  });

  describe('start', () => {
    it('lanza unsupported sin cámara disponible', async () => {
      await expect(service.start()).rejects.toMatchObject({
        reason: 'unsupported',
      });
    });

    it('solicita la cámara trasera sin audio', async () => {
      const stream = { id: 'stream' } as unknown as MediaStream;
      const getUserMedia = vi.fn(() => Promise.resolve(stream));
      installMediaDevices(getUserMedia);

      await expect(service.start()).resolves.toBe(stream);
      expect(getUserMedia).toHaveBeenCalledWith({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    });

    it('traduce el permiso denegado', async () => {
      installMediaDevices(() =>
        Promise.reject(
          Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
        ),
      );

      await expect(service.start()).rejects.toMatchObject({ reason: 'denied' });
    });

    it('traduce la ausencia de cámara o el dispositivo ocupado', async () => {
      installMediaDevices(() =>
        Promise.reject(
          Object.assign(new Error('missing'), { name: 'NotFoundError' }),
        ),
      );
      await expect(service.start()).rejects.toMatchObject({
        reason: 'unavailable',
      });

      installMediaDevices(() =>
        Promise.reject(
          Object.assign(new Error('busy'), { name: 'NotReadableError' }),
        ),
      );
      await expect(service.start()).rejects.toMatchObject({
        reason: 'unavailable',
      });
    });

    it('marca como error cualquier fallo desconocido', async () => {
      installMediaDevices(() => Promise.reject(new Error('boom')));
      await expect(service.start()).rejects.toBeInstanceOf(CameraCaptureError);
      await expect(service.start()).rejects.toMatchObject({ reason: 'error' });
    });
  });

  describe('stop', () => {
    it('detiene todas las pistas y tolera null', () => {
      const first = { stop: vi.fn() };
      const second = { stop: vi.fn() };
      const stream = {
        getTracks: () => [first, second],
      } as unknown as MediaStream;

      service.stop(stream);
      service.stop(null);

      expect(first.stop).toHaveBeenCalledOnce();
      expect(second.stop).toHaveBeenCalledOnce();
    });
  });

  describe('capture', () => {
    it('reduce el fotograma y devuelve un JPEG nombrado por la app', async () => {
      installCanvas((callback) => callback(blobOf(2048)));

      const file = await service.capture(VIDEO);

      expect(file.type).toBe('image/jpeg');
      expect(file.size).toBe(2048);
      expect(file.name).toMatch(/^foto-\d{8}-\d{6}\.jpg$/);
      expect(canvasContext.drawImage).toHaveBeenCalledWith(VIDEO, 0, 0, 1600, 800);
    });

    it('baja la calidad hasta quedar dentro del límite', async () => {
      const qualities: (number | undefined)[] = [];
      installCanvas((callback, _type, quality) => {
        qualities.push(quality);
        callback(
          quality === 0.85
            ? blobOf(ATTACHMENT_MAX_BYTES + 1)
            : blobOf(4096),
        );
      });

      const file = await service.capture(VIDEO);

      expect(file.size).toBe(4096);
      expect(qualities).toEqual([0.85, 0.7]);
    });

    it('reduce la escala cuando ninguna calidad basta', async () => {
      const sizes: number[] = [];
      installCanvas((callback) => {
        sizes.push(sizes.length);
        callback(
          sizes.length <= 4 ? blobOf(ATTACHMENT_MAX_BYTES + 1) : blobOf(1024),
        );
      });

      const file = await service.capture(VIDEO);

      expect(file.size).toBe(1024);
      expect(canvasContext.drawImage).toHaveBeenCalledTimes(2);
      expect(canvasContext.drawImage).toHaveBeenLastCalledWith(
        VIDEO,
        0,
        0,
        1280,
        640,
      );
    });

    it('falla con tooLarge si ninguna combinación cabe', async () => {
      installCanvas((callback) => callback(blobOf(ATTACHMENT_MAX_BYTES + 1)));

      await expect(service.capture(VIDEO)).rejects.toMatchObject({
        reason: 'tooLarge',
      });
      expect(canvasContext.drawImage).toHaveBeenCalledTimes(3);
    });

    it('falla con unavailable si el fotograma está vacío', async () => {
      await expect(
        service.capture({ videoWidth: 0, videoHeight: 0 } as HTMLVideoElement),
      ).rejects.toMatchObject({ reason: 'unavailable' });
    });

    it('falla con error si el canvas no ofrece contexto', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

      await expect(service.capture(VIDEO)).rejects.toMatchObject({
        reason: 'error',
      });
    });
  });
});
