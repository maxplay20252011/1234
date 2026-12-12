import { monthKey, isoWeekKey, type ISODate, type MonthKey } from '@/core/dates';
import { hashString, normalizeText } from '@/core/ids';
import { applyPct, type Currency } from '@/core/money';
import { amountInBase, type Txn } from '@/core/types';
import { containsWords } from '@/modules/gastos/domain/categorizer';
import { catId } from '@/modules/gastos/domain/defaultCategories';

/* --------------------- Suscripciones duplicadas --------------------- */

const FAMILIES: Array<{ id: string; label: string; members: string[] }> = [
  { id: 'video', label: 'streaming de video', members: ['netflix', 'disney', 'hbo', 'hbo max', 'prime video', 'amazon prime', 'paramount', 'apple tv', 'crunchyroll'] },
  { id: 'musica', label: 'música', members: ['spotify', 'deezer', 'youtube premium', 'youtube music', 'apple music', 'tidal'] },
  { id: 'nube', label: 'almacenamiento en la nube', members: ['icloud', 'google one', 'dropbox'] },
];

export interface SubscriptionFinding {
  type: 'familia' | 'doble_cobro';
  key: string;
  label: string;
  merchants: string[];
  monthlyMinor: number;
  /** Lo que ahorrarías si dejás de pagar el más barato (familia) o recuperás el cobro doble. */
  impactMinor: number;
}

