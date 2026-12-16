/**
 * Ayudantes puros de la captura de fotos (fase 6A).
 *
 * La foto es un adjunto más: se reduce para no acercarse al límite de 5 MB del
 * servidor, se codifica como JPEG y recibe un nombre generado por la
 * aplicación. Nada de esto autoriza la carga; el backend sigue validando el
 * tipo real por firma binaria, el tamaño y los permisos.
 */

/** Lado mayor máximo de la imagen capturada, en píxeles. */
export const CAMERA_MAX_EDGE = 1600;

/** Calidades JPEG probadas en orden hasta que el archivo cabe en el límite. */
export const CAMERA_JPEG_QUALITIES = [0.85, 0.7, 0.55, 0.4] as const;

/** Escalas probadas si ninguna calidad basta para el límite de tamaño. */
export const CAMERA_SCALES = [1, 0.8, 0.6] as const;

export interface PixelSize {
  width: number;
  height: number;
}

/**
 * Encaja un fotograma en un cuadrado de `maxEdge` sin ampliarlo ni deformarlo.
 * Lanza `RangeError` con dimensiones inválidas para no generar un canvas vacío.
 */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number = CAMERA_MAX_EDGE,
): PixelSize {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isFinite(maxEdge) ||
    maxEdge < 1
  ) {
    throw new RangeError('fitWithin requiere dimensiones positivas');
  }

  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Nombre estable en hora local: `foto-AAAAMMDD-HHmmss.jpg`. No se usa para
 * autorizar ni para construir rutas físicas.
 */
export function photoFileName(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('photoFileName requiere una fecha válida');
  }

  const pad = (value: number): string => value.toString().padStart(2, '0');
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `foto-${day}-${time}.jpg`;
}
