/**
 * Registro de catálogos empaquetados con la app.
 * Para actualizar un catálogo: reemplazá el JSON de /data (o agregá uno nuevo del mes)
 * y cambiá el import de abajo. Ver README, sección "Actualizar datos".
 */
import promosRaw from '../../../data/promos/2026-12.json';
import ratesRaw from '../../../data/rates/2026-12.json';
import tarifasRaw from '../../../data/tarifas/2026-12.json';
import vencimientosRaw from '../../../data/vencimientos/2026.json';
import ipcRaw from '../../../data/inflation/ipc.json';
import feriadosRaw from '../../../data/feriados/2026-2027.json';

import {
  DeadlinesFile,
  HolidaysFile,
  InflationFile,
  PromosFile,
  RatesFile,
  TariffsFile,
  parseCatalog,
  type Catalog,
  type DeadlineDef,
  type Holiday,
  type InflationPoint,
  type Promo,
  type Rate,
  type Tariff,
} from './catalog';

export interface Catalogs {
  promos: Catalog<Promo>;
  rates: Catalog<Rate>;
  tarifas: Catalog<Tariff>;
  vencimientos: Catalog<DeadlineDef>;
  inflation: Catalog<InflationPoint>;
  feriados: Catalog<Holiday>;
}

let cached: Catalogs | null = null;

export function loadCatalogs(): Catalogs {
  if (cached) return cached;
  cached = {
    promos: parseCatalog('promos', PromosFile, promosRaw),
    rates: parseCatalog('rates', RatesFile, ratesRaw),
    tarifas: parseCatalog('tarifas', TariffsFile, tarifasRaw),
    vencimientos: parseCatalog('vencimientos', DeadlinesFile, vencimientosRaw),
    inflation: parseCatalog('inflation', InflationFile, ipcRaw),
    feriados: parseCatalog('feriados', HolidaysFile, feriadosRaw),
  };
  return cached;
}

export const CATALOG_LABELS: Record<keyof Catalogs, string> = {
  promos: 'Promos y descuentos',
  rates: 'Tasas (plazo fijo, FCI, cuentas)',
  tarifas: 'Tarifas de servicios',
  vencimientos: 'Calendario de vencimientos',
  inflation: 'Inflación (IPC)',
  feriados: 'Feriados',
};
