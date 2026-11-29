import { defaultMovedAt, toLocalInputValue } from './movement-datetime';

describe('movement-datetime', () => {
  it('formatea la fecha local con segundos', () => {
    expect(toLocalInputValue(new Date(2026, 10, 20, 9, 5, 3))).toBe(
      '2026-11-20T09:05:03',
    );
  });

  it('rellena mes, día, hora, minuto y segundo con dos dígitos', () => {
    expect(toLocalInputValue(new Date(2026, 0, 2, 3, 4, 5))).toBe(
      '2026-01-02T03:04:05',
    );
  });

  it('suma un segundo a la fecha por defecto', () => {
    expect(defaultMovedAt(new Date(2026, 10, 20, 23, 59, 59))).toBe(
      '2026-11-21T00:00:00',
    );
  });
});
