import { addMonthsToKey, monthEnd, monthKey, monthStart, type ISODate, type MonthKey } from '@/core/dates';
import type { Catalogs } from '@/core/data/registry';
import { dismissedActionKeys, getSettings, listCurrentTariffs, listPaymentMethods, listTxns } from '@/core/db/repos';
import type { Db } from '@/core/db/types';
import type { Category } from '@/core/types';
import { buildGuide, type SavingsAction } from './domain/guide';
import { detectHormiga, detectSubscriptionIssues, type HormigaResult, type SubscriptionFinding } from './domain/ideas';
import { estimatePromoSavings, type PromoReport } from './domain/promos';
import { compareTariffs } from './domain/tarifas';

export interface SavingsSnapshot {
  /** Mes de gastos usado como base. */
  refMonth: MonthKey;
  /** true si es el mes en curso (todavía incompleto). */
  partial: boolean;
  promoReport: PromoReport;
  hormiga: HormigaResult;
  subscriptions: SubscriptionFinding[];
  guide: SavingsAction[];
  guideImpactMinor: number;
  hasMethods: boolean;
  hasData: boolean;
}

/**
 * Arma todo el "motor de ahorro" para un día dado.
 * Mes base: el mes en curso si ya pasaron 10 días; si no, el mes anterior completo.
 * Las promos VIGENTES HOY se evalúan contra los gastos de ese mes ("si hubieras usado esta promo").
 */
export async function computeSavings(
  db: Db,
  args: { today: ISODate; catalogs: Catalogs; categories: Category[]; format: (minor: number) => string },
): Promise<SavingsSnapshot> {
  const { today, catalogs, categories, format } = args;
  const current = monthKey(today);
  const dayOfMonth = Number(today.slice(8, 10));
  const refMonth = dayOfMonth >= 10 ? current : addMonthsToKey(current, -1);
  const settings = await getSettings(db);

  const [txns, methods, tariffs, dismissed] = await Promise.all([
    listTxns(db, { from: monthStart(refMonth), to: monthEnd(refMonth) }),
    listPaymentMethods(db),
    listCurrentTariffs(db),
    dismissedActionKeys(db, current),
  ]);

  const catKey = new Map(categories.map((c) => [c.id, c.key]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const categoryKeyOf = (id: string | null) => (id ? catKey.get(id) ?? null : null);

  const rangeStart = monthStart(refMonth);
  const rangeEnd = monthEnd(refMonth);
  const activePromos = catalogs.promos.items
    .filter((p) => p.validFrom <= today && today <= p.validTo)
    .map((p) => ({ ...p, validFrom: rangeStart, validTo: rangeEnd }));

  const promoReport = estimatePromoSavings({ txns, promos: activePromos, methods, month: refMonth, categoryKeyOf });
  const hormiga = detectHormiga(txns, refMonth, Number(settings.hormiga_threshold_minor), { reductionPct: Number(settings.hormiga_reduction_pct) });
  const subscriptions = detectSubscriptionIssues(txns, refMonth);

  const tariffLines = tariffs.map((t) => {
    const options = catalogs.tarifas.items.filter((o) => o.category === t.category);
    return { label: t.category, currentMonthlyMinor: t.monthlyMinor, comparison: compareTariffs(t.monthlyMinor, options)[0] ?? null };
  });

  const guide = buildGuide({
    promoReport,
    hormiga,
    subscriptions,
    tariffs: tariffLines,
    categoryName: (id) => (id ? catName.get(id) ?? 'otros' : 'sin categoría'),
    dismissedKeys: dismissed,
    format,
  });

  return {
    refMonth,
    partial: refMonth === current,
    promoReport,
    hormiga,
    subscriptions,
    guide,
    guideImpactMinor: guide.reduce((a, g) => a + g.monthlyImpactMinor, 0),
    hasMethods: methods.length > 0,
    hasData: txns.some((t) => t.kind === 'gasto'),
  };
}
