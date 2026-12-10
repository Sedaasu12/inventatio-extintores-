import { Workbook } from 'exceljs';
import {
  XLSX_MAX_ROWS,
  buildReportXlsx,
  xlsxCalendarDate,
  xlsxDateTime,
  xlsxRowLimitExceeded,
} from './xlsx';

async function load(buffer: Buffer): Promise<Workbook> {
  const workbook = new Workbook();
  await workbook.xlsx.load(buffer as never);
  return workbook;
}

describe('XLSX de reportes (fase 2B)', () => {
  const base = {
    title: 'Reporte de inventario',
    filters: ['Estado logístico: ASIGNADO'],
    header: ['Código', 'Ubicación', 'Fecha', 'Registrado', 'Costo'],
    rows: [
      [
        'EXT-000001',
        'Almacén Central',
        '2026-12-07',
        '2026-12-07T15:30:00.000Z',
        '150.50',
      ],
    ],
    generatedAt: new Date('2026-12-07T12:00:00.000Z'),
    timeZone: 'America/Lima',
    columns: ['text', 'text', 'date', 'datetime', 'number'] as const,
  };

  it('interpreta fechas calendario sin desplazar el día', () => {
    expect(xlsxCalendarDate('2026-12-07')?.toISOString()).toBe(
      '2026-12-07T00:00:00.000Z',
    );
    expect(xlsxCalendarDate('2026-02-30')).toBeNull();
  });

  it('convierte instantes ISO a la zona configurada', () => {
    expect(
      xlsxDateTime(
        new Date('2026-12-07T15:30:00.000Z'),
        'America/Lima',
      )?.toISOString(),
    ).toBe('2026-12-07T10:30:00.000Z');
  });

  it('genera un libro válido con título, filtros y cabecera', async () => {
    const buffer = await buildReportXlsx(base);
    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK');

    const workbook = await load(buffer);
    const sheet = workbook.worksheets[0];
    expect(sheet.name).toBe('Reporte');
    expect(sheet.getCell('A1').value).toBe('Reporte de inventario');
    expect(sheet.getCell('A3').value).toContain('Estado logístico: ASIGNADO');
    expect(sheet.getCell('A5').value).toBe('Código');
    expect(sheet.getCell('E5').value).toBe('Costo');
    expect(sheet.getCell('A5').font?.bold).toBe(true);
    expect(sheet.autoFilter).toEqual('A5:E6');
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 5 });
  });

  it('escribe acentos, fechas y números con su tipo', async () => {
    const buffer = await buildReportXlsx(base);
    const sheet = (await load(buffer)).worksheets[0];

    expect(sheet.getCell('A6').value).toBe('EXT-000001');
    expect(sheet.getCell('B6').value).toBe('Almacén Central');
    expect(sheet.getCell('C6').value).toEqual(
      new Date('2026-12-07T00:00:00.000Z'),
    );
    expect(sheet.getCell('C6').numFmt).toBe('yyyy-mm-dd');
    expect(sheet.getCell('D6').value).toEqual(
      new Date('2026-12-07T10:30:00.000Z'),
    );
    expect(sheet.getCell('D6').numFmt).toBe('yyyy-mm-dd hh:mm');
    expect(sheet.getCell('E6').value).toBe(150.5);
  });

  it('genera un libro válido sin filas y conserva la cabecera', async () => {
    const buffer = await buildReportXlsx({ ...base, rows: [] });
    const sheet = (await load(buffer)).worksheets[0];

    expect(sheet.getCell('A5').value).toBe('Código');
    expect(sheet.autoFilter).toBe('A5:E5');
    expect(sheet.getCell('A6').value).toBeNull();
  });

  it('mantiene como texto los valores que parecen fórmulas', async () => {
    const buffer = await buildReportXlsx({
      ...base,
      rows: [['=SUM(1,2)', 'Sede', null, null, null]],
    });
    const sheet = (await load(buffer)).worksheets[0];

    expect(sheet.getCell('A6').value).toBe('=SUM(1,2)');
    expect(sheet.getCell('A6').formula).toBeUndefined();
  });

  it('usa el tipo texto ante una fecha inválida', async () => {
    const buffer = await buildReportXlsx({
      ...base,
      rows: [['EXT-1', 'Sede', '2026-02-30', 'no-es-fecha', 'abc']],
    });
    const sheet = (await load(buffer)).worksheets[0];

    expect(sheet.getCell('C6').value).toBe('2026-02-30');
    expect(sheet.getCell('D6').value).toBe('no-es-fecha');
    expect(sheet.getCell('E6').value).toBe('abc');
  });

  it('expone y comprueba el límite de filas', () => {
    expect(XLSX_MAX_ROWS).toBe(100_000);
    expect(xlsxRowLimitExceeded(XLSX_MAX_ROWS)).toBeNull();
    expect(xlsxRowLimitExceeded(XLSX_MAX_ROWS + 1)).toEqual({
      rows: XLSX_MAX_ROWS + 1,
      limit: XLSX_MAX_ROWS,
    });
  });
});
