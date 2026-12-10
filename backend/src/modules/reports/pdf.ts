import PDFDocument from 'pdfkit';
import type { CsvCell } from './csv';

/**
 * Renderizador PDF de los reportes (fase 2A, D-19).
 *
 * Genera un documento A4 horizontal en memoria, sin archivos temporales:
 * cabecera con título, filtros aplicados y fecha de generación; tabla con
 * cabecera repetida en cada página y numeración al pie.
 *
 * Las celdas llegan con el mismo formato que el CSV. Las fechas calendario
 * (`YYYY-MM-DD`) se muestran sin conversión de zona; los instantes ISO se
 * convierten a la zona configurada para no desplazar el día.
 */

export const PDF_MAX_ROWS = 5_000;

/**
 * Indica si una exportación PDF supera el límite seguro. Devuelve los datos
 * para el error o `null` si está dentro del límite. Es una función pura para
 * poder probar el borde sin generar miles de filas.
 */
export function pdfRowLimitExceeded(
  rowCount: number,
): { rows: number; limit: number } | null {
  return rowCount > PDF_MAX_ROWS
    ? { rows: rowCount, limit: PDF_MAX_ROWS }
    : null;
}

const PAGE_MARGIN = 32;
const FOOTER_MARGIN = 40;
const FONT = 'Helvetica';
const FONT_BOLD = 'Helvetica-Bold';
const FONT_SIZE = 7;
const HEADER_FONT_SIZE = 7;
const LINE_HEIGHT = 9;
const MAX_LINES = 3;
const CELL_PADDING = 2.5;
const TABLE_HEADER_HEIGHT = 20;
const MIN_COLUMN_WIDTH = 26;
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export interface ReportPdfOptions {
  title: string;
  subtitle?: string;
  filters: string[];
  header: string[];
  rows: CsvCell[][];
  generatedAt: Date;
  timeZone: string;
}

interface Layout {
  left: number;
  width: number;
  bottom: number;
}

function layout(doc: PDFKit.PDFDocument): Layout {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  return { left, width, bottom: doc.page.height - FOOTER_MARGIN };
}

function dateTimeParts(
  instant: Date,
  timeZone: string,
): Record<string, string> {
  const parts = new Intl.DateTimeFormat('es-PE', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(instant);

  return Object.fromEntries(
    parts
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
}

/** Formatea una fecha y hora en la zona configurada (`dd/mm/aaaa hh:mm`). */
export function formatPdfDateTime(instant: Date, timeZone: string): string {
  const parts = dateTimeParts(instant, timeZone);
  return `${parts['day']}/${parts['month']}/${parts['year']} ${parts['hour']}:${parts['minute']}`;
}

/**
 * Convierte una celda del reporte a texto legible.
 *
 * - `YYYY-MM-DD` se interpreta como fecha calendario y no se desplaza.
 * - Un instante ISO se muestra en la zona configurada.
 * - El resto se deja tal cual, igual que en el CSV.
 */
export function formatPdfCell(value: CsvCell, timeZone: string): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    return String(value);
  }
  const text = String(value);
  if (CALENDAR_DATE.test(text)) {
    const [year, month, day] = text.split('-');
    return `${day}/${month}/${year}`;
  }
  if (ISO_DATETIME.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return formatPdfDateTime(date, timeZone);
    }
  }
  return text;
}

function computeColumnWidths(
  doc: PDFKit.PDFDocument,
  options: ReportPdfOptions,
  usableWidth: number,
): number[] {
  const weights = options.header.map((label, index) => {
    let longest = label.length;
    for (const row of options.rows.slice(0, 50)) {
      const length = formatPdfCell(row[index], options.timeZone).length;
      if (length > longest) {
        longest = length;
      }
    }
    return Math.max(6, Math.min(longest, 28));
  });

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let widths = weights.map((weight) => (usableWidth * weight) / totalWeight);

  // Garantiza un ancho mínimo legible y reparte el exceso entre las columnas
  // que aún pueden ceder espacio.
  for (let pass = 0; pass < 4; pass += 1) {
    const deficit = widths.reduce(
      (sum, width) => sum + Math.max(0, MIN_COLUMN_WIDTH - width),
      0,
    );
    if (deficit === 0) {
      break;
    }
    const flexible = widths.map((width) =>
      Math.max(0, width - MIN_COLUMN_WIDTH),
    );
    const flexibleTotal = flexible.reduce((sum, width) => sum + width, 0);
    if (flexibleTotal <= 0) {
      break;
    }
    widths = widths.map((width, index) =>
      width < MIN_COLUMN_WIDTH
        ? MIN_COLUMN_WIDTH
        : width - (deficit * flexible[index]) / flexibleTotal,
    );
  }

  const total = widths.reduce((sum, width) => sum + width, 0);
  return widths.map((width) => (width * usableWidth) / total);
}

function drawFirstPageHeader(
  doc: PDFKit.PDFDocument,
  options: ReportPdfOptions,
): number {
  const { left, width } = layout(doc);
  let y = doc.page.margins.top;

  doc
    .font(FONT_BOLD)
    .fontSize(14)
    .fillColor('#111827')
    .text(options.title, left, y, { width });
  y = doc.y + 3;

  doc
    .font(FONT)
    .fontSize(8)
    .fillColor('#4b5563')
    .text(
      options.subtitle ?? 'SITE - Inventario y trazabilidad de extintores',
      left,
      y,
      { width },
    );
  y = doc.y + 2;

  doc
    .fontSize(7)
    .fillColor('#6b7280')
    .text(
      `Generado: ${formatPdfDateTime(options.generatedAt, options.timeZone)} | Registros: ${options.rows.length}`,
      left,
      y,
      { width },
    );
  y = doc.y + 2;

  const filters =
    options.filters.length > 0
      ? options.filters.join(' | ')
      : 'Sin filtros adicionales';
  doc.text(`Filtros: ${filters}`, left, y, { width });
  y = doc.y + 8;

  doc
    .save()
    .lineWidth(0.6)
    .strokeColor('#d1d5db')
    .moveTo(left, y)
    .lineTo(left + width, y)
    .stroke()
    .restore();

  return y + 8;
}

