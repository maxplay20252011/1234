import { amountInBase, type Budget, type Txn } from '@/core/types';
import { monthKey, type MonthKey } from '@/core/dates';
import type { Currency } from '@/core/money';

export type BudgetState = 'ok' | 'cerca' | 'pasado';

export interface BudgetStatus {
  state: BudgetState;
  /** gastado / límite, en % (puede pasar de 100) */
  pct: number;
  remainingMinor: number;
  overMinor: number;
}

export function budgetStatus(spentMinor: number, limitMinor: number, alertPct = 80): BudgetStatus {
  const pct = limitMinor > 0 ? (spentMinor / limitMinor) * 100 : spentMinor > 0 ? Infinity : 0;
  const state: BudgetState = spentMinor > limitMinor ? 'pasado' : pct >= alertPct ? 'cerca' : 'ok';
  return {
    state,
    pct: Number.isFinite(pct) ? Math.round(pct * 10) / 10 : 999,
    remainingMinor: Math.max(0, limitMinor - spentMinor),
    overMinor: Math.max(0, spentMinor - limitMinor),
  };
}

export interface SpendResult {
  byCategory: Map<string, number>;
  totalMinor: number;
  /** Gastos en USD sin cotización: no se suman ni se inventan. */
  skippedNoFx: number;
}

const UNCATEGORIZED = '__sin_categoria__';
export { UNCATEGORIZED };

/** Gasto del mes por categoría, en moneda base. Ignora ingresos y transferencias internas. */
export function spendByCategory(txns: Txn[], month: MonthKey, base: Currency = 'ARS'): SpendResult {
  const byCategory = new Map<string, number>();
  let total = 0;
  let skipped = 0;
  for (const t of txns) {
    if (t.kind !== 'gasto' || monthKey(t.occurredOn) !== month) continue;
    const v = amountInBase(t, base);
    if (v === null) {
      skipped++;
      continue;
    }
    const key = t.categoryId ?? UNCATEGORIZED;
    byCategory.set(key, (byCategory.get(key) ?? 0) + v);
    total += v;
  }
  return { byCategory, totalMinor: total, skippedNoFx: skipped };
}

export interface BudgetLine extends BudgetStatus {
  categoryId: string;
  limitMinor: number;
  spentMinor: number;
}

export function budgetOverview(budgets: Budget[], spend: SpendResult): BudgetLine[] {
  return budgets
    .map((b) => {
      const spent = spend.byCategory.get(b.categoryId) ?? 0;
      return { categoryId: b.categoryId, limitMinor: b.limitMinor, spentMinor: spent, ...budgetStatus(spent, b.limitMinor, b.alertPct) };
    })
    .sort((a, b) => b.pct - a.pct);
}

/** Presupuestos que cruzaron el umbral de alerta (para notificar/mostrar). */
export function budgetAlerts(lines: BudgetLine[]): BudgetLine[] {
  return lines.filter((l) => l.state !== 'ok');
}
