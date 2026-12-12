import { describe, expect, it } from 'vitest';
import type { Promo } from '@/core/data/catalog';
import type { PaymentMethod, Txn } from '@/core/types';
import { catId } from '@/modules/gastos/domain/defaultCategories';
import { estimatePromoSavings } from '@/modules/ahorro/domain/promos';
import { detectHormiga, detectSubscriptionIssues, roundUpDiff, roundUpTotal, weeklyChallenge } from '@/modules/ahorro/domain/ideas';
import { deflate, projectRate, simulate, teaFromSimple } from '@/modules/ahorro/domain/simulator';
import { compareTariffs } from '@/modules/ahorro/domain/tarifas';
import { buildGuide } from '@/modules/ahorro/domain/guide';

const src = { name: 't', url: null, retrievedAt: null };
const categoryKeyOf = (id: string | null) => (id ? id.replace(/^cat_/, '') : null);

function tx(p: Partial<Txn> & { id: string; occurredOn: string; amountMinor: number }): Txn {
  return { accountId: 'a', currency: 'ARS', fxRate: null, categoryId: null, merchant: '', note: '', kind: 'gasto', source: 'manual', importBatchId: null, paymentMethodId: null, dedupeHash: null, ...p };
}

const superPromo: Promo = {
  id: 'super', title: 'Super 20%', issuer: 'Banco X', kind: 'descuento',
  method: { kind: 'tarjeta', issuer: 'Banco X', brand: null },
  categoryKeys: ['supermercado'], merchants: [], percent: 20, capMinor: 1_000_000, capPeriod: 'mes',
  minSpendMinor: null, daysOfWeek: [3], validFrom: '2026-12-01', validTo: '2026-12-31', conditions: '', source: src,
};
const comidaPromo: Promo = {
  id: 'comida', title: 'Comida 10%', issuer: 'Billetera Y', kind: 'reintegro',
  method: { kind: 'billetera', issuer: 'Billetera Y', brand: null },
  categoryKeys: ['comida_afuera'], merchants: [], percent: 10, capMinor: 500_000, capPeriod: 'mes',
  minSpendMinor: 200_000, daysOfWeek: null, validFrom: '2026-12-01', validTo: '2026-12-31', conditions: '', source: src,
};
const nafta: Promo = {
  id: 'nafta', title: 'Nafta 15% semanal', issuer: 'Banco X', kind: 'reintegro',
  method: { kind: 'tarjeta', issuer: 'Banco X', brand: null },
  categoryKeys: [], merchants: ['ypf'], percent: 15, capMinor: 300_000, capPeriod: 'semana',
  minSpendMinor: null, daysOfWeek: null, validFrom: '2026-12-01', validTo: '2026-12-31', conditions: '', source: src,
};

const pmCard: PaymentMethod = { id: 'pm1', kind: 'tarjeta', issuer: 'Banco X', brand: null, tier: null };
const pmWallet: PaymentMethod = { id: 'pm2', kind: 'billetera', issuer: 'Billetera Y', brand: null, tier: null };

