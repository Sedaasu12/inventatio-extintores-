import {
  MAX_DIGEST_DETAILS,
  dedupeDigestItems,
  renderDigest,
  type DigestItem,
} from './digest-template';

function item(overrides: Partial<DigestItem> = {}): DigestItem {
  return {
    assetCode: 'EXT-0001',
    eventType: 'RECARGA',
    dueDate: '2026-12-10',
    status: 'VENCIDO',
    daysRemaining: -4,
    ...overrides,
  };
}

describe('digest-template (fase 5)', () => {
  it('T-MAIL-02: deduplica por activo, categoría y estado', () => {
    const items: DigestItem[] = [
      item(),
      item({ dueDate: '2026-12-09' }),
      item({ eventType: 'INSPECCION' }),
      item({ status: 'POR_VENCER', daysRemaining: 2 }),
    ];

    const unique = dedupeDigestItems(items);

    expect(unique).toHaveLength(3);
    expect(unique.filter((row) => row.eventType === 'RECARGA')).toHaveLength(2);
  });

  it('T-MAIL-03: la plantilla no expone serie, documento, ubicación ni tercero', () => {
    const content = renderDigest(
      '2026-12-14',
      [
        item({
          assetCode: 'EXT-0001',
          eventType: 'MANTENIMIENTO',
          dueDate: '2026-12-20',
          status: 'POR_VENCER',
          daysRemaining: 6,
        }),
      ],
      'https://site.test/app/alertas',
    );

    expect(content.subject).toContain('14/12/2026');
    expect(content.text).toContain('EXT-0001');
    expect(content.text).toContain('Mantenimiento');
    expect(content.text).toContain('vence en 6 día(s) (20/12/2026)');
    expect(content.text).toContain('https://site.test/app/alertas');
    expect(content.html).toContain('EXT-0001');
    expect(content.html).not.toMatch(/serie|documento|ubicaci[oó]n|proveedor/i);
    expect(content.text).not.toMatch(/serie|documento|proveedor/i);
  });

  it('T-MAIL-03b: escapa HTML del código de activo', () => {
    const content = renderDigest(
      '2026-12-14',
      [item({ assetCode: '<script>alert(1)</script>' })],
      null,
    );

    expect(content.html).not.toContain('<script>alert(1)</script>');
    expect(content.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('T-MAIL-04: con más de 200 ítems detalla 200 e informa el total', () => {
    const items: DigestItem[] = Array.from(
      { length: MAX_DIGEST_DETAILS + 25 },
      (_value, index) =>
        item({
          assetCode: `EXT-${String(index).padStart(4, '0')}`,
          eventType: 'RECARGA',
          status: 'VENCIDO',
        }),
    );

    const content = renderDigest('2026-12-14', items, null);

    expect(content.text).toContain(`Total de alertas: ${items.length}`);
    expect(content.text).toContain(
      `Se muestran ${MAX_DIGEST_DETAILS} de ${items.length} alertas.`,
    );
    expect(content.html).toContain(
      `Se muestran ${MAX_DIGEST_DETAILS} de ${items.length} alertas.`,
    );
    // Solo se enumeran los primeros 200 códigos.
    expect(content.text).toContain('EXT-0199');
    expect(content.text).not.toContain('EXT-0200 |');
  });

  it('separa vencidos y por vencer y omite secciones vacías', () => {
    const content = renderDigest(
      '2026-12-14',
      [item({ status: 'POR_VENCER', daysRemaining: 0 })],
      null,
    );

    expect(content.text).toContain('Por vencer (1)');
    expect(content.text).not.toContain('Vencidos (');
    expect(content.text).toContain('vence hoy (10/12/2026)');
  });
});
