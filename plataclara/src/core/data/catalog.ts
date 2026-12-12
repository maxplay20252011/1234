import { z } from 'zod';
import { diffDays, type ISODate } from '../dates';

/**
 * Todos los datos que cambian en el tiempo (promos, tasas, tarifas, vencimientos, IPC, feriados)
 * viven en /data como JSON versionado, FUERA del código, con un sobre común que dice
 * de dónde salen, cuándo vencen y si fueron verificados.
 */

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const SourceSchema = z.object({
  name: z.string(),
  url: z.string().nullable(),
  retrievedAt: z.string().nullable(),
});
export type Source = z.infer<typeof SourceSchema>;

export function envelope<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    schemaVersion: z.literal(1),
    dataVersion: z.string(),
    publishedAt: iso,
    validFrom: iso,
    validTo: iso,
    source: SourceSchema,
    status: z.enum(['to_verify', 'verified']),
    verifiedBy: z.string().nullable(),
    note: z.string().optional(),
    items: z.array(item),
  });
}

/* ---------------------------- Items ---------------------------- */

export const PromoSchema = z.object({
  id: z.string(),
  title: z.string(),
  issuer: z.string(),
  kind: z.enum(['descuento', 'reintegro']),
  method: z.object({ kind: z.enum(['tarjeta', 'billetera']), issuer: z.string(), brand: z.string().nullable() }),
  categoryKeys: z.array(z.string()).default([]),
  merchants: z.array(z.string()).default([]),
  percent: z.number().min(0).max(100),
  capMinor: z.number().int().nullable(),
  capPeriod: z.enum(['mes', 'semana', 'dia', 'operacion']),
  minSpendMinor: z.number().int().nullable(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).nullable(),
  validFrom: iso,
  validTo: iso,
  conditions: z.string(),
  source: SourceSchema,
});
export type Promo = z.infer<typeof PromoSchema>;

export const RateSchema = z.object({
  id: z.string(),
  kind: z.enum(['plazo_fijo', 'fci_money_market', 'cuenta_remunerada']),
  issuer: z.string(),
  name: z.string(),
  tnaPct: z.number().min(0),
  compounding: z.enum(['simple', 'diaria']),
  minDays: z.number().int().nullable(),
  asOf: iso,
});
export type Rate = z.infer<typeof RateSchema>;

export const TariffSchema = z.object({
  id: z.string(),
  category: z.enum(['celular', 'internet', 'luz_gas', 'seguro_auto', 'streaming', 'otro']),
  provider: z.string(),
  plan: z.string(),
  monthlyMinor: z.number().int().min(0),
  conditions: z.string(),
  asOf: iso,
  sourceUrl: z.string().nullable(),
});
export type Tariff = z.infer<typeof TariffSchema>;

const cuitDays = z.record(z.string().regex(/^[0-9]$/), z.number().int().min(1).max(31));
export const DeadlineRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('monthly_day'), day: z.number().int().min(1).max(31) }),
  z.object({ type: z.literal('monthly_by_cuit'), days: cuitDays }),
  z.object({ type: z.literal('annual_by_cuit'), month: z.number().int().min(1).max(12), days: cuitDays }),
  z.object({ type: z.literal('fixed_dates'), dates: z.array(z.string().regex(/^\d{2}-\d{2}$/)) }),
]);
export type DeadlineRule = z.infer<typeof DeadlineRuleSchema>;

export const DeadlineDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  profiles: z.array(z.enum(['empleado', 'monotributista', 'autonomo', 'jubilado', 'estudiante', 'todos'])),
  link: z.string().nullable(),
  rule: DeadlineRuleSchema,
});
export type DeadlineDef = z.infer<typeof DeadlineDefSchema>;

export const InflationSchema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), momPct: z.number() });
export type InflationPoint = z.infer<typeof InflationSchema>;

export const HolidaySchema = z.object({ date: iso, name: z.string() });
export type Holiday = z.infer<typeof HolidaySchema>;

export const PromosFile = envelope(PromoSchema);
export const RatesFile = envelope(RateSchema);
export const TariffsFile = envelope(TariffSchema);
export const DeadlinesFile = envelope(DeadlineDefSchema);
export const InflationFile = envelope(InflationSchema);
export const HolidaysFile = envelope(HolidaySchema);

/* ---------------------------- Catálogo cargado ---------------------------- */

export interface CatalogMeta {
  dataVersion: string;
  publishedAt: ISODate;
  validFrom: ISODate;
  validTo: ISODate;
  source: Source;
  status: 'to_verify' | 'verified';
  verifiedBy: string | null;
  note?: string;
}

export interface Catalog<T> {
  name: string;
  meta: CatalogMeta;
  items: T[];
}

export function parseCatalog<T>(
  name: string,
  schema: z.ZodType<CatalogMeta & { schemaVersion: 1; items: T[] }>,
  raw: unknown,
): Catalog<T> {
  const { items, schemaVersion: _schemaVersion, ...meta } = schema.parse(raw);
  return { name, meta, items };
}

export type CatalogHealth = 'verificado' | 'sin_verificar' | 'vencido' | 'ejemplo';

/**
 * Estado que se muestra al usuario:
 *  - ejemplo: el catálogo declara que son datos de ejemplo
 *  - vencido: pasó validTo
 *  - sin_verificar: nadie confirmó los datos contra la fuente oficial
 *  - verificado: confirmado por alguien (verifiedBy) y vigente
 */
export function catalogHealth(meta: CatalogMeta, today: ISODate): CatalogHealth {
  if (/ejemplo/i.test(meta.source.name)) return 'ejemplo';
  if (diffDays(today, meta.validTo) < 0) return 'vencido';
  if (meta.status !== 'verified' || !meta.verifiedBy) return 'sin_verificar';
  return 'verificado';
}

export const HEALTH_LABEL: Record<CatalogHealth, string> = {
  verificado: 'Verificado',
  sin_verificar: 'Sin verificar',
  vencido: 'Vencido',
  ejemplo: 'Datos de ejemplo',
};