describe('motor de promos', () => {
  it('respeta día de la semana, tope mensual compartido y orden cronológico', () => {
    const txns = [
      tx({ id: 's1', occurredOn: '2026-12-02', amountMinor: 3_000_000, categoryId: catId('supermercado'), paymentMethodId: 'pm1' }), // miércoles: 20% = 6.000
      tx({ id: 's2', occurredOn: '2026-12-09', amountMinor: 4_000_000, categoryId: catId('supermercado'), paymentMethodId: 'pm1' }), // 8.000 pero quedan 4.000 de tope
      tx({ id: 's3', occurredOn: '2026-12-16', amountMinor: 5_000_000, categoryId: catId('supermercado'), paymentMethodId: 'pm1' }), // tope agotado
      tx({ id: 's4', occurredOn: '2026-12-03', amountMinor: 2_000_000, categoryId: catId('supermercado'), paymentMethodId: 'pm1' }), // jueves: no aplica
    ];
    const r = estimatePromoSavings({ txns, promos: [superPromo], methods: [pmCard], month: '2026-12', categoryKeyOf });
    expect(r.potentialMinor).toBe(1_000_000);
    expect(r.alreadyMinor).toBe(1_000_000);
    expect(r.extraMinor).toBe(0);
    expect(r.applications.map((a) => [a.txnId, a.savingMinor])).toEqual([['s1', 600_000], ['s2', 400_000]]);
    expect(r.lines[0].capReached).toBe(true);
  });

  it('calcula el ahorro EXTRA si pagaras con otro medio que declaraste', () => {
    const txns = [
      tx({ id: 'c1', occurredOn: '2026-12-04', amountMinor: 800_000, categoryId: catId('comida_afuera'), paymentMethodId: null }), // efectivo
      tx({ id: 'c2', occurredOn: '2026-12-05', amountMinor: 150_000, categoryId: catId('comida_afuera'), paymentMethodId: 'pm1' }), // debajo del mínimo
    ];
    const r = estimatePromoSavings({ txns, promos: [comidaPromo], methods: [pmCard, pmWallet], month: '2026-12', categoryKeyOf });
    expect(r.potentialMinor).toBe(80_000);
    expect(r.alreadyMinor).toBe(0);
    expect(r.extraMinor).toBe(80_000);
    expect(r.lines[0]).toMatchObject({ promoId: 'comida', extraMinor: 80_000, txnCount: 1 });
  });

  it('ignora promos de medios que el usuario no tiene', () => {
    const txns = [tx({ id: 'c1', occurredOn: '2026-12-04', amountMinor: 800_000, categoryId: catId('comida_afuera') })];
    const r = estimatePromoSavings({ txns, promos: [comidaPromo], methods: [pmCard], month: '2026-12', categoryKeyOf });
    expect(r.potentialMinor).toBe(0);
  });

  it('tope semanal: se reinicia con la semana ISO y matchea por comercio', () => {
    const txns = [
      tx({ id: 'n1', occurredOn: '2026-12-14', amountMinor: 2_000_000, merchant: 'YPF Ruta 9', paymentMethodId: 'pm1' }), // lunes W51: 3.000 (tope)
      tx({ id: 'n2', occurredOn: '2026-12-15', amountMinor: 2_000_000, merchant: 'YPF Ruta 9', paymentMethodId: 'pm1' }), // misma semana: 0
      tx({ id: 'n3', occurredOn: '2026-12-21', amountMinor: 1_000_000, merchant: 'ypf', paymentMethodId: 'pm1' }), // W52: 1.500
    ];
    const r = estimatePromoSavings({ txns, promos: [nafta], methods: [pmCard], month: '2026-12', categoryKeyOf });
    expect(r.applications.map((a) => [a.txnId, a.savingMinor])).toEqual([['n1', 300_000], ['n3', 150_000]]);
  });

  it('elige UNA promo por gasto (la que más ahorra) y no las suma', () => {
    const comidaBanco: Promo = { ...comidaPromo, id: 'comida-banco', percent: 5, capMinor: null, method: { kind: 'tarjeta', issuer: 'Banco X', brand: null }, minSpendMinor: null };
    const txns = [tx({ id: 'c1', occurredOn: '2026-12-04', amountMinor: 1_000_000, categoryId: catId('comida_afuera'), paymentMethodId: 'pm1' })];
    const r = estimatePromoSavings({ txns, promos: [comidaPromo, comidaBanco], methods: [pmCard, pmWallet], month: '2026-12', categoryKeyOf });
    expect(r.potentialMinor).toBe(100_000); // 10% de la billetera, no 10% + 5%
    expect(r.alreadyMinor).toBe(50_000); // lo que ya captura con la tarjeta
    expect(r.extraMinor).toBe(50_000);
  });

  it('promos fuera de vigencia no cuentan; gastos en USD sin cotización se reportan', () => {
    const expired: Promo = { ...superPromo, validTo: '2026-12-01' };
    const txns = [
      tx({ id: 's1', occurredOn: '2026-12-02', amountMinor: 3_000_000, categoryId: catId('supermercado'), paymentMethodId: 'pm1' }),
      tx({ id: 'u1', occurredOn: '2026-12-02', amountMinor: 1000, currency: 'USD', categoryId: catId('supermercado') }),
    ];
    const r = estimatePromoSavings({ txns, promos: [expired], methods: [pmCard], month: '2026-12', categoryKeyOf });
    expect(r.potentialMinor).toBe(0);
    expect(r.skippedNoFx).toBe(1);
  });
});

