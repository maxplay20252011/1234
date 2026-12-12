import { describe, expect, it } from 'vitest';
import { applyPct, formatMoney, minorToInput, mulRate, parseAmount } from '@/core/money';
import { addDays, addMonths, dayOfWeek, diffDays, isoWeekKey, isValidISO, monthKey, nextBusinessDay, monthLabel } from '@/core/dates';
import { hashString, normalizeText } from '@/core/ids';
import { amountInBase } from '@/core/types';

describe('parseAmount (formato argentino y anglosajón)', () => {
  it.each([
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['$ 1.234', 123400],
    ['-1.234,56', -123456],
    ['(500,00)', -50000],
    ['1234,5', 123450],
    ['1.234.567,89', 123456789],
    ['12.5', 1250],
    ['0,99', 99],
    ['1.000', 100000],
    ['15234,50-', -1523450],
    ['US$ 20,00', 2000],
  ])('%s -> %i', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });
  it.each(['', 'abc', '--', '1,2,3,4,5x'])('rechaza %j', (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe('formatMoney', () => {
  it('formatea pesos sin decimales y dólares con 2', () => {
    expect(formatMoney(123456, 'ARS')).toBe('$ 1.235');
    expect(formatMoney(123456, 'USD')).toBe('US$ 1.234,56');
    expect(formatMoney(-50000000, 'ARS')).toBe('-$ 500.000');
    expect(formatMoney(0, 'ARS')).toBe('$ 0');
  });
  it('modo privacidad oculta el monto', () => {
    expect(formatMoney(123456, 'ARS', { hidden: true })).toBe('$ ••••');
  });
  it('minorToInput', () => {
    expect(minorToInput(123450)).toBe('1234,50');
    expect(minorToInput(120000)).toBe('1200');
  });
});

describe('porcentajes y conversión (half up)', () => {
  it('applyPct', () => {
    expect(applyPct(1234567, 20)).toBe(246913);
    expect(applyPct(5, 50)).toBe(3);
  });
  it('mulRate con cotización decimal', () => {
    expect(mulRate(2000, '1050.5')).toBe(2101000);
  });
  it('amountInBase: USD sin cotización no se inventa', () => {
    expect(amountInBase({ amountMinor: 1000, currency: 'USD', fxRate: null })).toBeNull();
    expect(amountInBase({ amountMinor: 1000, currency: 'USD', fxRate: '1000' })).toBe(1000000);
    expect(amountInBase({ amountMinor: 500, currency: 'ARS', fxRate: null })).toBe(500);
  });
});

describe('fechas (calendario 2026: el 12/12/2026 es sábado)', () => {
  it('día de la semana', () => {
    expect(dayOfWeek('2026-12-12')).toBe(6);
    expect(dayOfWeek('2026-12-02')).toBe(3);
  });
  it('addDays / addMonths / diffDays', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(diffDays('2026-12-01', '2026-12-12')).toBe(11);
  });
  it('semana ISO en el cambio de año', () => {
    expect(isoWeekKey('2026-12-31')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-04')).toBe('2027-W01');
    expect(isoWeekKey('2026-12-14')).toBe('2026-W51');
  });
  it('próximo día hábil con feriados', () => {
    expect(nextBusinessDay('2026-12-19')).toBe('2026-12-21'); // sábado -> lunes
    expect(nextBusinessDay('2026-12-08', new Set(['2026-12-08']))).toBe('2026-12-09');
  });
  it('validación', () => {
    expect(isValidISO('2026-02-29')).toBe(false);
    expect(isValidISO('2028-02-29')).toBe(true);
    expect(monthKey('2026-12-12')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('Diciembre 2026');
  });
});

describe('texto', () => {
  it('normalizeText', () => {
    expect(normalizeText('  Café  DÍA*Compra #1 ')).toBe('cafe dia compra 1');
  });
  it('hashString es estable y distingue', () => {
    expect(hashString('a|b')).toBe(hashString('a|b'));
    expect(hashString('a|b')).not.toBe(hashString('a|c'));
  });
});
