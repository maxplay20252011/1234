import type { InflationPoint } from './catalog';
import { D } from '../money';

/** Último dato mensual de inflación cargado, o null si el catálogo está vacío. */
export function latestInflation(points: InflationPoint[]): InflationPoint | null {
  if (!points.length) return null;
  return [...points].sort((a, b) => (a.month < b.month ? 1 : -1))[0];
}

/** Inflación acumulada de los últimos `months` meses cargados (en %), o null si faltan datos. */
export function accumulatedInflation(points: InflationPoint[], months: number): number | null {
  const sorted = [...points].sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, months);
  if (sorted.length < months) return null;
  return sorted.reduce((acc, p) => acc.times(D(1).plus(D(p.momPct).div(100))), D(1)).minus(1).times(100).toDecimalPlaces(2).toNumber();
}