describe('ideas de ahorro', () => {
  it('detecta varios servicios de streaming y cobros dobles', () => {
    const txns = [
      tx({ id: '1', occurredOn: '2026-12-03', amountMinor: 900_000, merchant: 'NETFLIX.COM', categoryId: catId('suscripciones') }),
      tx({ id: '2', occurredOn: '2026-12-04', amountMinor: 700_000, merchant: 'Disney Plus', categoryId: catId('suscripciones') }),
      tx({ id: '3', occurredOn: '2026-12-05', amountMinor: 500_000, merchant: 'Spotify', categoryId: catId('suscripciones') }),
      tx({ id: '4', occurredOn: '2026-12-06', amountMinor: 500_000, merchant: 'Spotify', categoryId: catId('suscripciones') }),
    ];
    const f = detectSubscriptionIssues(txns, '2026-12');
    const familia = f.find((x) => x.type === 'familia')!;
    expect(familia.impactMinor).toBe(700_000); // dejar la más barata de las dos
    expect(familia.monthlyMinor).toBe(1_600_000);
    const doble = f.find((x) => x.type === 'doble_cobro')!;
    expect(doble.impactMinor).toBe(500_000);
  });

  it('gastos hormiga: agrupa por categoría, mínimo de repeticiones y escenario de recorte', () => {
    const small = Array.from({ length: 6 }, (_, i) => tx({ id: `k${i}`, occurredOn: `2026-12-0${i + 1}`, amountMinor: 200_000, categoryId: catId('comida_afuera') }));
    const few = [tx({ id: 'x1', occurredOn: '2026-12-02', amountMinor: 100_000, categoryId: catId('transporte') })];
    const big = [tx({ id: 'b1', occurredOn: '2026-12-02', amountMinor: 9_000_000, categoryId: catId('comida_afuera') })];
    const r = detectHormiga([...small, ...few, ...big], '2026-12', 500_000);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ categoryId: catId('comida_afuera'), count: 6, totalMinor: 1_200_000, impactMinor: 300_000 });
  });

  it('redondeo a la alcancía virtual', () => {
    expect(roundUpDiff(123_000, 10_000)).toBe(7_000);
    expect(roundUpDiff(120_000, 10_000)).toBe(0);
    const txns = [
      tx({ id: '1', occurredOn: '2026-12-01', amountMinor: 123_000 }),
      tx({ id: '2', occurredOn: '2026-12-02', amountMinor: 55_500 }),
      tx({ id: '3', occurredOn: '2026-12-03', amountMinor: 100_000 }),
      tx({ id: '4', occurredOn: '2026-12-03', amountMinor: 55_500, kind: 'ingreso' }),
    ];
    expect(roundUpTotal(txns, { from: '2026-12-01', to: '2026-12-31', stepMinor: 10_000 })).toEqual({ totalMinor: 7_000 + 4_500, count: 2 });
  });

  it('reto semanal determinístico por semana', () => {
    expect(weeklyChallenge('2026-12-14').challenge.id).toBe(weeklyChallenge('2026-12-18').challenge.id);
    expect(weeklyChallenge('2026-12-14').weekKey).toBe('2026-W51');
  });
});