export function detectSubscriptionIssues(txns: Txn[], month: MonthKey, base: Currency = 'ARS'): SubscriptionFinding[] {
  const subs = txns.filter(
    (t) => t.kind === 'gasto' && monthKey(t.occurredOn) === month && (t.categoryId === catId('suscripciones') || FAMILIES.some((f) => f.members.some((m) => containsWords(normalizeText(t.merchant), m)))),
  );
  const out: SubscriptionFinding[] = [];

  // Doble cobro: mismo comercio y mismo monto más de una vez en el mes.
  const groups = new Map<string, Txn[]>();
  for (const t of subs) {
    const k = `${normalizeText(t.merchant)}|${t.amountMinor}|${t.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const amount = amountInBase(list[0], base);
    if (amount === null) continue;
    out.push({ type: 'doble_cobro', key: `doble:${hashString(k)}`, label: `${list[0].merchant} aparece ${list.length} veces con el mismo monto`, merchants: [list[0].merchant], monthlyMinor: amount * list.length, impactMinor: amount * (list.length - 1) });
  }

  // Varios servicios de la misma familia.
  for (const fam of FAMILIES) {
    const byMerchant = new Map<string, number>();
    for (const t of subs) {
      const m = normalizeText(t.merchant);
      const member = fam.members.find((x) => containsWords(m, x));
      if (!member) continue;
      const v = amountInBase(t, base);
      if (v === null) continue;
      byMerchant.set(member, Math.max(byMerchant.get(member) ?? 0, v));
    }
    if (byMerchant.size >= 2) {
      const values = [...byMerchant.values()];
      out.push({
        type: 'familia',
        key: `familia:${fam.id}`,
        label: `Pagás ${byMerchant.size} servicios de ${fam.label}`,
        merchants: [...byMerchant.keys()],
        monthlyMinor: values.reduce((a, b) => a + b, 0),
        impactMinor: Math.min(...values),
      });
    }
  }
  return out.sort((a, b) => b.impactMinor - a.impactMinor);
}

/* ------------------------- Gastos hormiga ------------------------- */

export interface HormigaFinding {
  categoryId: string | null;
  count: number;
  totalMinor: number;
  /** Escenario: ahorro si recortás `reductionPct`% de estos gastos chicos. */
  impactMinor: number;
}

export interface HormigaResult {
  findings: HormigaFinding[];
  totalMinor: number;
  count: number;
  reductionPct: number;
}

export function detectHormiga(txns: Txn[], month: MonthKey, thresholdMinor: number, opts: { minCount?: number; reductionPct?: number; base?: Currency } = {}): HormigaResult {
  const minCount = opts.minCount ?? 5;
  const reductionPct = opts.reductionPct ?? 25;
  const base = opts.base ?? 'ARS';
  const groups = new Map<string | null, { count: number; total: number }>();
  for (const t of txns) {
    if (t.kind !== 'gasto' || monthKey(t.occurredOn) !== month) continue;
    const v = amountInBase(t, base);
    if (v === null || v >= thresholdMinor) continue;
    const g = groups.get(t.categoryId) ?? { count: 0, total: 0 };
    g.count += 1;
    g.total += v;
    groups.set(t.categoryId, g);
  }
  const findings: HormigaFinding[] = [];
  for (const [categoryId, g] of groups) {
    if (g.count < minCount) continue;
    findings.push({ categoryId, count: g.count, totalMinor: g.total, impactMinor: applyPct(g.total, reductionPct) });
  }
  findings.sort((a, b) => b.totalMinor - a.totalMinor);
  return { findings, totalMinor: findings.reduce((a, f) => a + f.totalMinor, 0), count: findings.reduce((a, f) => a + f.count, 0), reductionPct };
}

/* ---------------------------- Redondeo ---------------------------- */

/** Cuánto falta para llegar al múltiplo de `stepMinor` (ej. $1.230 con paso $100 -> $70). */
export function roundUpDiff(amountMinor: number, stepMinor: number): number {
  if (stepMinor <= 0) return 0;
  const rem = amountMinor % stepMinor;
  return rem === 0 ? 0 : stepMinor - rem;
}

/** Alcancía virtual: solo un número dentro de la app. No mueve plata real. */
export function roundUpTotal(txns: Txn[], opts: { from: ISODate; to: ISODate; stepMinor: number; base?: Currency }): { totalMinor: number; count: number } {
  const base = opts.base ?? 'ARS';
  let total = 0;
  let count = 0;
  for (const t of txns) {
    if (t.kind !== 'gasto' || t.occurredOn < opts.from || t.occurredOn > opts.to) continue;
    if (t.currency !== base) continue;
    const d = roundUpDiff(t.amountMinor, opts.stepMinor);
    if (d > 0) {
      total += d;
      count += 1;
    }
  }
  return { totalMinor: total, count };
}

/* -------------------------- Reto semanal -------------------------- */

export const WEEKLY_CHALLENGES = [
  { id: 'sin-delivery', title: 'Semana sin delivery', detail: 'Cocinás en casa toda la semana. Anotá cuánto te ahorraste.' },
  { id: 'mate-casa', title: 'Café y bebidas de casa', detail: 'Llevá termo o botella en vez de comprar afuera.' },
  { id: 'espera-24h', title: 'Regla de las 24 horas', detail: 'Antes de cualquier compra no esencial, esperá un día. Si seguís queriéndola, ahí la hacés.' },
  { id: 'cancelar-una', title: 'Cancelá una suscripción que no uses', detail: 'Revisá tus suscripciones y dá de baja al menos una.' },
  { id: 'comparar-tres', title: 'Compará 3 productos que comprás siempre', detail: 'Mirá el precio en dos lugares distintos antes de comprar.' },
  { id: 'cargar-todo', title: 'Cargá todos tus gastos', detail: 'Ni uno sin anotar durante 7 días. Es la base para ahorrar con datos.' },
  { id: 'cocina-batch', title: 'Cociná una vez, comé varias', detail: 'Preparás porciones el domingo y evitás pedir entre semana.' },
  { id: 'sin-compras-chicas', title: 'Sin compras chiquitas', detail: 'Una semana sin kiosco ni gastos de menos de $5.000: sumalos al final.' },
  { id: 'revisar-servicios', title: 'Revisá tus servicios', detail: 'Mirá las facturas del mes: ¿hay algo que no uses o que pagues de más?' },
  { id: 'caminar', title: 'Transporte alternativo', detail: 'Reemplazá dos viajes cortos en app por caminar o transporte público.' },
] as const;

export function weeklyChallenge(date: ISODate) {
  const week = isoWeekKey(date);
  const n = parseInt(hashString(week).slice(-6), 16);
  return { weekKey: week, challenge: WEEKLY_CHALLENGES[n % WEEKLY_CHALLENGES.length] };
}
