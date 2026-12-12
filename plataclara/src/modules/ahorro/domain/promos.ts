import { addDays, dayOfWeek, isoWeekKey, monthKey, type ISODate, type MonthKey } from '@/core/dates';
import { containsWords } from '@/modules/gastos/domain/categorizer';
import { normalizeText } from '@/core/ids';
import { applyPct, type Currency } from '@/core/money';
import type { Promo } from '@/core/data/catalog';
import { amountInBase, type PaymentMethod, type Txn } from '@/core/types';

/**
 * Cruza los gastos reales del usuario con el catálogo de promos.
 *
 * Reglas:
 *  - Solo cuentan promos de medios de pago que el usuario DECLARÓ tener.
 *  - Se respeta vigencia, día de la semana, compra mínima y el tope de reintegro por período.
 *  - Por cada gasto se elige UNA promo (la que más ahorra): no se suman promos incompatibles.
 *  - El tope es compartido entre gastos: se consume en orden cronológico.
 *  - "Ya aprovechás": el gasto se pagó con un medio que tiene esa promo.
 *    "Extra": ahorro adicional si lo hubieras pagado con otro medio que declaraste.
 *  - Es una estimación sobre gastos pasados. Las condiciones reales mandan.
 */

export function methodMatches(promo: Promo, pm: PaymentMethod): boolean {
  if (promo.method.kind !== pm.kind) return false;
  if (normalizeText(promo.method.issuer) !== normalizeText(pm.issuer)) return false;
  if (promo.method.brand && normalizeText(promo.method.brand) !== normalizeText(pm.brand ?? '')) return false;
  return true;
}

export function promoActiveOn(promo: Promo, date: ISODate): boolean {
  if (date < promo.validFrom || date > promo.validTo) return false;
  if (promo.daysOfWeek && promo.daysOfWeek.length && !promo.daysOfWeek.includes(dayOfWeek(date))) return false;
  return true;
}

export function promoCoversTxn(promo: Promo, t: Txn, categoryKeyOf: (categoryId: string | null) => string | null): boolean {
  const key = categoryKeyOf(t.categoryId);
  const merchant = normalizeText(t.merchant);
  const byCategory = !!key && promo.categoryKeys.includes(key);
  const byMerchant = promo.merchants.some((m) => containsWords(merchant, normalizeText(m)));
  // Si la promo lista comercios Y categorías, alcanza con cumplir una.
  return byCategory || byMerchant;
}

function periodKey(promo: Promo, t: Txn): string {
  switch (promo.capPeriod) {
    case 'mes':
      return monthKey(t.occurredOn);
    case 'semana':
      return isoWeekKey(t.occurredOn);
    case 'dia':
      return t.occurredOn;
    case 'operacion':
      return t.id;
  }
}

export interface PromoApplication {
  txnId: string;
  promoId: string;
  savingMinor: number;
  /** Lo que ya ahorra ese gasto con el medio con el que se pagó. */
  alreadySavingMinor: number;
  usingAlready: boolean;
}

export interface PromoLine {
  promoId: string;
  title: string;
  spendMinor: number;
  savingMinor: number;
  extraMinor: number;
  txnCount: number;
  capMinor: number | null;
  capReached: boolean;
}

export interface PromoReport {
  month: MonthKey;
  /** Ahorro total si cada gasto usara la mejor promo de tus medios de pago. */
  potentialMinor: number;
  /** Ahorro que ya estarías capturando con los medios que usaste. */
  alreadyMinor: number;
  /** Ahorro adicional posible: potencial menos lo que ya capturás. */
  extraMinor: number;
  applications: PromoApplication[];
  lines: PromoLine[];
  skippedNoFx: number;
}

interface Eval {
  chosen: Map<string, { promoId: string; saving: number }>;
}

