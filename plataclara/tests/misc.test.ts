import { describe, expect, it } from 'vitest';
import { computeHero } from '@/modules/inicio/domain/monthSummary';
import { defaultCategories, catId } from '@/modules/gastos/domain/defaultCategories';
import type { Txn } from '@/core/types';
import { loadCatalogs } from '@/core/data/registry';
import { generateDeadlines, planReminders } from '@/modules/impuestos/domain/vencimientos';
import { isValidPinFormat, isWeakPin, lockoutRemaining, lockoutSeconds } from '@/core/security/lockPolicy';

function tx(p: Partial<Txn> & { id: string; occurredOn: string; amountMinor: number }): Txn {
  return { accountId: 'a', currency: 'ARS', fxRate: null, categoryId: null, merchant: '', note: '', kind: 'gasto', source: 'manual', importBatchId: null, paymentMethodId: null, dedupeHash: null, ...p };
}

describe('"cuánto podés ahorrar este mes"', () => {
  const categories = defaultCategories();

  it('ingreso − fijos − variables proyectados (caso calculado a mano)', () => {
    // 12/12: 12 días transcurridos de 31. Variable 240.000 => 20.000/día => 19 días más = 380.000 => 620.000.
    const txns = [
      tx({ id: 'alq', occurredOn: '2026-12-01', amountMinor: 30_000_000, categoryId: catId('vivienda') }),
      tx({ id: 'v1', occurredOn: '2026-12-05', amountMinor: 14_000_000, categoryId: catId('supermercado') }),
      tx({ id: 'v2', occurredOn: '2026-12-10', amountMinor: 10_000_000, categoryId: catId('comida_afuera') }),
    ];
    const h = computeHero({ today: '2026-12-12', txns, categories, monthlyIncomeMinor: 100_000_000, recurring: [] });
    expect(h.breakdown).toMatchObject({ incomeMinor: 100_000_000, fixedMinor: 30_000_000, variableSoFarMinor: 24_000_000, variableProjectedMinor: 62_000_000, daysElapsed: 12, daysInMonth: 31 });
    expect(h.amountMinor).toBe(8_000_000);
    expect(h.state).toBe('positivo');
  });

  it('sin ingreso NO inventa un número', () => {
    const h = computeHero({ today: '2026-12-12', txns: [], categories, monthlyIncomeMinor: null, recurring: [] });
    expect(h.amountMinor).toBeNull();
    expect(h.state).toBe('sin_ingreso');
    expect(h.missing).toContain('ingreso');
  });

  it('a principio de mes usa el ritmo del mes anterior', () => {
    const txns = [
      tx({ id: 'p', occurredOn: '2026-11-15', amountMinor: 30_000_000, categoryId: catId('supermercado') }), // 300.000 en 30 días = 10.000/día
      tx({ id: 'a', occurredOn: '2026-12-02', amountMinor: 1_000_000, categoryId: catId('supermercado') }),
    ];
    const h = computeHero({ today: '2026-12-02', txns, categories, monthlyIncomeMinor: 100_000_000, recurring: [] });
    // 1.000 hasta hoy + 10.000/día × 29 días restantes = 291.000
    expect(h.breakdown.variableProjectedMinor).toBe(1_000_000 + 1_000_000 * 29);
    expect(h.confidence).toBe('baja');
  });

  it('los gastos recurrentes cargados cuentan como fijos aunque no se hayan pagado todavía', () => {
    const h = computeHero({
      today: '2026-12-03', txns: [], categories, monthlyIncomeMinor: 100_000_000,
      recurring: [{ id: 'r', name: 'Alquiler', amountMinor: 40_000_000, currency: 'ARS', categoryId: catId('vivienda'), dayOfMonth: 5, active: true }],
    });
    expect(h.breakdown.fixedMinor).toBe(40_000_000);
    expect(h.amountMinor).toBe(60_000_000);
  });

  it('un mes que viene mal da negativo y los USD sin cotización se informan', () => {
    const txns = [
      tx({ id: 'g', occurredOn: '2026-12-02', amountMinor: 90_000_000, categoryId: catId('compras') }),
      tx({ id: 'u', occurredOn: '2026-12-02', amountMinor: 5_000, currency: 'USD', categoryId: catId('compras') }),
    ];
    const h = computeHero({ today: '2026-12-10', txns, categories, monthlyIncomeMinor: 100_000_000, recurring: [] });
    expect(h.state).toBe('negativo');
    expect(h.skippedNoFx).toBe(1);
  });

  it('transferencias internas e ingresos no cuentan como gasto', () => {
    const txns = [tx({ id: 't', occurredOn: '2026-12-02', amountMinor: 50_000_000, kind: 'transf_interna' })];
    const h = computeHero({ today: '2026-12-12', txns, categories, monthlyIncomeMinor: 100_000_000, recurring: [] });
    expect(h.amountMinor).toBe(100_000_000);
  });
});

