import { Prisma } from '@prisma/client';

/**
 * Proyección y contrato de la cabecera de lote (fase 7A). La cabecera solo
 * agrupa movimientos ya confirmados; no tiene estado ni edición propios.
 */
export const MOVEMENT_BATCH_SELECT = {
  id: true,
  batchCode: true,
  movementType: true,
  movedAt: true,
  documentRef: true,
  reason: true,
  notes: true,
  requestedBy: true,
  authorizedBy: true,
  deliveredBy: true,
  receivedBy: true,
  createdAt: true,
  createdBy: { select: { id: true, fullName: true } },
  _count: { select: { movements: true } },
} satisfies Prisma.MovementBatchSelect;

export type MovementBatchRow = Prisma.MovementBatchGetPayload<{
  select: typeof MOVEMENT_BATCH_SELECT;
}>;

export function toMovementBatchView(row: MovementBatchRow) {
  return {
    id: row.id,
    code: row.batchCode,
    type: row.movementType,
    movedAt: row.movedAt.toISOString(),
    documentRef: row.documentRef,
    reason: row.reason,
    notes: row.notes,
    requestedBy: row.requestedBy,
    authorizedBy: row.authorizedBy,
    deliveredBy: row.deliveredBy,
    receivedBy: row.receivedBy,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    itemCount: row._count.movements,
  };
}
