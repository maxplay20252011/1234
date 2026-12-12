import Decimal from 'decimal.js';

/**
 * Dinero: siempre enteros en la unidad menor (centavos). Nunca floats.
 * Las tasas y porcentajes se calculan con Decimal y se redondean "half up".
 */
export type Currency = 'ARS' | 'USD';
export const CURRENCIES: Currency[] = ['ARS', 'USD'];

Decimal.set({ rounding: Decimal.ROUND_HALF_UP, precision: 40 });

export function D(v: Decimal.Value): Decimal {
  return new Decimal(v);
}

/** Convierte texto en formato argentino o anglosajón a centavos. null si no se puede leer. */
export function parseAmount(input: string): number | null {
  if (input == null) return null;
  let s = String(input).trim();
  if (!s) return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[\s$]|US|USD|ARS/gi, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.endsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return null;

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalSep: '.' | ',' | null = null;

  if (lastDot >= 0 && lastComma >= 0) {
    decimalSep = lastDot > lastComma ? '.' : ',';
  } else if (lastComma >= 0) {
    const count = (s.match(/,/g) ?? []).length;
    decimalSep = count === 1 ? ',' : null;
  } else if (lastDot >= 0) {
    const count = (s.match(/\./g) ?? []).length;
    const after = s.length - lastDot - 1;
    // "1.234" en Argentina es mil doscientos treinta y cuatro.
    decimalSep = count === 1 && after !== 3 ? '.' : null;
  }

  let intPart = s;
  let decPart = '';
  if (decimalSep) {
    const idx = s.lastIndexOf(decimalSep);
    intPart = s.slice(0, idx);
    decPart = s.slice(idx + 1);
  }
  intPart = intPart.replace(/[.,]/g, '');
  if (decPart && /[.,]/.test(decPart)) return null;
  if (!intPart && !decPart) return null;
  const value = D(`${intPart || '0'}.${decPart || '0'}`).times(100).round();
  const n = value.toNumber();
  if (!Number.isSafeInteger(n)) return null;
  return negative ? -n : n;
}

function groupThousands(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export interface FormatOptions {
  /** Oculta el monto (modo privacidad). */
  hidden?: boolean;
  /** Fuerza decimales. Por defecto: ARS sin decimales, USD con 2. */
  decimals?: number;
  /** Sin símbolo de moneda. */
  plain?: boolean;
}

export function formatMoney(minor: number, currency: Currency = 'ARS', opts: FormatOptions = {}): string {
  const symbol = opts.plain ? '' : currency === 'USD' ? 'US$ ' : '$ ';
  if (opts.hidden) return `${symbol}••••`;
  const decimals = opts.decimals ?? (currency === 'USD' ? 2 : 0);
  const neg = minor < 0;
  const abs = D(Math.abs(minor)).div(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const [i, f] = abs.toFixed(decimals).split('.');
  const body = groupThousands(i) + (decimals > 0 ? `,${f}` : '');
  return `${neg ? '-' : ''}${symbol}${body}`;
}

/** minor * pct/100, redondeado half-up. */
export function applyPct(minor: number, pct: Decimal.Value): number {
  return D(minor).times(pct).div(100).round().toNumber();
}

/** minor * rate, redondeado half-up. rate es string/number decimal (ej. cotización). */
export function mulRate(minor: number, rate: Decimal.Value): number {
  return D(minor).times(rate).round().toNumber();
}

/** Texto de un input de usuario a centavos, o null. Alias semántico. */
export function toMinor(input: string): number | null {
  return parseAmount(input);
}

/** Centavos a texto editable "1234,56" (sin separador de miles). */
export function minorToInput(minor: number): string {
  const neg = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const cents = abs % 100;
  return `${neg}${whole}${cents ? `,${String(cents).padStart(2, '0')}` : ''}`;
}