function evaluate(
  txns: Txn[],
  promos: Promo[],
  allowed: (promo: Promo, t: Txn) => boolean,
  categoryKeyOf: (id: string | null) => string | null,
  base: Currency,
): Eval {
  const used = new Map<string, number>();
  const chosen = new Map<string, { promoId: string; saving: number }>();
  const ordered = [...txns].sort((a, b) => (a.occurredOn === b.occurredOn ? b.amountMinor - a.amountMinor : a.occurredOn < b.occurredOn ? -1 : 1));

  for (const t of ordered) {
    const amount = amountInBase(t, base);
    if (amount === null) continue;
    let best: { promoId: string; saving: number; capKey: string } | null = null;

    for (const p of promos) {
      if (!allowed(p, t)) continue;
      if (!promoActiveOn(p, t.occurredOn)) continue;
      if (!promoCoversTxn(p, t, categoryKeyOf)) continue;
      if (p.minSpendMinor && amount < p.minSpendMinor) continue;

      let saving = applyPct(amount, p.percent);
      const capKey = `${p.id}|${periodKey(p, t)}`;
      if (p.capMinor !== null && p.capMinor !== undefined) {
        const remaining = p.capMinor - (used.get(capKey) ?? 0);
        saving = Math.min(saving, Math.max(0, remaining));
      }
      if (saving <= 0) continue;
      if (!best || saving > best.saving || (saving === best.saving && p.id < best.promoId)) {
        best = { promoId: p.id, saving, capKey };
      }
    }
    if (best) {
      used.set(best.capKey, (used.get(best.capKey) ?? 0) + best.saving);
      chosen.set(t.id, { promoId: best.promoId, saving: best.saving });
    }
  }
  return { chosen };
}

export interface PromoEngineInput {
  txns: Txn[];
  promos: Promo[];
  methods: PaymentMethod[];
  month: MonthKey;
  categoryKeyOf: (categoryId: string | null) => string | null;
  base?: Currency;
}

export function estimatePromoSavings(input: PromoEngineInput): PromoReport {
  const base = input.base ?? 'ARS';
  const monthTxns = input.txns.filter((t) => t.kind === 'gasto' && monthKey(t.occurredOn) === input.month);
  const skippedNoFx = monthTxns.filter((t) => amountInBase(t, base) === null).length;
  const methodById = new Map(input.methods.map((m) => [m.id, m]));

  const owned = (p: Promo) => input.methods.some((m) => methodMatches(p, m));
  const ownedPromos = input.promos.filter(owned);

  // Pasada 1: lo que ya capturás (solo promos del medio con el que pagaste cada gasto).
  const already = evaluate(
    monthTxns,
    ownedPromos,
    (p, t) => {
      const pm = t.paymentMethodId ? methodById.get(t.paymentMethodId) : undefined;
      return !!pm && methodMatches(p, pm);
    },
    input.categoryKeyOf,
    base,
  );
  // Pasada 2: lo que podrías capturar usando cualquiera de tus medios.
  const potential = evaluate(monthTxns, ownedPromos, () => true, input.categoryKeyOf, base);

  const applications: PromoApplication[] = [];
  const lineMap = new Map<string, PromoLine>();
  const promoById = new Map(input.promos.map((p) => [p.id, p]));
  let potentialMinor = 0;
  let alreadyMinor = 0;

  for (const t of monthTxns) {
    const a = already.chosen.get(t.id);
    if (a) alreadyMinor += a.saving;
    const p = potential.chosen.get(t.id);
    if (!p) continue;
    potentialMinor += p.saving;
    const alreadySaving = a?.saving ?? 0;
    const extra = Math.max(0, p.saving - alreadySaving);
    applications.push({
      txnId: t.id,
      promoId: p.promoId,
      savingMinor: p.saving,
      alreadySavingMinor: alreadySaving,
      usingAlready: !!a && a.promoId === p.promoId,
    });
    const promo = promoById.get(p.promoId)!;
    const line =
      lineMap.get(p.promoId) ??
      ({ promoId: p.promoId, title: promo.title, spendMinor: 0, savingMinor: 0, extraMinor: 0, txnCount: 0, capMinor: promo.capMinor, capReached: false } as PromoLine);
    line.spendMinor += amountInBase(t, base) ?? 0;
    line.savingMinor += p.saving;
    line.extraMinor += extra;
    line.txnCount += 1;
    lineMap.set(p.promoId, line);
  }

  for (const line of lineMap.values()) {
    const promo = promoById.get(line.promoId)!;
    // Aproximación para mostrar: si el ahorro llegó al tope de los períodos involucrados.
    line.capReached = promo.capMinor !== null && promo.capPeriod === 'mes' && line.savingMinor >= promo.capMinor;
  }

  return {
    month: input.month,
    potentialMinor,
    alreadyMinor,
    extraMinor: Math.max(0, potentialMinor - alreadyMinor),
    applications,
    lines: [...lineMap.values()].sort((a, b) => b.extraMinor - a.extraMinor || b.savingMinor - a.savingMinor),
    skippedNoFx,
  };
}

/** Ventana de N días hacia atrás desde hoy (inclusive) — útil para "últimos 30 días". */
export function lastDaysRange(today: ISODate, days: number): { from: ISODate; to: ISODate } {
  return { from: addDays(today, -(days - 1)), to: today };
}
