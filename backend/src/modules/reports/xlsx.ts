import { Buffer } from 'node:buffer';
import { Workbook, type Worksheet } from 'exceljs';
import { CsvCell } from './csv';

/**
 * Construcción de XLSX para los reportes (D-19, fase 2B).
 *
 * - Una hoja operativa con título, filtros y fecha de generación.
 * - Cabecera fija con autofiltro y panel inmovilizado.
 * - Fechas calendario e instantes tipados; los instantes se muestran en la
 *   zona configurada. Los números se escriben como números.
 * - El documento se genera en memoria; no se persisten archivos.
 */

export const XLSX_MAX_ROWS = 100_000;

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export type XlsxColumnType = 'text' | 'date' | 'datetime' | 'number';

export interface ReportXlsxOptions {
  title: string;
  filters: string[];
  header: string[];
  rows: CsvCell[][];
  generatedAt: Date;
  timeZone: string;
  columns: readonly XlsxColumnType[];
}

/**
 * Indica si una exportación XLSX supera el límite de seguridad. Devuelve los
 * datos para el error o `null` si está dentro del límite. Es una función pura
 * para probar el borde sin generar miles de filas.
 */
export function xlsxRowLimitExceeded(
  rowCount: number,
): { rows: number; limit: number } | null {
  return rowCount > XLSX_MAX_ROWS
    ? { rows: rowCount, limit: XLSX_MAX_ROWS }
    : null;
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
    hourCycle: 'h23',
  }).formatToParts(instant);

  return Object.fromEntries(
    parts
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
}

/** Fecha y hora de un instante en la zona configurada, lista para Excel. */
export function xlsxDateTime(instant: Date, timeZone: string): Date | null {
  if (Number.isNaN(instant.getTime())) {
    return null;
  }
  const parts = dateTimeParts(instant, timeZone);
  const value = new Date(
    Date.UTC(
      Number(parts['year']),
      Number(parts['month']) - 1,
      Number(parts['day']),
      Number(parts['hour']),
      Number(parts['minute']),
    ),
  );
  return Number.isNaN(value.getTime()) ? null : value;
}

/** Fecha calendario `YYYY-MM-DD` sin desplazamiento de zona. */
export function xlsxCalendarDate(value: string): Date | null {
  if (!CALENDAR_DATE.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().slice(0, 10) === value ? date : null;
}

function cellValue(
  value: CsvCell,
  type: XlsxColumnType,
  timeZone: string,
): string | number | Date | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const text = String(value);
  if (type === 'date') {
    return xlsxCalendarDate(text) ?? text;
  }
  if (type === 'datetime') {
    if (!ISO_DATETIME.test(text)) {
      return text;
    }
    const date = new Date(text);
    return xlsxDateTime(date, timeZone) ?? text;
  }
  if (type === 'number') {
    const number = typeof value === 'number' ? value : Number(text);
    return Number.isFinite(number) ? number : text;
  }
  return text;
}

function columnWidth(header: string, rows: CsvCell[][], index: number): number {
  let longest = header.length;
  for (const row of rows.slice(0, 200)) {
    const value = row[index];
    const length =
      value === null || value === undefined ? 0 : String(value).length;
    if (length > longest) {
      longest = length;
    }
  }
  return Math.max(10, Math.min(longest + 2, 42));
}

function styleHeader(sheet: Worksheet, row: number, columns: number): void {
  for (let column = 1; column <= columns; column += 1) {
    const cell = sheet.getCell(row, column);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1F4E79' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF9E9E9E' } },
    };
  }
}

function styleData(
  sheet: Worksheet,
  firstRow: number,
  lastRow: number,
  columns: number,
): void {
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const cell = sheet.getCell(row, column);
      cell.font = { size: 9 };
      cell.alignment = { vertical: 'top' };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFD9D9D9' } },
      };
    }
  }
}

/**
 * Genera el libro XLSX en memoria. No escribe archivos temporales.
 */
export async function buildReportXlsx(
  options: ReportXlsxOptions,
): Promise<Buffer> {
  const workbook = new Workbook();
  workbook.creator = 'SITE';
  workbook.created = options.generatedAt;

  const sheet = workbook.addWorksheet('Reporte', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const lastColumn = options.header.length;

  sheet.mergeCells(1, 1, 1, lastColumn);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = options.title;
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF1F4E79' } };
  titleCell.alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 24;

  const generated = dateTimeParts(options.generatedAt, options.timeZone);
  const generatedText = `${generated['day']}/${generated['month']}/${generated['year']} ${generated['hour']}:${generated['minute']}`;
  const summary = sheet.getCell(2, 1);
  summary.value = `Generado: ${generatedText} | Registros: ${options.rows.length}`;
  summary.font = { size: 9, color: { argb: 'FF595959' } };

  sheet.mergeCells(3, 1, 3, lastColumn);
  const filters = sheet.getCell(3, 1);
  filters.value =
    options.filters.length === 0
      ? 'Filtros: sin filtros'
      : `Filtros: ${options.filters.join(' | ')}`;
  filters.font = { size: 9, color: { argb: 'FF595959' } };
  filters.alignment = { wrapText: true };

  const headerRow = 5;
  const header = sheet.getRow(headerRow);
  options.header.forEach((label, index) => {
    header.getCell(index + 1).value = label;
  });
  styleHeader(sheet, headerRow, lastColumn);
  header.height = 28;

  const firstDataRow = headerRow + 1;
  options.rows.forEach((values, rowIndex) => {
    const row = sheet.getRow(firstDataRow + rowIndex);
    for (let index = 0; index < lastColumn; index += 1) {
      const type = options.columns[index] ?? 'text';
      const cell = row.getCell(index + 1);
      const value = cellValue(values[index], type, options.timeZone);
      cell.value = value;
      if (value instanceof Date) {
        cell.numFmt = type === 'datetime' ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
      }
    }
  });

  const lastRow = Math.max(
    firstDataRow - 1,
    firstDataRow + options.rows.length - 1,
  );
  if (options.rows.length > 0) {
    styleData(sheet, firstDataRow, lastRow, lastColumn);
  }

  for (let index = 0; index < lastColumn; index += 1) {
    sheet.getColumn(index + 1).width = columnWidth(
      options.header[index],
      options.rows,
      index,
    );
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRow }];
  sheet.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(lastRow, headerRow), column: lastColumn },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
