import { Injectable } from '@angular/core';
import { ATTACHMENT_MAX_BYTES } from '../attachments/attachment.models';
import {
  CAMERA_JPEG_QUALITIES,
  CAMERA_MAX_EDGE,
  CAMERA_SCALES,
  fitWithin,
  photoFileName,
} from './photo';

/**
 * Motivos por los que la captura no puede continuar. La interfaz los traduce a
 * un mensaje con la alternativa disponible (selector de archivos).
 */
export type CameraErrorReason =
  | 'unsupported'
  | 'denied'
  | 'unavailable'
  | 'tooLarge'
  | 'error';

export class CameraCaptureError extends Error {
  constructor(
    readonly reason: CameraErrorReason,
    readonly detail = '',
  ) {
    super(
      detail === ''
        ? `camera-capture: ${reason}`
        : `camera-capture: ${reason} (${detail})`,
    );
    this.name = 'CameraCaptureError';
  }
}

/**
 * Captura una fotografía con la cámara del dispositivo (fase 6A).
 *
 * No sustituye al servidor: solo obtiene un `File` JPEG reducido que luego se
 * envía por el endpoint de adjuntos existente. La pista se detiene siempre en
 * `stop` y la app no solicita la cámara al cargar la página.
 */
@Injectable({ providedIn: 'root' })
export class CameraCaptureService {
  /** La cámara del navegador exige `getUserMedia` y un contexto seguro. */
  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices !== undefined &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      window.isSecureContext !== false
    );
  }

  /**
   * Solicita la cámara trasera si el dispositivo la distingue; `ideal` no
   * rechaza la petición cuando solo hay una cámara frontal.
   */
  async start(
    facingMode: 'environment' | 'user' = 'environment',
  ): Promise<MediaStream> {
    if (!this.isSupported()) {
      throw new CameraCaptureError('unsupported');
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode } },
        audio: false,
      });
    } catch (error: unknown) {
      throw toCameraError(error);
    }
  }

  /** Detiene todas las pistas; llamarlo dos veces no tiene efecto adverso. */
  stop(stream: MediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
  }

  /**
   * Dibuja el fotograma actual en un canvas, lo reduce y lo codifica como JPEG.
   * Prueba calidades y escalas en orden hasta quedar dentro de los 5 MB que
   * acepta el backend. La re-codificación descarta los metadatos EXIF.
   */
  async capture(video: HTMLVideoElement): Promise<File> {
    const frameWidth = video.videoWidth;
    const frameHeight = video.videoHeight;
    if (
      !Number.isFinite(frameWidth) ||
      !Number.isFinite(frameHeight) ||
      frameWidth < 1 ||
      frameHeight < 1
    ) {
      throw new CameraCaptureError('unavailable', 'empty-frame');
    }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new CameraCaptureError('error', 'canvas-context');
    }

    for (const scale of CAMERA_SCALES) {
      const size = fitWithin(
        frameWidth,
        frameHeight,
        Math.max(1, Math.round(CAMERA_MAX_EDGE * scale)),
      );
      canvas.width = size.width;
      canvas.height = size.height;
      context.drawImage(video, 0, 0, size.width, size.height);

      for (const quality of CAMERA_JPEG_QUALITIES) {
        const blob = await canvasToJpeg(canvas, quality);
        if (blob.size > 0 && blob.size <= ATTACHMENT_MAX_BYTES) {
          return new File([blob], photoFileName(new Date()), {
            type: 'image/jpeg',
            lastModified: Date.now(),
          });
        }
      }
    }

    throw new CameraCaptureError('tooLarge');
  }
}

function canvasToJpeg(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) {
          reject(new CameraCaptureError('error', 'encode'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

function toCameraError(error: unknown): CameraCaptureError {
  if (error instanceof CameraCaptureError) {
    return error;
  }

  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new CameraCaptureError('denied', name);
  }
  if (
    name === 'NotFoundError' ||
    name === 'OverconstrainedError' ||
    name === 'NotReadableError' ||
    name === 'AbortError'
  ) {
    return new CameraCaptureError('unavailable', name);
  }
  return new CameraCaptureError('error', name === '' ? 'camera-error' : name);
}
