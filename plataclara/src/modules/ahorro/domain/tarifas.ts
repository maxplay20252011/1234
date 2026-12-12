import type { Tariff } from '@/core/data/catalog';

export interface TariffComparison {
  tariff: Tariff;
  /** Positivo = ahorrás respecto de lo que pagás hoy. Negativo = pagarías más. */
  monthlySavingMinor: number;
  annualSavingMinor: number;
}

/**
 * Compara lo que el usuario paga hoy contra opciones del catálogo.
 * Solo compara PRECIO: no evalúa calidad, cobertura ni condiciones. Informativo.
 */
export function compareTariffs(currentMonthlyMinor: number, options: Tariff[]): TariffComparison[] {
  return options
    .map((t) => ({ tariff: t, monthlySavingMinor: currentMonthlyMinor - t.monthlyMinor, annualSavingMinor: (currentMonthlyMinor - t.monthlyMinor) * 12 }))
    .sort((a, b) => b.monthlySavingMinor - a.monthlySavingMinor);
}
