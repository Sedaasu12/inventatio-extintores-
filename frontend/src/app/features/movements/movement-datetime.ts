/**
 * Conversión entre `Date` y el valor que acepta `<input type="datetime-local">`.
 *
 * El asistente y la baja comparten esta lógica para que la fecha por defecto
 * sea siempre posterior al último movimiento del activo.
 */

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Valor local con segundos, en el formato que espera el campo. */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
}

/**
 * El servidor rechaza un `movedAt` anterior al último movimiento. El alta del
 * activo registra su `INGRESO` en el mismo segundo en que puede abrirse el
 * formulario; sumar un segundo evita que el valor por defecto quede antes.
 */
export function defaultMovedAt(now: Date = new Date()): string {
  return toLocalInputValue(new Date(now.getTime() + 1000));
}
