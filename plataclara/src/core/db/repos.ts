import { uid } from '../ids';
import type { Currency } from '../money';
import type { Account, Budget, Category, FxKind, PaymentMethod, ProfileKind, RecurringItem, Txn, TxnKind, TxnSource } from '../types';
import { defaultCategories } from '@/modules/gastos/domain/defaultCategories';
import type { UserRule } from '@/modules/gastos/domain/categorizer';
import type { Db, Param } from './types';

const nowISO = () => new Date().toISOString();

/* ------------------------------ Ajustes ------------------------------ */

export const SETTING_DEFAULTS = {
  theme: 'system', // system | light | dark
  onboarded: '0',
  reminder_hour: '9',
  reminder_offsets: '7,1,0',
  reminders_enabled: '1',
  roundup_enabled: '0',
  roundup_step_minor: '10000',
  roundup_since: '',
  hormiga_threshold_minor: '500000',
  hormiga_reduction_pct: '25',
  hide_amounts: '0',
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSettings(db: Db): Promise<Record<SettingKey, string>> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM setting');
  const out: Record<string, string> = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out as Record<SettingKey, string>;
}

export async function setSetting(db: Db, key: SettingKey, value: string): Promise<void> {
  await db.run('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

/* ------------------------------ Perfil ------------------------------ */

export interface Profile {
  kind: ProfileKind;
  cuitLastDigit: number | null;
  baseCurrency: Currency;
  fxReference: FxKind;
  monthlyIncomeMinor: number | null;
}

interface ProfileRow {
  kind: ProfileKind;
  cuit_last_digit: number | null;
  base_currency: Currency;
  fx_reference: FxKind;
  monthly_income_minor: number | null;
}

export async function getProfile(db: Db): Promise<Profile | null> {
  const r = await db.get<ProfileRow>('SELECT * FROM profile WHERE id = 1');
  return r ? { kind: r.kind, cuitLastDigit: r.cuit_last_digit, baseCurrency: r.base_currency, fxReference: r.fx_reference, monthlyIncomeMinor: r.monthly_income_minor } : null;
}

export async function saveProfile(db: Db, p: Profile): Promise<void> {
  await db.run(
    `INSERT INTO profile (id, kind, cuit_last_digit, base_currency, fx_reference, monthly_income_minor, created_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, cuit_last_digit = excluded.cuit_last_digit,
       base_currency = excluded.base_currency, fx_reference = excluded.fx_reference, monthly_income_minor = excluded.monthly_income_minor`,
    [p.kind, p.cuitLastDigit, p.baseCurrency, p.fxReference, p.monthlyIncomeMinor, nowISO()],
  );
}

/* ----------------------------- Consentimientos ----------------------------- */

export async function setConsent(db: Db, kind: string, granted: boolean): Promise<void> {
  await db.run('INSERT INTO consent (kind, granted, at) VALUES (?, ?, ?) ON CONFLICT(kind) DO UPDATE SET granted = excluded.granted, at = excluded.at', [kind, granted ? 1 : 0, nowISO()]);
}

export async function getConsent(db: Db, kind: string): Promise<boolean> {
  const r = await db.get<{ granted: number }>('SELECT granted FROM consent WHERE kind = ?', [kind]);
  return r?.granted === 1;
}

/* ------------------------------ Categorías ------------------------------ */

interface CategoryRow {
  id: string;
  key: string | null;
  name: string;
  icon: string;
  kind: 'gasto' | 'ingreso';
  is_fixed: number;
  parent_id: string | null;
  sort: number;
}
const toCategory = (r: CategoryRow): Category => ({ id: r.id, key: r.key ?? r.id, name: r.name, icon: r.icon, kind: r.kind, isFixed: r.is_fixed === 1, parentId: r.parent_id, sort: r.sort });

export async function listCategories(db: Db): Promise<Category[]> {
  return (await db.all<CategoryRow>('SELECT * FROM category ORDER BY sort, name')).map(toCategory);
}

export async function addCategory(db: Db, c: { name: string; icon: string; kind: 'gasto' | 'ingreso'; isFixed: boolean }): Promise<string> {
  const id = uid('cat_u_');
  await db.run('INSERT INTO category (id, key, name, icon, kind, is_fixed, sort, is_system) VALUES (?, NULL, ?, ?, ?, ?, 50, 0)', [id, c.name, c.icon, c.kind, c.isFixed ? 1 : 0]);
  return id;
}

export async function updateCategory(db: Db, id: string, c: { name: string; isFixed: boolean }): Promise<void> {
  await db.run('UPDATE category SET name = ?, is_fixed = ? WHERE id = ?', [c.name, c.isFixed ? 1 : 0, id]);
}

/** Solo categorías propias. Los movimientos quedan "sin categoría". */
export async function deleteCategory(db: Db, id: string): Promise<boolean> {
  const r = await db.get<{ is_system: number }>('SELECT is_system FROM category WHERE id = ?', [id]);
  if (!r || r.is_system === 1) return false;
  await db.transaction(async () => {
    await db.run('UPDATE txn SET category_id = NULL WHERE category_id = ?', [id]);
    await db.run('DELETE FROM budget WHERE category_id = ?', [id]);
    await db.run('DELETE FROM merchant_rule WHERE category_id = ?', [id]);
    await db.run('DELETE FROM category WHERE id = ?', [id]);
  });
  return true;
}

export async function listRules(db: Db): Promise<UserRule[]> {
  const rows = await db.all<{ id: string; pattern: string; category_id: string; priority: number }>('SELECT * FROM merchant_rule');
  return rows.map((r) => ({ id: r.id, pattern: r.pattern, categoryId: r.category_id, priority: r.priority }));
}

export async function addRule(db: Db, pattern: string, categoryId: string): Promise<void> {
  const exists = await db.get<{ id: string }>('SELECT id FROM merchant_rule WHERE pattern = ?', [pattern]);
  if (exists) await db.run('UPDATE merchant_rule SET category_id = ? WHERE id = ?', [categoryId, exists.id]);
  else await db.run('INSERT INTO merchant_rule (id, pattern, category_id, priority, created_at) VALUES (?, ?, ?, 10, ?)', [uid('rule_'), pattern, categoryId, nowISO()]);
}

export async function deleteRule(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM merchant_rule WHERE id = ?', [id]);
}

/* ------------------------- Cuentas y medios de pago ------------------------- */

interface AccountRow {
  id: string;
  name: string;
  type: Account['type'];
  issuer: string | null;
  currency: Currency;
  closing_day: number | null;
  due_day: number | null;
}
const toAccount = (r: AccountRow): Account => ({ id: r.id, name: r.name, type: r.type, issuer: r.issuer, currency: r.currency, closingDay: r.closing_day, dueDay: r.due_day });

export async function listAccounts(db: Db): Promise<Account[]> {
  return (await db.all<AccountRow>('SELECT * FROM account WHERE archived = 0 ORDER BY created_at')).map(toAccount);
}

export async function addAccount(db: Db, a: Omit<Account, 'id'>): Promise<string> {
  const id = uid('acc_');
  await db.run('INSERT INTO account (id, name, type, issuer, currency, closing_day, due_day, created_at) VALUES (?,?,?,?,?,?,?,?)', [id, a.name, a.type, a.issuer, a.currency, a.closingDay, a.dueDay, nowISO()]);
  return id;
}

export async function archiveAccount(db: Db, id: string): Promise<void> {
  await db.run('UPDATE account SET archived = 1 WHERE id = ?', [id]);
}

export async function listPaymentMethods(db: Db): Promise<PaymentMethod[]> {
  return db.all<PaymentMethod>('SELECT id, kind, issuer, brand, tier FROM payment_method ORDER BY created_at');
}

export async function addPaymentMethod(db: Db, p: Omit<PaymentMethod, 'id'>): Promise<string> {
  const id = uid('pm_');
  await db.run('INSERT INTO payment_method (id, kind, issuer, brand, tier, created_at) VALUES (?,?,?,?,?,?)', [id, p.kind, p.issuer, p.brand, p.tier, nowISO()]);
  return id;
}

export async function deletePaymentMethod(db: Db, id: string): Promise<void> {
  await db.transaction(async () => {
    await db.run('UPDATE txn SET payment_method_id = NULL WHERE payment_method_id = ?', [id]);
    await db.run('DELETE FROM payment_method WHERE id = ?', [id]);
  });
}

/* ------------------------------ Movimientos ------------------------------ */

interface TxnRow {
  id: string;
  account_id: string | null;
  occurred_on: string;
  amount_minor: number;
  currency: Currency;
  fx_rate: string | null;
  category_id: string | null;
  merchant: string;
  note: string;
  kind: TxnKind;
  source: TxnSource;
  import_batch_id: string | null;
  payment_method_id: string | null;
  dedupe_hash: string | null;
}
const toTxn = (r: TxnRow): Txn => ({
  id: r.id, accountId: r.account_id, occurredOn: r.occurred_on, amountMinor: r.amount_minor, currency: r.currency, fxRate: r.fx_rate,
  categoryId: r.category_id, merchant: r.merchant, note: r.note, kind: r.kind, source: r.source, importBatchId: r.import_batch_id,
  paymentMethodId: r.payment_method_id, dedupeHash: r.dedupe_hash,
});

export type NewTxn = Omit<Txn, 'id'> & { id?: string };

// ON CONFLICT(dedupe_hash) ignora SOLO duplicados; `OR IGNORE` taparía también CHECK/NOT NULL.
const INSERT_TXN = `INSERT INTO txn
 (id, account_id, occurred_on, amount_minor, currency, fx_rate, category_id, merchant, note, kind, source, import_batch_id, payment_method_id, dedupe_hash, created_at, updated_at)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT(dedupe_hash) DO NOTHING`;

function txnParams(t: NewTxn, id: string): Param[] {
  const n = nowISO();
  const params: Array<Param | undefined> = [id, t.accountId, t.occurredOn, t.amountMinor, t.currency, t.fxRate, t.categoryId, t.merchant, t.note, t.kind, t.source, t.importBatchId, t.paymentMethodId, t.dedupeHash, n, n];
  return params.map((v) => (v === undefined ? null : v));
}

export async function insertTxn(db: Db, t: NewTxn): Promise<string> {
  const id = t.id ?? uid('tx_');
  await db.run(INSERT_TXN, txnParams(t, id));
  return id;
}

/** Inserta en bloque (importaciones). Devuelve cuántos entraron; los hashes repetidos se ignoran. */
export async function insertTxns(db: Db, list: NewTxn[]): Promise<number> {
  let inserted = 0;
  await db.transaction(async () => {
    for (const t of list) {
      const r = await db.run(INSERT_TXN, txnParams(t, t.id ?? uid('tx_')));
      inserted += r.changes;
    }
  });
  return inserted;
}

export async function updateTxn(db: Db, id: string, t: Partial<Omit<Txn, 'id'>>): Promise<void> {
  const map: Record<string, string> = {
    accountId: 'account_id', occurredOn: 'occurred_on', amountMinor: 'amount_minor', currency: 'currency', fxRate: 'fx_rate',
    categoryId: 'category_id', merchant: 'merchant', note: 'note', kind: 'kind', paymentMethodId: 'payment_method_id',
  };
  const sets: string[] = [];
  const params: Param[] = [];
  for (const [k, v] of Object.entries(t)) {
    const col = map[k];
    if (!col) continue; // columnas permitidas: evita SQL dinámico con claves arbitrarias
    sets.push(`${col} = ?`);
    params.push(v as Param);
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  params.push(nowISO(), id);
  await db.run(`UPDATE txn SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function deleteTxn(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM txn WHERE id = ?', [id]);
}

export async function getTxn(db: Db, id: string): Promise<Txn | null> {
  const r = await db.get<TxnRow>('SELECT * FROM txn WHERE id = ?', [id]);
  return r ? toTxn(r) : null;
}

export interface TxnFilter {
  from?: string;
  to?: string;
  categoryId?: string | null;
  search?: string;
  limit?: number;
}

export async function listTxns(db: Db, f: TxnFilter = {}): Promise<Txn[]> {
  const where: string[] = [];
  const params: Param[] = [];
  if (f.from) {
    where.push('occurred_on >= ?');
    params.push(f.from);
  }
  if (f.to) {
    where.push('occurred_on <= ?');
    params.push(f.to);
  }
  if (f.categoryId !== undefined) {
    if (f.categoryId === null) where.push('category_id IS NULL');
    else {
      where.push('category_id = ?');
      params.push(f.categoryId);
    }
  }
  if (f.search) {
    where.push('(merchant LIKE ? OR note LIKE ?)');
    params.push(`%${f.search}%`, `%${f.search}%`);
  }
  const sql = `SELECT * FROM txn ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY occurred_on DESC, created_at DESC ${f.limit ? `LIMIT ${Math.floor(f.limit)}` : ''}`;
  return (await db.all<TxnRow>(sql, params)).map(toTxn);
}

export async function existingHashes(db: Db): Promise<Set<string>> {
  const rows = await db.all<{ dedupe_hash: string }>('SELECT dedupe_hash FROM txn WHERE dedupe_hash IS NOT NULL');
  return new Set(rows.map((r) => r.dedupe_hash));
}

export async function createImportBatch(db: Db, b: { filename: string; accountId: string | null; total: number; imported: number; duplicates: number }): Promise<string> {
  const id = uid('imp_');
  await db.run('INSERT INTO import_batch (id, filename, account_id, imported_at, rows_total, rows_imported, rows_duplicate) VALUES (?,?,?,?,?,?,?)', [id, b.filename, b.accountId, nowISO(), b.total, b.imported, b.duplicates]);
  return id;
}

/* ------------------------------ Presupuestos y recurrentes ------------------------------ */

export async function listBudgets(db: Db): Promise<Budget[]> {
  const rows = await db.all<{ category_id: string; limit_minor: number; alert_pct: number }>('SELECT * FROM budget');
  return rows.map((r) => ({ categoryId: r.category_id, limitMinor: r.limit_minor, alertPct: r.alert_pct }));
}

export async function upsertBudget(db: Db, b: Budget): Promise<void> {
  await db.run('INSERT INTO budget (category_id, limit_minor, alert_pct) VALUES (?,?,?) ON CONFLICT(category_id) DO UPDATE SET limit_minor = excluded.limit_minor, alert_pct = excluded.alert_pct', [b.categoryId, b.limitMinor, b.alertPct]);
}

export async function deleteBudget(db: Db, categoryId: string): Promise<void> {
  await db.run('DELETE FROM budget WHERE category_id = ?', [categoryId]);
}

export async function listRecurring(db: Db): Promise<RecurringItem[]> {
  const rows = await db.all<{ id: string; name: string; amount_minor: number; currency: Currency; category_id: string | null; day_of_month: number | null; active: number }>('SELECT * FROM recurring_item ORDER BY name');
  return rows.map((r) => ({ id: r.id, name: r.name, amountMinor: r.amount_minor, currency: r.currency, categoryId: r.category_id, dayOfMonth: r.day_of_month, active: r.active === 1 }));
}

export async function addRecurring(db: Db, r: Omit<RecurringItem, 'id'>): Promise<string> {
  const id = uid('rec_');
  await db.run('INSERT INTO recurring_item (id, name, amount_minor, currency, category_id, day_of_month, active) VALUES (?,?,?,?,?,?,?)', [id, r.name, r.amountMinor, r.currency, r.categoryId, r.dayOfMonth, r.active ? 1 : 0]);
  return id;
}

export async function deleteRecurring(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM recurring_item WHERE id = ?', [id]);
}

/* ------------------------------ Ahorro ------------------------------ */

export type ActionStatus = 'hecha' | 'descartada';

export async function dismissedActionKeys(db: Db, period: string): Promise<Set<string>> {
  const rows = await db.all<{ action_key: string }>('SELECT action_key FROM savings_action_state WHERE period = ?', [period]);
  return new Set(rows.map((r) => r.action_key));
}

export async function setActionState(db: Db, key: string, period: string, status: ActionStatus | null): Promise<void> {
  if (status === null) {
    await db.run('DELETE FROM savings_action_state WHERE action_key = ? AND period = ?', [key, period]);
    return;
  }
  await db.run(
    'INSERT INTO savings_action_state (action_key, period, status, updated_at) VALUES (?,?,?,?) ON CONFLICT(action_key, period) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at',
    [key, period, status, nowISO()],
  );
}

export async function getActionStatus(db: Db, key: string, period: string): Promise<ActionStatus | null> {
  const r = await db.get<{ status: ActionStatus }>('SELECT status FROM savings_action_state WHERE action_key = ? AND period = ?', [key, period]);
  return r?.status ?? null;
}

export interface CurrentTariff {
  id: string;
  category: string;
  provider: string;
  plan: string;
  monthlyMinor: number;
}

export async function listCurrentTariffs(db: Db): Promise<CurrentTariff[]> {
  const rows = await db.all<{ id: string; category: string; provider: string; plan: string; monthly_minor: number }>('SELECT * FROM tariff_current ORDER BY category');
  return rows.map((r) => ({ id: r.id, category: r.category, provider: r.provider, plan: r.plan, monthlyMinor: r.monthly_minor }));
}

export async function upsertCurrentTariff(db: Db, t: Omit<CurrentTariff, 'id'> & { id?: string }): Promise<void> {
  const id = t.id ?? uid('tar_');
  await db.run(
    'INSERT INTO tariff_current (id, category, provider, plan, monthly_minor, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET category = excluded.category, provider = excluded.provider, plan = excluded.plan, monthly_minor = excluded.monthly_minor, updated_at = excluded.updated_at',
    [id, t.category, t.provider, t.plan, t.monthlyMinor, nowISO()],
  );
}

export async function deleteCurrentTariff(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM tariff_current WHERE id = ?', [id]);
}

/* ------------------------------ Cotizaciones ------------------------------ */

export interface FxSnapshot {
  id: string;
  source: string;
  kind: FxKind;
  buy: string | null;
  sell: string | null;
  fetchedAt: string;
  isManual: boolean;
}

export async function latestFx(db: Db, kind: FxKind): Promise<FxSnapshot | null> {
  const r = await db.get<{ id: string; source: string; kind: FxKind; buy: string | null; sell: string | null; fetched_at: string; is_manual: number }>(
    'SELECT * FROM fx_snapshot WHERE kind = ? ORDER BY fetched_at DESC LIMIT 1',
    [kind],
  );
  return r ? { id: r.id, source: r.source, kind: r.kind, buy: r.buy, sell: r.sell, fetchedAt: r.fetched_at, isManual: r.is_manual === 1 } : null;
}

export async function saveFxManual(db: Db, kind: FxKind, buy: string, sell: string): Promise<string> {
  const id = uid('fx_');
  await db.run('INSERT INTO fx_snapshot (id, source, kind, buy, sell, fetched_at, is_manual) VALUES (?,?,?,?,?,?,1)', [id, 'Carga manual', kind, buy, sell, nowISO()]);
  return id;
}

/* ------------------------------ Vencimientos ------------------------------ */

export async function deadlineStates(db: Db): Promise<Map<string, 'hecho' | 'omitido'>> {
  const rows = await db.all<{ deadline_id: string; status: 'hecho' | 'omitido' }>('SELECT deadline_id, status FROM deadline_state');
  return new Map(rows.map((r) => [r.deadline_id, r.status]));
}

export async function setDeadlineState(db: Db, id: string, status: 'hecho' | 'omitido' | null): Promise<void> {
  if (status === null) await db.run('DELETE FROM deadline_state WHERE deadline_id = ?', [id]);
  else await db.run('INSERT INTO deadline_state (deadline_id, status, updated_at) VALUES (?,?,?) ON CONFLICT(deadline_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at', [id, status, nowISO()]);
}

export interface CustomDeadline {
  id: string;
  title: string;
  dueDate: string;
  repeat: 'none' | 'mensual' | 'anual';
  note: string;
}

export async function listCustomDeadlines(db: Db): Promise<CustomDeadline[]> {
  const rows = await db.all<{ id: string; title: string; due_date: string; repeat: CustomDeadline['repeat']; note: string }>('SELECT * FROM custom_deadline ORDER BY due_date');
  return rows.map((r) => ({ id: r.id, title: r.title, dueDate: r.due_date, repeat: r.repeat, note: r.note }));
}

export async function addCustomDeadline(db: Db, d: Omit<CustomDeadline, 'id'>): Promise<string> {
  const id = uid('cd_');
  await db.run('INSERT INTO custom_deadline (id, title, due_date, repeat, note, created_at) VALUES (?,?,?,?,?,?)', [id, d.title, d.dueDate, d.repeat, d.note, nowISO()]);
  return id;
}

export async function deleteCustomDeadline(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM custom_deadline WHERE id = ?', [id]);
}

/* ------------------------------ Arranque, export, borrado ------------------------------ */

export async function seedDefaults(db: Db): Promise<void> {
  await db.transaction(async () => {
    for (const c of defaultCategories()) {
      await db.run('INSERT OR IGNORE INTO category (id, key, name, icon, kind, is_fixed, sort, is_system) VALUES (?,?,?,?,?,?,?,1)', [c.id, c.key, c.name, c.icon, c.kind, c.isFixed ? 1 : 0, c.sort]);
    }
    const acc = await db.get<{ n: number }>('SELECT count(*) AS n FROM account');
    if (!acc || acc.n === 0) {
      await db.run('INSERT INTO account (id, name, type, issuer, currency, created_at) VALUES (?,?,?,?,?,?)', ['acc_efectivo', 'Efectivo', 'efectivo', null, 'ARS', nowISO()]);
    }
  });
}

export async function recordCatalogInstall(db: Db, catalog: string, dataVersion: string, status: string): Promise<void> {
  await db.run(
    'INSERT INTO catalog_install (catalog, data_version, status, installed_at) VALUES (?,?,?,?) ON CONFLICT(catalog) DO UPDATE SET data_version = excluded.data_version, status = excluded.status, installed_at = excluded.installed_at',
    [catalog, dataVersion, status, nowISO()],
  );
}

const ALL_TABLES = [
  'setting', 'consent', 'profile', 'account', 'payment_method', 'category', 'merchant_rule', 'import_batch', 'txn', 'budget',
  'recurring_item', 'savings_action_state', 'fx_snapshot', 'deadline_state', 'custom_deadline', 'tariff_current', 'catalog_install',
] as const;

/** Exportación total: todas las tablas en un solo objeto. No incluye claves ni PIN (no están en la BD). */
export async function exportAll(db: Db): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const t of ALL_TABLES) out[t] = await db.all(`SELECT * FROM ${t}`);
  return out;
}

/** Borra todos los datos del usuario y vuelve a sembrar lo básico. */
export async function wipeAll(db: Db): Promise<void> {
  await db.transaction(async () => {
    for (const t of ALL_TABLES) await db.run(`DELETE FROM ${t}`);
  });
  await seedDefaults(db);
}
