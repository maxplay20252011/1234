import type { Db } from './types';

export interface Migration {
  version: number;
  sql: string;
}

/**
 * Las migraciones nunca se editan una vez publicadas: se agrega una nueva.
 * Montos: INTEGER en centavos. Fechas: TEXT 'YYYY-MM-DD'. Cotizaciones: TEXT decimal.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE consent (kind TEXT PRIMARY KEY, granted INTEGER NOT NULL, at TEXT NOT NULL);

CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kind TEXT NOT NULL,
  cuit_last_digit INTEGER,
  base_currency TEXT NOT NULL DEFAULT 'ARS',
  fx_reference TEXT NOT NULL DEFAULT 'oficial',
  monthly_income_minor INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE account (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, issuer TEXT,
  currency TEXT NOT NULL DEFAULT 'ARS', closing_day INTEGER, due_day INTEGER,
  archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);

CREATE TABLE payment_method (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, issuer TEXT NOT NULL, brand TEXT, tier TEXT, created_at TEXT NOT NULL
);

CREATE TABLE category (
  id TEXT PRIMARY KEY, key TEXT UNIQUE, name TEXT NOT NULL, icon TEXT NOT NULL,
  kind TEXT NOT NULL, is_fixed INTEGER NOT NULL DEFAULT 0, parent_id TEXT, sort INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE merchant_rule (
  id TEXT PRIMARY KEY, pattern TEXT NOT NULL, category_id TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);

CREATE TABLE import_batch (
  id TEXT PRIMARY KEY, filename TEXT NOT NULL, account_id TEXT, imported_at TEXT NOT NULL,
  rows_total INTEGER NOT NULL, rows_imported INTEGER NOT NULL, rows_duplicate INTEGER NOT NULL
);

CREATE TABLE txn (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  occurred_on TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  fx_rate TEXT,
  category_id TEXT,
  merchant TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  import_batch_id TEXT,
  payment_method_id TEXT,
  dedupe_hash TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_txn_date ON txn (occurred_on);
CREATE INDEX idx_txn_category ON txn (category_id);

CREATE TABLE budget (category_id TEXT PRIMARY KEY, limit_minor INTEGER NOT NULL, alert_pct INTEGER NOT NULL DEFAULT 80);

CREATE TABLE recurring_item (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'ARS',
  category_id TEXT, day_of_month INTEGER, active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE savings_action_state (
  action_key TEXT NOT NULL, period TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (action_key, period)
);

CREATE TABLE fx_snapshot (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, kind TEXT NOT NULL, buy TEXT, sell TEXT,
  fetched_at TEXT NOT NULL, is_manual INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE deadline_state (
  deadline_id TEXT PRIMARY KEY, status TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE custom_deadline (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, due_date TEXT NOT NULL, repeat TEXT NOT NULL DEFAULT 'none',
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);

CREATE TABLE tariff_current (
  id TEXT PRIMARY KEY, category TEXT NOT NULL, provider TEXT NOT NULL, plan TEXT NOT NULL DEFAULT '',
  monthly_minor INTEGER NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE catalog_install (
  catalog TEXT PRIMARY KEY, data_version TEXT NOT NULL, status TEXT NOT NULL, installed_at TEXT NOT NULL
);
`,
  },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export async function migrate(db: Db): Promise<void> {
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > LATEST_VERSION) {
    throw new Error(`La base de datos es más nueva (v${current}) que esta versión de la app (v${LATEST_VERSION}). Actualizá la app.`);
  }
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    await db.transaction(async () => {
      await db.exec(m.sql);
      await db.exec(`PRAGMA user_version = ${m.version}`);
    });
  }
}
