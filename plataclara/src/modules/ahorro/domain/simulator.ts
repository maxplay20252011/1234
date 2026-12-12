import Decimal from 'decimal.js';
import { D, mulRate } from '@/core/money';

/**
 * Simulador "plazo fijo vs dólar vs FCI/cuenta", SIEMPRE contra la inflación.
 * Es una proyección con supuestos del usuario, no una predicción ni una recomendación.
 *
 * Convenciones:
 *  - Plazo fijo tradicional: interés simple = capital × TNA × días / 365, se cobra al vencimiento.
 *  - FCI money market / cuenta remunerada: TNA capitalizada diariamente = capital × (1 + TNA/365)^días.
 *  - Inflación: se aplica una tasa mensual supuesta de forma compuesta: (1 + m)^(días × 12 / 365).
 *  - Dólar: se compra a la punta VENDEDORA y se vende a la punta COMPRADORA (el "spread" cuenta).
 */

export type Compounding = 'simple' | 'diaria';

export function projectRate(capitalMinor: number, tnaPct: number, days: number, compounding: Compounding): number {
  const tna = D(tnaPct).div(100);
  const growth =
    compounding === 'simple'
      ? D(1).plus(tna.times(days).div(365))
      : D(1).plus(tna.div(365)).pow(days);
  return D(capitalMinor).times(growth).round().toNumber();
}

/** TEA equivalente a rendir `tnaPct` simple durante `days` días. */
export function teaFromSimple(tnaPct: number, days: number): number {
  const g = D(1).plus(D(tnaPct).div(100).times(days).div(365));
  return g.pow(D(365).div(days)).minus(1).times(100).toDecimalPlaces(4).toNumber();
}

export function inflationFactor(monthlyPct: number, days: number): Decimal {
  return D(1).plus(D(monthlyPct).div(100)).pow(D(days).times(12).div(365));
}

export interface SimOption {
  id: string;
  label: string;
  kind: 'tasa' | 'dolar';
  tnaPct?: number;
  compounding?: Compounding;
  /** Solo para dólar. Cotizaciones en pesos por dólar (texto decimal). */
  dollar?: { buyRate: string; sellRate: string; changePct: number };
}

export interface SimInput {
  capitalMinor: number;
  days: number;
  /** Inflación mensual supuesta (%). Si el usuario no la define, la simulación no corre. */
  inflationMonthlyPct: number;
  options: SimOption[];
}

export interface SimResult {
  id: string;
  label: string;
  finalMinor: number;
  gainMinor: number;
  gainPct: number;
  /** Resultado final en pesos de HOY (descontada la inflación). */
  realFinalMinor: number;
  realGainMinor: number;
  realGainPct: number;
  beatsInflation: boolean;
  finalUsdMinor?: number;
  tea?: number;
}

export interface SimOutput {
  inflationPeriodPct: number;
  results: SimResult[];
}

export function simulate(input: SimInput): SimOutput {
  if (input.capitalMinor <= 0) throw new Error('El capital tiene que ser mayor a cero');
  if (!Number.isInteger(input.days) || input.days <= 0) throw new Error('Los días tienen que ser un entero mayor a cero');

  const factor = inflationFactor(input.inflationMonthlyPct, input.days);
  const results: SimResult[] = [];

  for (const o of input.options) {
    let finalMinor: number;
    let finalUsdMinor: number | undefined;
    let tea: number | undefined;

    if (o.kind === 'dolar') {
      if (!o.dollar) throw new Error(`Falta la cotización para ${o.label}`);
      const usd = D(input.capitalMinor).div(o.dollar.sellRate); // en centavos de dólar
      finalUsdMinor = usd.round().toNumber();
      const exitRate = D(o.dollar.buyRate).times(D(1).plus(D(o.dollar.changePct).div(100)));
      finalMinor = usd.times(exitRate).round().toNumber();
    } else {
      if (o.tnaPct === undefined) throw new Error(`Falta la tasa para ${o.label}`);
      finalMinor = projectRate(input.capitalMinor, o.tnaPct, input.days, o.compounding ?? 'simple');
      if ((o.compounding ?? 'simple') === 'simple') tea = teaFromSimple(o.tnaPct, input.days);
    }

    const realFinal = D(finalMinor).div(factor).round().toNumber();
    const gain = finalMinor - input.capitalMinor;
    const realGain = realFinal - input.capitalMinor;
    results.push({
      id: o.id,
      label: o.label,
      finalMinor,
      gainMinor: gain,
      gainPct: D(gain).div(input.capitalMinor).times(100).toDecimalPlaces(2).toNumber(),
      realFinalMinor: realFinal,
      realGainMinor: realGain,
      realGainPct: D(realGain).div(input.capitalMinor).times(100).toDecimalPlaces(2).toNumber(),
      beatsInflation: realGain > 0,
      finalUsdMinor,
      tea,
    });
  }

  return { inflationPeriodPct: factor.minus(1).times(100).toDecimalPlaces(2).toNumber(), results };
}

/** Cuánto de una cifra futura equivale en pesos de hoy. */
export function deflate(minor: number, monthlyPct: number, days: number): number {
  return mulRate(minor, D(1).div(inflationFactor(monthlyPct, days)));
}
