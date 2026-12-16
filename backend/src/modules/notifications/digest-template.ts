import type { DueDateEventType } from '@prisma/client';
import type { AlertStatus } from '../alerts/alert-policy';

export const MAX_DIGEST_DETAILS = 200;

export interface DigestItem {
  assetCode: string;
  eventType: DueDateEventType;
  dueDate: string | null;
  status: AlertStatus;
  daysRemaining: number | null;
}

export interface DigestContent {
  subject: string;
  text: string;
  html: string;
}

const EVENT_LABELS: Record<DueDateEventType, string> = {
  EQUIPO: 'Vencimiento del equipo',
  INSPECCION: 'Inspección',
  MANTENIMIENTO: 'Mantenimiento',
  RECARGA: 'Recarga',
  PRUEBA_HIDROSTATICA: 'Prueba hidrostática',
  RETORNO_MANTENIMIENTO: 'Retorno de mantenimiento',
};

export function eventLabel(eventType: DueDateEventType): string {
  return EVENT_LABELS[eventType];
}

/** Convierte `YYYY-MM-DD` en `dd/mm/aaaa` para el cuerpo del correo. */
export function formatDisplayDate(value: string | null): string {
  if (value === null) {
    return 'sin fecha';
  }
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function dueText(item: DigestItem): string {
  const date = formatDisplayDate(item.dueDate);
  if (item.status === 'VENCIDO' && item.daysRemaining !== null) {
    const days = Math.abs(item.daysRemaining);
    return days === 0
      ? `venció hoy (${date})`
      : `venció hace ${days} día(s) (${date})`;
  }
  if (item.status === 'POR_VENCER' && item.daysRemaining !== null) {
    return item.daysRemaining === 0
      ? `vence hoy (${date})`
      : `vence en ${item.daysRemaining} día(s) (${date})`;
  }
  return `fecha objetivo ${date}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Deduplica por activo, categoría y estado. La fecha no forma parte de la
 * clave: un activo solo puede tener una fecha vigente por categoría.
 */
export function dedupeDigestItems(items: DigestItem[]): DigestItem[] {
  const seen = new Set<string>();
  const result: DigestItem[] = [];
  for (const item of items) {
    const key = `${item.assetCode}|${item.eventType}|${item.status}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function digestSubject(digestDate: string, total: number): string {
  return `SITE - Alertas de extintores ${formatDisplayDate(digestDate)} (${total})`;
}

export function renderDigest(
  digestDate: string,
  items: DigestItem[],
  linkUrl: string | null,
): DigestContent {
  const unique = dedupeDigestItems(items);
  const total = unique.length;
  const detail = unique.slice(0, MAX_DIGEST_DETAILS);
  const expired = detail.filter((item) => item.status === 'VENCIDO');
  const dueSoon = detail.filter((item) => item.status === 'POR_VENCER');

  const sections = [
    { title: 'Vencidos', rows: expired },
    { title: 'Por vencer', rows: dueSoon },
  ].filter((section) => section.rows.length > 0);

  const textLines: string[] = [
    'SITE - Resumen diario de alertas',
    `Fecha: ${formatDisplayDate(digestDate)}`,
    `Total de alertas: ${total}`,
    '',
  ];
  for (const section of sections) {
    textLines.push(`${section.title} (${section.rows.length})`);
    for (const item of section.rows) {
      textLines.push(
        `- ${item.assetCode} | ${eventLabel(item.eventType)} | ${dueText(item)}`,
      );
    }
    textLines.push('');
  }
  if (total > detail.length) {
    textLines.push(
      `Se muestran ${detail.length} de ${total} alertas. Consulte la aplicación para ver el resto.`,
      '',
    );
  }
  if (linkUrl !== null) {
    textLines.push(`Consulte el tablero: ${linkUrl}`, '');
  }
  textLines.push(
    'Este correo se envía a usuarios con permiso para consultar alertas. No responda a este mensaje.',
  );

  const htmlSections = sections
    .map((section) => {
      const rows = section.rows
        .map(
          (item) =>
            `<tr><td style="padding:4px 8px;border-bottom:1px solid #e5e7eb;font-family:monospace">${escapeHtml(
              item.assetCode,
            )}</td><td style="padding:4px 8px;border-bottom:1px solid #e5e7eb">${escapeHtml(
              eventLabel(item.eventType),
            )}</td><td style="padding:4px 8px;border-bottom:1px solid #e5e7eb">${escapeHtml(
              dueText(item),
            )}</td></tr>`,
        )
        .join('');
      return `<h2 style="font-size:16px;margin:24px 0 8px">${escapeHtml(section.title)} (${
        section.rows.length
      })</h2><table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr><th align="left" style="padding:4px 8px;border-bottom:2px solid #d1d5db">Activo</th><th align="left" style="padding:4px 8px;border-bottom:2px solid #d1d5db">Categoría</th><th align="left" style="padding:4px 8px;border-bottom:2px solid #d1d5db">Fecha</th></tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join('');

  const more =
    total > detail.length
      ? `<p style="font-size:14px">Se muestran ${detail.length} de ${total} alertas. Consulte la aplicación para ver el resto.</p>`
      : '';
  const link =
    linkUrl === null
      ? ''
      : `<p style="font-size:14px"><a href="${escapeHtml(linkUrl)}">Consulte el tablero de alertas</a></p>`;

  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f9fafb;color:#111827"><div style="max-width:640px;margin:0 auto;background:#ffffff;padding:24px;border-radius:8px"><h1 style="font-size:20px;margin:0 0 4px">SITE - Resumen diario de alertas</h1><p style="font-size:14px;margin:0 0 16px">Fecha: ${escapeHtml(
    formatDisplayDate(digestDate),
  )} · Total: ${total}</p>${htmlSections}${more}${link}<p style="font-size:12px;color:#6b7280;margin-top:24px">Este correo se envía a usuarios con permiso para consultar alertas. No responda a este mensaje.</p></div></body></html>`;

  return {
    subject: digestSubject(digestDate, total),
    text: textLines.join('\n'),
    html,
  };
}
