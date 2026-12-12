import { beforeEach, describe, expect, it } from 'vitest';
import { createNodeDb } from './helpers/nodeDb';
import type { Db } from '@/core/db/types';
import { LATEST_VERSION, migrate } from '@/core/db/migrations';
import * as repo from '@/core/db/repos';
import { catId } from '@/modules/gastos/domain/defaultCategories';
import { parseCsv, detectMapping, buildImport } from '@/modules/gastos/domain/csv';

let db: Db;
beforeEach(async () => {
  db = createNodeDb();
  await migrate(db);
  await repo.seedDefaults(db);
});

const base = { accountId: 'acc_efectivo', currency: 'ARS' as const, fxRate: null, categoryId: null as string | null, merchant: 'Coto', note: '', kind: 'gasto' as const, source: 'manual' as const, importBatchId: null, paymentMethodId: null, dedupeHash: null };

describe('migraciones', () => {
  it('llegan a la última versión y son idempotentes', async () => {
    const v = await db.get<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(LATEST_VERSION);
    await migrate(db);
    expect((await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(LATEST_VERSION);
  });
  it('se niega a abrir una base más nueva que la app', async () => {
    await db.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow(/más nueva/);
  });
  it('siembra categorías y la cuenta Efectivo una sola vez', async () => {
    await repo.seedDefaults(db);
    const cats = await repo.listCategories(db);
    expect(cats.filter((c) => c.id === catId('supermercado'))).toHaveLength(1);
    expect(await repo.listAccounts(db)).toHaveLength(1);
  });
});

describe('movimientos', () => {
  it('alta, edición, filtros y baja', async () => {
    const id = await repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: 150000, categoryId: catId('supermercado') });
    await repo.insertTxn(db, { ...base, occurredOn: '2026-11-20', amountMinor: 5000, merchant: 'Kiosco', categoryId: null });
    expect(await repo.listTxns(db, { from: '2026-12-01', to: '2026-12-31' })).toHaveLength(1);
    expect(await repo.listTxns(db, { categoryId: null })).toHaveLength(1);
    expect(await repo.listTxns(db, { search: 'kio' })).toHaveLength(1);
    await repo.updateTxn(db, id, { amountMinor: 200000, note: 'editado' });
    expect((await repo.getTxn(db, id))?.amountMinor).toBe(200000);
    await repo.deleteTxn(db, id);
    expect(await repo.getTxn(db, id)).toBeNull();
  });

  it('rechaza montos no positivos (el signo lo da el tipo)', async () => {
    await expect(repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: -5 })).rejects.toThrow();
  });

  it('updateTxn ignora columnas desconocidas (sin SQL dinámico peligroso)', async () => {
    const id = await repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: 100 });
    await repo.updateTxn(db, id, { ['amount_minor; DROP TABLE txn' as never]: 1 } as never);
    expect(await repo.getTxn(db, id)).not.toBeNull();
  });

  it('importar el mismo CSV dos veces no duplica movimientos', async () => {
    const csv = ['Fecha;Descripción;Importe', '02/12/2026;COTO;-1.500,00', '02/12/2026;COTO;-1.500,00', '03/12/2026;SUELDO;800.000,00'].join('\n');
    const rows = parseCsv(csv);
    const mapping = detectMapping(rows)!;
    const run = async () => {
      const built = buildImport(rows, mapping, { signMode: 'negativo_es_gasto', defaultCurrency: 'ARS', accountId: 'acc_efectivo', existingHashes: await repo.existingHashes(db) });
      const fresh = built.filter((r) => r.status === 'nuevo');
      const batch = await repo.createImportBatch(db, { filename: 'x.csv', accountId: 'acc_efectivo', total: built.length, imported: fresh.length, duplicates: built.length - fresh.length });
      return repo.insertTxns(db, fresh.map((r) => ({ ...base, occurredOn: r.occurredOn!, amountMinor: r.amountMinor, kind: r.kind, categoryId: r.categoryId, merchant: r.description, source: 'csv' as const, importBatchId: batch, dedupeHash: r.dedupeHash })));
    };
    expect(await run()).toBe(3);
    expect(await run()).toBe(0);
    expect(await repo.listTxns(db)).toHaveLength(3);
  });

  it('insertTxns es atómico: si una falla, no entra ninguna', async () => {
    const good = { ...base, occurredOn: '2026-12-02', amountMinor: 100 };
    const bad = { ...base, occurredOn: '2026-12-02', amountMinor: -1 };
    await expect(repo.insertTxns(db, [good, bad])).rejects.toThrow();
    expect(await repo.listTxns(db)).toHaveLength(0);
  });
});