describe('simulador (siempre contra la inflación)', () => {
  const capital = 100_000_000; // $1.000.000

  it('plazo fijo: interés simple TNA × días / 365', () => {
    expect(projectRate(capital, 30, 30, 'simple')).toBe(102_465_753);
    expect(teaFromSimple(30, 30)).toBeCloseTo(34.48, 1);
  });
  it('capitalización diaria', () => {
    const expected = Math.round(capital * Math.pow(1 + 0.28 / 365, 30));
    expect(Math.abs(projectRate(capital, 28, 30, 'diaria') - expected)).toBeLessThanOrEqual(1);
  });
  it('dólar: se compra a la venta y se vende a la compra (el spread cuenta)', () => {
    const base = { id: 'usd', label: 'Dólar', kind: 'dolar' as const };
    const flat = simulate({ capitalMinor: capital, days: 30, inflationMonthlyPct: 2, options: [{ ...base, dollar: { buyRate: '980', sellRate: '1000', changePct: 0 } }] });
    expect(flat.results[0].finalMinor).toBe(98_000_000);
    expect(flat.results[0].finalUsdMinor).toBe(100_000);
    const up = simulate({ capitalMinor: capital, days: 30, inflationMonthlyPct: 2, options: [{ ...base, dollar: { buyRate: '980', sellRate: '1000', changePct: 10 } }] });
    expect(up.results[0].finalMinor).toBe(107_800_000);
  });
  it('compara contra la inflación: gana en términos reales solo si supera la inflación', () => {
    const opts = [{ id: 'pf', label: 'PF', kind: 'tasa' as const, tnaPct: 30, compounding: 'simple' as const }];
    const alta = simulate({ capitalMinor: capital, days: 30, inflationMonthlyPct: 3, options: opts });
    expect(alta.results[0].beatsInflation).toBe(false);
    expect(alta.results[0].realGainMinor).toBeLessThan(0);
    const baja = simulate({ capitalMinor: capital, days: 30, inflationMonthlyPct: 1, options: opts });
    expect(baja.results[0].beatsInflation).toBe(true);
    expect(baja.inflationPeriodPct).toBeCloseTo(0.99, 1);
  });
  it('valida entradas', () => {
    expect(() => simulate({ capitalMinor: 0, days: 30, inflationMonthlyPct: 1, options: [] })).toThrow();
    expect(() => simulate({ capitalMinor: 1, days: 0, inflationMonthlyPct: 1, options: [] })).toThrow();
  });
  it('deflate lleva un monto futuro a pesos de hoy', () => {
    expect(deflate(10_300, 3, 365 / 12)).toBeCloseTo(10_000, -1);
  });
});

describe('tarifas y guía mensual', () => {
  const t = (id: string, m: number) => ({ id, category: 'celular' as const, provider: id, plan: 'p', monthlyMinor: m, conditions: '', asOf: '2026-12-01', sourceUrl: null });
  it('compara solo precio y ordena por ahorro', () => {
    const r = compareTariffs(1_500_000, [t('a', 1_200_000), t('b', 1_800_000), t('c', 1_000_000)]);
    expect(r.map((x) => x.tariff.id)).toEqual(['c', 'a', 'b']);
    expect(r[0].annualSavingMinor).toBe(6_000_000);
    expect(r[2].monthlySavingMinor).toBe(-300_000);
  });

  it('la guía devuelve hasta 3 acciones ordenadas por impacto y excluye las descartadas', () => {
    const txns = [tx({ id: 'c1', occurredOn: '2026-12-04', amountMinor: 8_000_000, categoryId: catId('comida_afuera') })];
    const promoReport = estimatePromoSavings({ txns, promos: [comidaPromo], methods: [pmWallet], month: '2026-12', categoryKeyOf });
    const hormiga = { findings: [{ categoryId: catId('transporte'), count: 8, totalMinor: 2_000_000, impactMinor: 500_000 }, { categoryId: catId('compras'), count: 5, totalMinor: 400_000, impactMinor: 100_000 }], totalMinor: 2_400_000, count: 13, reductionPct: 25 };
    const subs = [{ type: 'familia' as const, key: 'familia:video', label: 'Pagás 2 servicios', merchants: ['a', 'b'], monthlyMinor: 1_600_000, impactMinor: 700_000 }];
    const tariffs = [{ label: 'celular', currentMonthlyMinor: 1_500_000, comparison: compareTariffs(1_500_000, [t('a', 1_000_000)])[0] }];
    const common = { promoReport, hormiga, subscriptions: subs, tariffs, categoryName: (id: string | null) => id ?? 'sin categoría', format: (m: number) => `$${m / 100}` };
    const guide = buildGuide(common);
    expect(guide).toHaveLength(3);
    expect(guide.map((a) => a.monthlyImpactMinor)).toEqual([700_000, 500_000, 500_000]);
    expect(guide[0].key).toBe('suscripcion:familia:video');

    const without = buildGuide({ ...common, dismissedKeys: new Set(['suscripcion:familia:video']) });
    expect(without.some((a) => a.key === 'suscripcion:familia:video')).toBe(false);
    expect(without).toHaveLength(3);
  });

  it('sin datos no inventa acciones', () => {
    const g = buildGuide({ promoReport: null, hormiga: null, subscriptions: [], tariffs: [], categoryName: () => '', format: String });
    expect(g).toEqual([]);
  });
});
