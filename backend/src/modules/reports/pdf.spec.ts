import {
  PDF_MAX_ROWS,
  buildReportPdf,
  formatPdfCell,
  pdfRowLimitExceeded,
} from './pdf';

describe('PDF de reportes (fase 2A)', () => {
  const base = {
    title: 'Reporte de inventario',
    filters: ['Estado logístico: ASIGNADO'],
    header: ['Código', 'Ubicación', 'Fecha'],
    rows: [['EXT-000001', 'Almacén Central', '2026-12-07T15:30:00.000Z']],
    generatedAt: new Date('2026-12-07T12:00:00.000Z'),
    timeZone: 'America/Lima',
  };

  it('formatea fechas calendario sin desplazar el día', () => {
    expect(formatPdfCell('2026-12-07', 'America/Lima')).toBe('07/12/2026');
  });

  it('formatea instantes ISO en la zona configurada', () => {
    expect(formatPdfCell('2026-12-07T15:30:00.000Z', 'America/Lima')).toBe(
      '07/12/2026 10:30',
    );
  });

  it('conserva acentos y textos sin cambios', () => {
    expect(formatPdfCell('Almacén Central', 'America/Lima')).toBe(
      'Almacén Central',
    );
    expect(formatPdfCell('S/ 150.00', 'America/Lima')).toBe('S/ 150.00');
  });

  it('genera un PDF válido con acentos', async () => {
    const buffer = await buildReportPdf(base);
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buffer.toString('latin1')).toContain('%%EOF');
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it('genera un PDF válido sin filas', async () => {
    const buffer = await buildReportPdf({ ...base, rows: [] });
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('reparte las filas en varias páginas', async () => {
    const rows = Array.from({ length: 120 }, (_, index) => [
      `EXT-${String(index + 1).padStart(6, '0')}`,
      'Almacén Central de la sede principal',
      '2026-12-07T15:30:00.000Z',
      'ASIGNADO',
      'OPERATIVO',
      'Serie de prueba con un texto suficientemente largo',
    ]);

    const buffer = await buildReportPdf({
      ...base,
      header: ['Código', 'Ubicación', 'Fecha', 'Estado', 'Condición', 'Serie'],
      rows,
    });

    const pages = (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? [])
      .length;
    expect(pages).toBeGreaterThan(1);
  });

  it('expone el límite de filas del PDF', () => {
    expect(PDF_MAX_ROWS).toBe(5_000);
  });

  it('detecta el borde del límite de filas', () => {
    expect(pdfRowLimitExceeded(PDF_MAX_ROWS)).toBeNull();
    expect(pdfRowLimitExceeded(PDF_MAX_ROWS + 1)).toEqual({
      rows: PDF_MAX_ROWS + 1,
      limit: PDF_MAX_ROWS,
    });
  });
});
