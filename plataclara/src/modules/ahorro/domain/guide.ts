import type { PromoReport } from './promos';
import type { HormigaResult, SubscriptionFinding } from './ideas';
import type { TariffComparison } from './tarifas';

export type ActionSource = 'promo' | 'hormiga' | 'suscripcion' | 'tarifa';
export type Confidence = 'alta' | 'media' | 'baja';

export interface SavingsAction {
  /** Estable entre meses: sirve para marcarla como hecha/descartada. */
  key: string;
  source: ActionSource;
  title: string;
  detail: string;
  monthlyImpactMinor: number;
  confidence: Confidence;
}

export interface GuideInput {
  promoReport: PromoReport | null;
  hormiga: HormigaResult | null;
  subscriptions: SubscriptionFinding[];
  tariffs: Array<{ label: string; comparison: TariffComparison | null; currentMonthlyMinor: number }>;
  categoryName: (id: string | null) => string;
  /** Acciones que el usuario ya marcó como hechas o descartadas este mes. */
  dismissedKeys?: ReadonlySet<string>;
  limit?: number;
  format: (minor: number) => string;
}

/**
 * Guía mensual: hasta 3 acciones concretas ordenadas por impacto en $ por mes.
 * Nunca se rellena con acciones inventadas: si no hay datos, devuelve menos de 3.
 */
export function buildGuide(input: GuideInput): SavingsAction[] {
  const actions: SavingsAction[] = [];
  const fmt = input.format;

  if (input.promoReport) {
    for (const line of input.promoReport.lines) {
      if (line.extraMinor <= 0) continue;
      actions.push({
        key: `promo:${line.promoId}`,
        source: 'promo',
        title: line.title,
        detail: `Con tus gastos del mes pasado, usando esta promo ahorrarías unos ${fmt(line.extraMinor)} por mes${line.capMinor ? ` (tope ${fmt(line.capMinor)})` : ''}. Revisá las condiciones antes de contar con esto.`,
        monthlyImpactMinor: line.extraMinor,
        confidence: 'media',
      });
    }
  }

  if (input.hormiga) {
    for (const f of input.hormiga.findings.slice(0, 2)) {
      actions.push({
        key: `hormiga:${f.categoryId ?? 'sin-categoria'}`,
        source: 'hormiga',
        title: `Gastos chicos en ${input.categoryName(f.categoryId)}`,
        detail: `${f.count} compras chicas sumaron ${fmt(f.totalMinor)}. Si recortás un ${input.hormiga.reductionPct}%, ahorrás unos ${fmt(f.impactMinor)}.`,
        monthlyImpactMinor: f.impactMinor,
        confidence: 'baja',
      });
    }
  }

  for (const s of input.subscriptions) {
    actions.push({
      key: `suscripcion:${s.key}`,
      source: 'suscripcion',
      title: s.type === 'doble_cobro' ? 'Posible cobro doble' : 'Revisá tus suscripciones',
      detail: `${s.label}. Si dejás una, ahorrás unos ${fmt(s.impactMinor)} por mes.`,
      monthlyImpactMinor: s.impactMinor,
      confidence: s.type === 'doble_cobro' ? 'media' : 'baja',
    });
  }

  for (const t of input.tariffs) {
    if (!t.comparison || t.comparison.monthlySavingMinor <= 0) continue;
    actions.push({
      key: `tarifa:${t.label}:${t.comparison.tariff.id}`,
      source: 'tarifa',
      title: `Comparar ${t.label}`,
      detail: `Hoy pagás ${fmt(t.currentMonthlyMinor)} y hay un plan de ${fmt(t.comparison.tariff.monthlyMinor)} (${t.comparison.tariff.provider}). Compará condiciones, no solo precio.`,
      monthlyImpactMinor: t.comparison.monthlySavingMinor,
      confidence: 'media',
    });
  }

  return actions
    .filter((a) => !input.dismissedKeys?.has(a.key))
    .sort((a, b) => b.monthlyImpactMinor - a.monthlyImpactMinor || a.key.localeCompare(b.key))
    .slice(0, input.limit ?? 3);
}
