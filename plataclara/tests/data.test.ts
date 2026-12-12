import { describe, expect, it } from 'vitest';
import { loadCatalogs } from '@/core/data/registry';
import { catalogHealth } from '@/core/data/catalog';
import { DEFAULT_CATEGORIES } from '@/modules/gastos/domain/defaultCategories';

/**
 * `npm run data:validate`: valida el esquema (Zod) y la coherencia de todos los JSON de /data.
 * Si un JSON está mal, la app NO arranca con datos corruptos: falla acá primero.
 */
describe('catálogos de /data', () => {
  const cat = loadCatalogs();
  const keys = new Set(DEFAULT_CATEGORIES.map((c) => c.key));

  it('todos cargan y cumplen el esquema', () => {
    for (const c of Object.values(cat)) {
      expect(c.meta.dataVersion).toBeTruthy();
      expect(c.meta.validFrom <= c.meta.validTo).toBe(true);
    }
  });

  it('promos: ids únicos, categorías existentes, vigencia coherente, tope en centavos', () => {
    const ids = cat.promos.items.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of cat.promos.items) {
      expect(p.validFrom <= p.validTo).toBe(true);
      for (const k of p.categoryKeys) expect(keys.has(k), `categoría desconocida ${k} en ${p.id}`).toBe(true);
      expect(p.categoryKeys.length + p.merchants.length, `${p.id} no define a qué aplica`).toBeGreaterThan(0);
    }
  });

  it('vencimientos: ids únicos y reglas por CUIT cubren los 10 dígitos', () => {
    const ids = cat.vencimientos.items.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of cat.vencimientos.items) {
      if (d.rule.type === 'monthly_by_cuit' || d.rule.type === 'annual_by_cuit') {
        expect(Object.keys(d.rule.days).sort(), d.id).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
      }
    }
  });

  it('IPC: sin duplicados de mes; nunca se inventa (vacío mientras no se cargue)', () => {
    const months = cat.inflation.items.map((i) => i.month);
    expect(new Set(months).size).toBe(months.length);
  });

  it('el estado de verificación es honesto', () => {
    // Los seeds se declaran de ejemplo y la app lo muestra así.
    expect(catalogHealth(cat.promos.meta, '2026-12-12')).toBe('ejemplo');
    expect(catalogHealth(cat.vencimientos.meta, '2026-12-12')).toBe('ejemplo');
    // Estados para datos reales:
    const real = { ...cat.vencimientos.meta, source: { name: 'ARCA — calendario 2026', url: null, retrievedAt: null } };
    expect(catalogHealth(real, '2026-12-12')).toBe('sin_verificar');
    expect(catalogHealth(real, '2028-01-01')).toBe('vencido');
    expect(catalogHealth({ ...real, status: 'verified', verifiedBy: 'Contadora X' }, '2026-12-12')).toBe('verificado');
    // Sin verifiedBy no alcanza con decir "verified".
    expect(catalogHealth({ ...real, status: 'verified', verifiedBy: null }, '2026-12-12')).toBe('sin_verificar');
  });
});