function drawContinuationHeader(
  doc: PDFKit.PDFDocument,
  title: string,
): number {
  const { left, width } = layout(doc);
  const y = doc.page.margins.top;
  doc
    .font(FONT_BOLD)
    .fontSize(9)
    .fillColor('#111827')
    .text(`${title} (continuación)`, left, y, { width });
  return doc.y + 6;
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  header: string[],
  widths: number[],
  y: number,
): number {
  const { left } = layout(doc);
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);

  doc
    .save()
    .rect(left, y, totalWidth, TABLE_HEADER_HEIGHT)
    .fill('#1f2937')
    .restore();

  doc.font(FONT_BOLD).fontSize(HEADER_FONT_SIZE).fillColor('#ffffff');
  let x = left;
  header.forEach((label, index) => {
    doc.text(label, x + CELL_PADDING, y + 6, {
      width: Math.max(0, widths[index] - 2 * CELL_PADDING),
      height: TABLE_HEADER_HEIGHT - 8,
      ellipsis: true,
      lineBreak: false,
    });
    x += widths[index];
  });

  doc
    .save()
    .lineWidth(0.4)
    .strokeColor('#d1d5db')
    .rect(left, y, totalWidth, TABLE_HEADER_HEIGHT)
    .stroke()
    .restore();

  return y + TABLE_HEADER_HEIGHT;
}

function measureRow(
  doc: PDFKit.PDFDocument,
  options: ReportPdfOptions,
  row: CsvCell[],
  widths: number[],
): number {
  doc.font(FONT).fontSize(FONT_SIZE);
  let height = LINE_HEIGHT;

  widths.forEach((width, index) => {
    const text = formatPdfCell(row[index], options.timeZone);
    if (text === '') {
      return;
    }
    const innerWidth = width - 2 * CELL_PADDING;
    if (innerWidth <= 0) {
      return;
    }
    const measured = doc.heightOfString(text, {
      width: innerWidth,
      lineGap: 0,
    });
    if (measured > height) {
      height = measured;
    }
  });

  return Math.min(height, MAX_LINES * LINE_HEIGHT) + 2 * CELL_PADDING;
}

function drawRow(
  doc: PDFKit.PDFDocument,
  options: ReportPdfOptions,
  row: CsvCell[],
  widths: number[],
  y: number,
  shaded: boolean,
): number {
  const { left } = layout(doc);
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);
  const height = measureRow(doc, options, row, widths);

  if (shaded) {
    doc.save().rect(left, y, totalWidth, height).fill('#f3f4f6').restore();
  }

  doc.font(FONT).fontSize(FONT_SIZE).fillColor('#111827');
  let x = left;
  widths.forEach((width, index) => {
    const text = formatPdfCell(row[index], options.timeZone);
    doc.text(text, x + CELL_PADDING, y + CELL_PADDING, {
      width: Math.max(0, width - 2 * CELL_PADDING),
      height: height - 2 * CELL_PADDING,
      ellipsis: true,
      lineBreak: true,
    });
    x += width;
  });

  doc
    .save()
    .lineWidth(0.4)
    .strokeColor('#d1d5db')
    .rect(left, y, totalWidth, height)
    .stroke();
  let borderX = left;
  widths.slice(0, -1).forEach((width) => {
    borderX += width;
    doc.moveTo(borderX, y).lineTo(borderX, y + height);
  });
  doc.stroke().restore();

  return height;
}

function drawFooters(doc: PDFKit.PDFDocument): void {
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    const previousBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const { left, width } = layout(doc);
    doc
      .font(FONT)
      .fontSize(7)
      .fillColor('#6b7280')
      .text(
        `Página ${index + 1} de ${range.count}`,
        left,
        doc.page.height - 24,
        {
          width,
          align: 'center',
          lineBreak: false,
        },
      );

    doc.page.margins.bottom = previousBottom;
  }
}

/**
 * Construye el PDF completo en memoria. El llamador decide el nombre y las
 * cabeceras HTTP; aquí no se escribe ningún archivo.
 */
export function buildReportPdf(options: ReportPdfOptions): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: {
      top: PAGE_MARGIN,
      right: PAGE_MARGIN,
      bottom: PAGE_MARGIN,
      left: PAGE_MARGIN,
    },
    bufferPages: true,
    info: {
      Title: options.title,
      Author: 'SITE',
      Creator: 'SITE',
    },
  });

  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const widths = computeColumnWidths(doc, options, layout(doc).width);

  let y = drawFirstPageHeader(doc, options);
  y = drawTableHeader(doc, options.header, widths, y);

  if (options.rows.length === 0) {
    doc
      .font(FONT)
      .fontSize(9)
      .fillColor('#4b5563')
      .text(
        'Sin registros para los filtros aplicados.',
        layout(doc).left,
        y + 12,
        {
          width: layout(doc).width,
        },
      );
  }

  options.rows.forEach((row, index) => {
    const rowHeight = measureRow(doc, options, row, widths);
    if (y + rowHeight > layout(doc).bottom) {
      doc.addPage();
      y = drawContinuationHeader(doc, options.title);
      y = drawTableHeader(doc, options.header, widths, y);
    }
    y += drawRow(doc, options, row, widths, y, index % 2 === 1);
  });

  drawFooters(doc);
  doc.end();

  return finished;
}
