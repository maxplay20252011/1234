import type { Db } from '../db/types';
import { latestFx } from '../db/repos';
import type { FxKind } from '../types';

export interface FxQuote {
  kind: FxKind;
  buy: string | null;
  sell: string | null;
  source: string;
  /** Cuándo se tomó el dato (ISO). Siempre se muestra junto al valor. */
  asOf: string;
  manual: boolean;
}

/**
 * Interfaz intercambiable para cotizaciones del dólar.
 * Hoy: carga manual guardada en la base. Mañana: un proveedor HTTP, sin tocar las pantallas.
 * Si no hay dato devuelve null: nunca se inventa una cotización.
 */
export interface FxRateProvider {
  getQuote(kind: FxKind): Promise<FxQuote | null>;
}

export class DbFxProvider implements FxRateProvider {
  constructor(private readonly db: Db) {}
  async getQuote(kind: FxKind): Promise<FxQuote | null> {
    const s = await latestFx(this.db, kind);
    if (!s) return null;
    return { kind, buy: s.buy, sell: s.sell, source: s.source, asOf: s.fetchedAt, manual: s.isManual };
  }
}
