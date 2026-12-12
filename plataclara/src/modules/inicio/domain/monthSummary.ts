import { addMonthsToKey, daysInMonthKey, diffDays, monthKey, monthStart, type ISODate } from '@/core/dates';
import { amountInBase, type Category, type RecurringItem, type Txn } from '@/core/types';
import type { Currency } from '@/core/money';

/**
 * "Cuánto podés ahorrar este mes": plata que se proyecta que te sobra.
 *
 *   ahorro = ingreso del mes − gastos fijos − gastos variables proyectados
 *
 * - Ingreso: el declarado en el perfil, o lo ya cobrado si fue mayor.
 * - Fijos: lo mayor entre tus gastos recurrentes cargados y lo ya gastado en categorías fijas.
 * - Variables: ritmo de gasto diario × días del mes (con piso en lo ya gastado).
 *   Con menos de 7 días de datos se usa el ritmo del mes anterior si existe.
 * Si falta el ingreso, NO se inventa un número: se pide el dato.
 */

export type HeroState = 'sin_ingreso' | 'positivo' | 'justo' | 'negativo';
export type HeroConfidence = 'alta' | 'media' | 'baja';

export interface Hero {
  amountMinor: number | null;
  state: HeroState;
  confidence: HeroConfidence;
  breakdown: {
    incomeMinor: number;
    fixedMinor: number;
    variableSoFarMinor: number;
    variableProjectedMinor: number;
    daysElapsed: number;
    daysInMonth: number;
  };
  missing: string[];
  skippedNoFx: number;
}

export interface HeroInput {
  today: ISODate;
  txns: Txn[];
  categories: Category[];
  monthlyIncomeMinor: number | null;
  recurring: RecurringItem[];
  base?: Currency;
}

export function computeHero(input: HeroInput): Hero {
  const base = input.base ?? 'ARS';
  const month = monthKey(input.today);
  const prev = addMonthsToKey(month, -1);
  const dim = daysInMonthKey(month);
  const daysElapsed = Math.max(1, diffDays(monthStart(month), input.today) + 1);
  const fixedIds = new Set(input.categories.filter((c) => c.isFixed).map((c) => c.id));

  let incomeSoFar = 0;
  let fixedSpent = 0;
  let varSpent = 0;
  let prevVar = 0;
  let skipped = 0;
  let txCount = 0;

  for (const t of input.txns) {
    const m = monthKey(t.occurredOn);
    if (m !== month && m !== prev) continue;
    if (t.kind === 'transf_interna') continue;
    const v = amountInBase(t, base);
    if (v === null) {
      if (m === month) skipped++;
      continue;
    }
    if (t.kind === 'ingreso') {
      if (m === month) incomeSoFar += v;
      continue;
    }
    const isFixed = !!t.categoryId && fixedIds.has(t.categoryId);
    if (m === month) {
      txCount++;
      if (isFixed) fixedSpent += v;
      else varSpent += v;
    } else if (!isFixed) {
      prevVar += v;
    }
  }

  const recurringTotal = input.recurring.filter((r) => r.active && r.currency === base).reduce((a, r) => a + r.amountMinor, 0);
  const fixedExpected = Math.max(recurringTotal, fixedSpent);

  const income = Math.max(input.monthlyIncomeMinor ?? 0, incomeSoFar);

  const prevDim = daysInMonthKey(prev);
  let dailyRate = varSpent / daysElapsed;
  if (daysElapsed < 7 && prevVar > 0) dailyRate = prevVar / prevDim;
  const variableProjected = Math.max(varSpent, Math.round(varSpent + dailyRate * (dim - daysElapsed)));

  const missing: string[] = [];
  if (income <= 0) missing.push('ingreso');
  if (txCount === 0) missing.push('gastos');

  const confidence: HeroConfidence = daysElapsed >= 15 && txCount >= 15 ? 'alta' : daysElapsed >= 7 && txCount >= 5 ? 'media' : 'baja';

  const breakdown = {
    incomeMinor: income,
    fixedMinor: fixedExpected,
    variableSoFarMinor: varSpent,
    variableProjectedMinor: variableProjected,
    daysElapsed,
    daysInMonth: dim,
  };

  if (income <= 0) {
    return { amountMinor: null, state: 'sin_ingreso', confidence, breakdown, missing, skippedNoFx: skipped };
  }

  const amount = income - fixedExpected - variableProjected;
  const state: HeroState = amount > income * 0.02 ? 'positivo' : amount >= -income * 0.02 ? 'justo' : 'negativo';
  return { amountMinor: amount, state, confidence, breakdown, missing, skippedNoFx: skipped };
}
