import type { Currency } from './money';
import { mulRate } from './money';
import type { ISODate } from './dates';

export type TxnKind = 'gasto' | 'ingreso' | 'transf_interna';
export type TxnSource = 'manual' | 'csv' | 'pdf';
export type ProfileKind = 'empleado' | 'monotributista' | 'autonomo' | 'jubilado' | 'estudiante';
export type FxKind = 'oficial' | 'mep' | 'blue';

export interface Category {
  id: string;
  key: string;
  name: string;
  icon: string;
  kind: 'gasto' | 'ingreso';
  isFixed: boolean;
  parentId: string | null;
  sort: number;
}

export interface PaymentMethod {
  id: string;
  kind: 'tarjeta' | 'billetera';
  issuer: string;
  brand: string | null;
  tier: string | null;
}

export interface Account {
  id: string;
  name: string;
  type: 'efectivo' | 'banco' | 'billetera' | 'tarjeta_credito' | 'tarjeta_debito';
  issuer: string | null;
  currency: Currency;
  closingDay: number | null;
  dueDay: number | null;
}

export interface Txn {
  id: string;
  accountId: string | null;
  occurredOn: ISODate;
  /** Siempre positivo; el signo lo da `kind`. */
  amountMinor: number;
  currency: Currency;
  /** Cotización (ARS por 1 USD) usada para convertir; texto decimal. */
  fxRate: string | null;
  categoryId: string | null;
  merchant: string;
  note: string;
  kind: TxnKind;
  source: TxnSource;
  importBatchId: string | null;
  paymentMethodId: string | null;
  dedupeHash: string | null;
}

export interface RecurringItem {
  id: string;
  name: string;
  amountMinor: number;
  currency: Currency;
  categoryId: string | null;
  dayOfMonth: number | null;
  active: boolean;
}

export interface Budget {
  categoryId: string;
  limitMinor: number;
  alertPct: number;
}

/**
 * Monto de un movimiento expresado en la moneda base.
 * null = no se puede convertir (USD sin cotización): nunca se inventa una.
 */
export function amountInBase(t: Pick<Txn, 'amountMinor' | 'currency' | 'fxRate'>, base: Currency = 'ARS'): number | null {
  if (t.currency === base) return t.amountMinor;
  if (base === 'ARS' && t.currency === 'USD') return t.fxRate ? mulRate(t.amountMinor, t.fxRate) : null;
  return null;
}