describe('categorías, reglas y presupuestos', () => {
  it('borrar una categoría propia deja los movimientos sin categoría; las del sistema no se borran', async () => {
    const cid = await repo.addCategory(db, { name: 'Gimnasio', icon: 'barbell-outline', kind: 'gasto', isFixed: true });
    const t = await repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: 100, categoryId: cid });
    await repo.upsertBudget(db, { categoryId: cid, limitMinor: 1000, alertPct: 80 });
    expect(await repo.deleteCategory(db, cid)).toBe(true);
    expect((await repo.getTxn(db, t))?.categoryId).toBeNull();
    expect(await repo.listBudgets(db)).toHaveLength(0);
    expect(await repo.deleteCategory(db, catId('supermercado'))).toBe(false);
  });
  it('reglas del usuario: alta y reemplazo por patrón', async () => {
    await repo.addRule(db, 'kiosco coto', catId('otros'));
    await repo.addRule(db, 'kiosco coto', catId('compras'));
    const rules = await repo.listRules(db);
    expect(rules).toHaveLength(1);
    expect(rules[0].categoryId).toBe(catId('compras'));
  });
  it('presupuesto: upsert', async () => {
    await repo.upsertBudget(db, { categoryId: catId('supermercado'), limitMinor: 100, alertPct: 80 });
    await repo.upsertBudget(db, { categoryId: catId('supermercado'), limitMinor: 200, alertPct: 90 });
    expect(await repo.listBudgets(db)).toEqual([{ categoryId: catId('supermercado'), limitMinor: 200, alertPct: 90 }]);
  });
});

describe('perfil, ajustes, vencimientos y export', () => {
  it('ajustes con defaults y perfil', async () => {
    expect((await repo.getSettings(db)).reminder_offsets).toBe('7,1,0');
    await repo.setSetting(db, 'theme', 'dark');
    expect((await repo.getSettings(db)).theme).toBe('dark');
    expect(await repo.getProfile(db)).toBeNull();
    await repo.saveProfile(db, { kind: 'monotributista', cuitLastDigit: 3, baseCurrency: 'ARS', fxReference: 'mep', monthlyIncomeMinor: 100000000 });
    expect(await repo.getProfile(db)).toEqual({ kind: 'monotributista', cuitLastDigit: 3, baseCurrency: 'ARS', fxReference: 'mep', monthlyIncomeMinor: 100000000 });
  });
  it('estado de vencimientos y acciones', async () => {
    await repo.setDeadlineState(db, 'iva@2026-12-21', 'hecho');
    expect((await repo.deadlineStates(db)).get('iva@2026-12-21')).toBe('hecho');
    await repo.setDeadlineState(db, 'iva@2026-12-21', null);
    expect((await repo.deadlineStates(db)).size).toBe(0);
    await repo.setActionState(db, 'promo:x', '2026-12', 'descartada');
    expect((await repo.dismissedActionKeys(db, '2026-12')).has('promo:x')).toBe(true);
    expect((await repo.dismissedActionKeys(db, '2027-01')).size).toBe(0);
  });
  it('exportación total y borrado total', async () => {
    await repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: 100 });
    const dump = await repo.exportAll(db);
    expect(dump.txn).toHaveLength(1);
    expect(Object.keys(dump)).toContain('payment_method');
    await repo.wipeAll(db);
    expect(await repo.listTxns(db)).toHaveLength(0);
    expect((await repo.listCategories(db)).length).toBeGreaterThan(10);
  });
  it('cotización manual: devuelve la última por tipo', async () => {
    await repo.saveFxManual(db, 'mep', '1190', '1200');
    expect((await repo.latestFx(db, 'mep'))?.sell).toBe('1200');
    expect(await repo.latestFx(db, 'blue')).toBeNull();
  });
});