describe('vencimientos (reglas del JSON de /data)', () => {
  const cat = loadCatalogs();
  const holidays = new Set(cat.feriados.items.map((h) => h.date));

  it('monotributo: día 20 que cae domingo pasa al lunes hábil', () => {
    const { deadlines } = generateDeadlines(cat.vencimientos.items, { from: '2026-12-01', to: '2027-01-31', profile: 'monotributista', cuitDigit: null, holidays });
    const cuotas = deadlines.filter((d) => d.defId === 'monotributo-cuota');
    expect(cuotas.map((d) => d.dueDate)).toEqual(['2026-12-21', '2027-01-20']);
    expect(cuotas[0]).toMatchObject({ nominalDate: '2026-12-20', moved: true });
    expect(deadlines.some((d) => d.defId === 'monotributo-recategorizacion' && d.dueDate === '2027-01-20')).toBe(true);
  });

  it('las obligaciones por CUIT piden el dígito si falta', () => {
    const sin = generateDeadlines(cat.vencimientos.items, { from: '2026-12-01', to: '2026-12-31', profile: 'autonomo', cuitDigit: null, holidays });
    expect(sin.needsCuit.map((d) => d.id).sort()).toEqual(['autonomos-aportes', 'ddjj-ganancias-bienes-personales', 'iva-mensual']);
    expect(sin.deadlines).toHaveLength(0);
    const con = generateDeadlines(cat.vencimientos.items, { from: '2026-12-01', to: '2026-12-31', profile: 'autonomo', cuitDigit: 3, holidays });
    expect(con.needsCuit).toHaveLength(0);
    const aportes = con.deadlines.find((d) => d.defId === 'autonomos-aportes')!;
    expect(aportes.nominalDate).toBe('2026-12-06'); // domingo
    expect(aportes.dueDate).toBe('2026-12-07');
    const iva = con.deadlines.find((d) => d.defId === 'iva-mensual')!;
    expect(iva.dueDate).toBe('2026-12-21'); // 19 es sábado
  });

  it('vencimiento anual por terminación de CUIT', () => {
    const r = generateDeadlines(cat.vencimientos.items, { from: '2026-06-01', to: '2026-06-30', profile: 'empleado', cuitDigit: 0, holidays });
    expect(r.deadlines.map((d) => d.dueDate)).toEqual(['2026-06-10']);
  });

  it('no mezcla perfiles', () => {
    const r = generateDeadlines(cat.vencimientos.items, { from: '2026-12-01', to: '2026-12-31', profile: 'estudiante', cuitDigit: 1, holidays });
    expect(r.deadlines.some((d) => d.defId === 'monotributo-cuota')).toBe(false);
  });

  it('recordatorios: solo futuros, sin las hechas, con tope', () => {
    const items = [
      { id: 'a', name: 'Monotributo', dueDate: '2026-12-21' },
      { id: 'b', name: 'IVA', dueDate: '2026-12-19' },
      { id: 'c', name: 'Hecha', dueDate: '2026-12-22', done: true },
    ];
    const r = planReminders(items, { offsetsDays: [7, 1, 0], hour: 9, now: { date: '2026-12-12', hour: 10, minute: 0 } });
    expect(r.map((x) => `${x.fireAt.date} ${x.deadlineId}`)).toEqual([
      '2026-12-14 a', '2026-12-18 b', '2026-12-19 b', '2026-12-20 a', '2026-12-21 a',
    ]);
    expect(r[0].title).toBe('Vence en 7 días: Monotributo');
    expect(r[4].title).toBe('Hoy vence: Monotributo');
    expect(planReminders(items, { offsetsDays: [7, 1, 0], hour: 9, now: { date: '2026-12-12', hour: 10, minute: 0 }, maxCount: 2 })).toHaveLength(2);
  });
});

describe('candado de la app', () => {
  it('bloqueo progresivo tras 5 intentos fallidos', () => {
    expect(lockoutSeconds(4)).toBe(0);
    expect(lockoutSeconds(5)).toBe(30);
    expect(lockoutSeconds(6)).toBe(60);
    expect(lockoutSeconds(7)).toBe(120);
    expect(lockoutSeconds(30)).toBe(3600);
    expect(lockoutRemaining(5, 1_000_000, 1_000_000 + 10_000)).toBe(20);
    expect(lockoutRemaining(5, 1_000_000, 1_000_000 + 40_000)).toBe(0);
  });
  it('rechaza PINes inválidos o triviales', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('12')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);
    expect(isWeakPin('1111')).toBe(true);
    expect(isWeakPin('1234')).toBe(true);
    expect(isWeakPin('4829')).toBe(false);
  });
});
