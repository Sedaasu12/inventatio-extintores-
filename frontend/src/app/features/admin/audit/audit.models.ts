import type { TranslationKey } from '../../../core/i18n/es-PE';
import type { ListMeta } from '../../extinguishers/extinguisher.models';

/** Tamaño de página de la auditoría. */
export const AUDIT_PAGE_SIZE = 20;

/**
 * Tipos de entidad que hoy escriben en la auditoría. Es una lista técnica para
 * el filtro; el detalle muestra el valor recibido aunque no esté en la lista.
 */
export const AUDIT_ENTITY_TYPES = [
  'AUTH',
  'USER',
  'ROLE',
  'LOCATION',
  'EXTINGUISHER',
  'EXTINGUISHER_TYPE',
  'EXTERNAL_PARTY',
  'MOVEMENT',
  'MAINTENANCE_ORDER',
  'MAINTENANCE_SERVICE',
  'INSPECTION',
  'ALERT_SETTING',
  'EXTINGUISHER_IMPORT',
] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export const AUDIT_ENTITY_TYPE_LABEL_KEYS: Record<
  AuditEntityType,
  TranslationKey
> = {
  AUTH: 'audit.entityType.AUTH',
  USER: 'audit.entityType.USER',
  ROLE: 'audit.entityType.ROLE',
  LOCATION: 'audit.entityType.LOCATION',
  EXTINGUISHER: 'audit.entityType.EXTINGUISHER',
  EXTINGUISHER_TYPE: 'audit.entityType.EXTINGUISHER_TYPE',
  EXTERNAL_PARTY: 'audit.entityType.EXTERNAL_PARTY',
  MOVEMENT: 'audit.entityType.MOVEMENT',
  MAINTENANCE_ORDER: 'audit.entityType.MAINTENANCE_ORDER',
  MAINTENANCE_SERVICE: 'audit.entityType.MAINTENANCE_SERVICE',
  INSPECTION: 'audit.entityType.INSPECTION',
  ALERT_SETTING: 'audit.entityType.ALERT_SETTING',
  EXTINGUISHER_IMPORT: 'audit.entityType.EXTINGUISHER_IMPORT',
};

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AuditListResponse {
  data: AuditLogEntry[];
  meta: ListMeta;
}

export interface AuditFilters {
  entityType: AuditEntityType | '';
  action: string;
  actorUserId: string;
  from: string;
  to: string;
  page: number;
}

export function defaultAuditFilters(): AuditFilters {
  return {
    entityType: '',
    action: '',
    actorUserId: '',
    from: '',
    to: '',
    page: 1,
  };
}

export function isAuditEntityType(value: string): value is AuditEntityType {
  return (AUDIT_ENTITY_TYPES as readonly string[]).includes(value);
}

export function auditEntityTypeLabelKey(
  value: string,
): TranslationKey | null {
  return isAuditEntityType(value)
    ? AUDIT_ENTITY_TYPE_LABEL_KEYS[value]
    : null;
}

/** UUID técnico del actor; el DTO del servidor lo exige para filtrar. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/**
 * La auditoría se muestra en la zona `America/Lima`, que no aplica horario de
 * verano. Se envían instantes con desplazamiento explícito para que el día
 * filtrado coincida con el que ve el usuario.
 */
export function startOfDayIso(calendarDate: string): string {
  return `${calendarDate}T00:00:00.000-05:00`;
}

export function endOfDayIso(calendarDate: string): string {
  return `${calendarDate}T23:59:59.999-05:00`;
}
