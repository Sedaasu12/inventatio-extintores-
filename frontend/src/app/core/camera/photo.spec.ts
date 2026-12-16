import { CAMERA_MAX_EDGE, fitWithin, photoFileName } from './photo';

describe('fitWithin', () => {
  it('reduce el lado mayor y conserva la proporción', () => {
    expect(fitWithin(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitWithin(1200, 2400)).toEqual({ width: 800, height: 1600 });
  });

  it('no amplía una imagen que ya cabe', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('respeta un límite distinto al predeterminado', () => {
    expect(fitWithin(1000, 500, 400)).toEqual({ width: 400, height: 200 });
    expect(CAMERA_MAX_EDGE).toBe(1600);
  });

  it('rechaza dimensiones inválidas', () => {
    expect(() => fitWithin(0, 100)).toThrow(RangeError);
    expect(() => fitWithin(100, Number.NaN)).toThrow(RangeError);
    expect(() => fitWithin(100, 100, 0)).toThrow(RangeError);
  });
});

describe('photoFileName', () => {
  it('genera un nombre local con fecha y hora', () => {
    const date = new Date(2026, 11, 15, 9, 5, 7);
    expect(photoFileName(date)).toBe('foto-20261215-090507.jpg');
  });

  it('rechaza una fecha inválida', () => {
    expect(() => photoFileName(new Date('no-es-fecha'))).toThrow(RangeError);
  });
});
