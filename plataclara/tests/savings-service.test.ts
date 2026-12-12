import { beforeEach, describe, expect, it } from 'vitest';
import { createNodeDb } from './helpers/nodeDb';
import type { Db } from '@/core/db/types';
import { migrate } from '@/core/db/migrations';
import * as repo from '@/core/db/repos';
import { loadCatalogs } from '@/core/data/registry';
import { catId } from '@/modules/gastos/domain/defaultCategories';
import { computeSavings } from '@/modules/ahorro/service';

let db: Db;
beforeEach(async () => {
  db = createNodeDb();
  await migrate(db);
  await repo.seedDefaults(db);
});

const base = {
  accountId: 'acc_efectivo', currency: 'ARS' as const, fxRate: null, categoryId: null as string | null, merchant: 'Resto', note: '',
  kind: 'gasto' as const, source: 'manual' as const, importBatchId: null, paymentMethodId: null, dedupeHash: null,
};
const fmt = (m: number) => `$${m / 100}`;

describe('servicio de ahorro (base de datos real + motor)', () => {
  it('arma la guía con datos de la base y respeta lo descartado', async () => {
    const catalogs = loadCatalogs();
    const categories = await repo.listCategories(db);
    await repo.addPaymentMethod(db, { kind: 'billetera', issuer: 'Billetera Ejemplo', brand: null, tier: null });
    // 3 gastos de comida en noviembre pagados en efectivo: la billetera de ejemplo daría 10% (compra mínima $2.000).
    for (const [i, day] of ['03', '10', '17'].entries()) {
      await repo.insertTxn(db, { ...base, occurredOn: `2026-11-${day}`, amountMinor: 1_000_000 + i, categoryId: catId('comida_afuera') });
    }
    const snap = await computeSavings(db, { today: '2026-12-05', catalogs, categories, format: fmt });
    expect(snap.refMonth).toBe('2026-11'); // antes del día 10 usa el mes anterior completo
    expect(snap.partial).toBe(false);
    expect(snap.hasMethods).toBe(true);
    expect(snap.promoReport.extraMinor).toBeGreaterThan(0);
    expect(snap.guide[0].source).toBe('promo');
    expect(snap.guide[0].key).toBe('promo:ej-comida-billetera');

    await repo.setActionState(db, snap.guide[0].key, '2026-12', 'descartada');
    const after = await computeSavings(db, { today: '2026-12-05', catalogs, categories, format: fmt });
    expect(after.guide.some((a) => a.key === 'promo:ej-comida-billetera')).toBe(false);
  });

  it('sin medios de pago declarados no hay ahorro por promos (no se inventa)', async () => {
    await repo.insertTxn(db, { ...base, occurredOn: '2026-12-02', amountMinor: 5_000_000, categoryId: catId('supermercado') });
    const snap = await computeSavings(db, { today: '2026-12-12', catalogs: loadCatalogs(), categories: await repo.listCategories(db), format: fmt });
    expect(snap.hasMethods).toBe(false);
    expect(snap.promoReport.potentialMinor).toBe(0);
  });

  it('el comparador de tarifas entra en la guía cuando el usuario cargó lo que paga hoy', async () => {
    await repo.upsertCurrentTariff(db, { category: 'celular', provider: 'Mi proveedor', plan: 'Plan actual', monthlyMinor: 2_000_000 });
    const snap = await computeSavings(db, { today: '2026-12-12', catalogs: loadCatalogs(), categories: await repo.listCategories(db), format: fmt });
    const tarifa = snap.guide.find((g) => g.source === 'tarifa');
    expect(tarifa?.monthlyImpactMinor).toBe(800_000); // 20.000 hoy vs 12.000 del plan más barato de ejemplo
  });
});
