/**
 * Clave de idempotencia por intento de envío. Se genera en el cliente para que
 * un doble clic o un reintento de red no registre dos movimientos; el servidor
 * devuelve el mismo resultado mientras la clave y el cuerpo coincidan.
 */
export function newIdempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}
