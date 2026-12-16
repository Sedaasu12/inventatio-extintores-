import type { TranslationKey } from '../../../core/i18n/es-PE';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import type { ListMeta } from '../../extinguishers/extinguisher.models';

/** El backend limita `pageSize` a 100; la cola usa 20 por página. */
export const NOTIFICATIONS_PAGE_SIZE = 20;

/** Estados posibles del último resumen y de cada fila de la cola. */
export const EMAIL_DIGEST_STATUSES = [
  'SENT',
  'PARTIAL',
  'FAILED',
  'NO_ALERTS',
  'NO_RECIPIENTS',
] as const;

export type EmailDigestStatus = (typeof EMAIL_DIGEST_STATUSES)[number];

export const EMAIL_OUTBOX_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;

export type EmailOutboxStatus = (typeof EMAIL_OUTBOX_STATUSES)[number];

export const EMAIL_DIGEST_STATUS_LABEL_KEYS: Record<
  EmailDigestStatus,
  TranslationKey
> = {
  SENT: 'admin.notifications.digestStatus.SENT',
  PARTIAL: 'admin.notifications.digestStatus.PARTIAL',
  FAILED: 'admin.notifications.digestStatus.FAILED',
  NO_ALERTS: 'admin.notifications.digestStatus.NO_ALERTS',
  NO_RECIPIENTS: 'admin.notifications.digestStatus.NO_RECIPIENTS',
};

export const EMAIL_OUTBOX_STATUS_LABEL_KEYS: Record<
  EmailOutboxStatus,
  TranslationKey
> = {
  PENDING: 'admin.notifications.outboxStatus.PENDING',
  SENT: 'admin.notifications.outboxStatus.SENT',
  FAILED: 'admin.notifications.outboxStatus.FAILED',
};

const DIGEST_TONES: Record<EmailDigestStatus, StatusTone> = {
  SENT: 'success',
  PARTIAL: 'warning',
  FAILED: 'danger',
  NO_ALERTS: 'info',
  NO_RECIPIENTS: 'warning',
};

const OUTBOX_TONES: Record<EmailOutboxStatus, StatusTone> = {
  PENDING: 'warning',
  SENT: 'success',
  FAILED: 'danger',
};

export function isEmailDigestStatus(value: string): value is EmailDigestStatus {
  return (EMAIL_DIGEST_STATUSES as readonly string[]).includes(value);
}

export function isEmailOutboxStatus(
  value: string,
): value is EmailOutboxStatus {
  return (EMAIL_OUTBOX_STATUSES as readonly string[]).includes(value);
}

export function emailDigestStatusTone(status: EmailDigestStatus): StatusTone {
  return DIGEST_TONES[status];
}

export function emailOutboxStatusTone(status: EmailOutboxStatus): StatusTone {
  return OUTBOX_TONES[status];
}

/**
 * Convierte `YYYY-MM-DD` en `dd/mm/aaaa` sin pasar por `Date`, porque un día
 * calendario no debe desplazarse por la zona horaria del navegador.
 */
export function formatCalendarDateDisplay(value: string | null): string {
  if (value === null) {
    return '—';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match === null ? value : `${match[3]}/${match[2]}/${match[1]}`;
}

/** Hora local del resumen como `HH:mm`. */
export function formatSendTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Acepta `HH:mm` y también `HH:mm:ss`, que algunos navegadores entregan en
 * campos `type="time"` con segundos. Devuelve `null` si no es una hora válida.
 */
export function parseSendTime(
  value: string,
): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  if (match === null) {
    return null;
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export interface EmailDigestSettings {
  id: string | null;
  enabled: boolean;
  sendHour: number;
  sendMinute: number;
  includeExpired: boolean;
  includeDueSoon: boolean;
  lastRunDate: string | null;
  lastRunAt: string | null;
  lastRunStatus: EmailDigestStatus | null;
  lastError: string | null;
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

export interface EmailDigestSettingsResponse {
  data: EmailDigestSettings;
}

export interface UpdateEmailDigestSettingsPayload {
  enabled: boolean;
  sendHour: number;
  sendMinute: number;
  includeExpired: boolean;
  includeDueSoon: boolean;
}

export interface EmailOutboxRow {
  id: string;
  digestDate: string;
  recipientUserId: string | null;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  itemCount: number;
  status: EmailOutboxStatus;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailOutboxResponse {
  data: EmailOutboxRow[];
  meta: ListMeta;
}

export interface EmailOutboxFilters {
  status: EmailOutboxStatus | '';
  digestDate: string;
  page: number;
}

export function defaultEmailOutboxFilters(): EmailOutboxFilters {
  return { status: '', digestDate: '', page: 1 };
}

export function hasEmailOutboxFilters(filters: EmailOutboxFilters): boolean {
  return (
    filters.status !== '' || filters.digestDate !== '' || filters.page > 1
  );
}

/** Resultado de una ejecución manual o programada. */
export interface EmailDigestRunResult {
  digestDate: string;
  status: EmailDigestStatus;
  totalItems: number;
  recipients: number;
  created: number;
  sent: number;
  failed: number;
  pending: number;
}

export interface EmailDigestRunResponse {
  data: EmailDigestRunResult;
}

export interface EmailTestResult {
  sent: boolean;
  recipient: string;
  itemCount: number;
}

export interface EmailTestResponse {
  data: EmailTestResult;
}
