import { describe, expect, it } from 'vitest';
import { categorize } from '@/modules/gastos/domain/categorizer';
import { catId } from '@/modules/gastos/domain/defaultCategories';
import { buildImport, decodeBytes, detectDelimiter, detectMapping, parseCsv, parseDate, suggestSignMode } from '@/modules/gastos/domain/csv';
import { budgetOverview, budgetStatus, spendByCategory } from '@/modules/gastos/domain/budget';
import type { Txn } from '@/core/types';

function tx(p: Partial<Txn> & { id: string; occurredOn: string; amountMinor: number }): Txn {
  return {
    accountId: 'acc1', currency: 'ARS', fxRate: null, categoryId: null, merchant: '', note: '', kind: 'gasto', source: 'manual',
    importBatchId: null, paymentMethodId: null, dedupeHash: null, ...p,
  };
}

describe('categorizador', () => {
  it('reconoce comercios comunes', () => {
    expect(categorize('COMPRA COTO CICLO 123').categoryId).toBe(catId('supermercado'));
    expect(categorize('Uber *Trip').categoryId).toBe(catId('transporte'));
    expect(categorize('MERCADOLIBRE*ARG').categoryId).toBe(catId('compras'));
    expect(categorize('Netflix.com').categoryId).toBe(catId('suscripciones'));
  });
  it('usa palabras completas: "media" no es "dia"', () => {
    expect(categorize('Mediación familiar').categoryId).toBeNull();
    expect(categorize('SUPERMERCADOS DIA %').categoryId).toBe(catId('supermercado'));
  });
  it('"préstamo personal" es deuda, no la telco Personal', () => {
    expect(categorize('PRESTAMO PERSONAL CUOTA 3/12').categoryId).toBe(catId('cuotas_deudas'));
  });
  it('las reglas del usuario ganan', () => {
    const r = categorize('KIOSCO COTO', [{ id: 'r1', pattern: 'kiosco coto', categoryId: catId('otros'), priority: 10 }]);
    expect(r.categoryId).toBe(catId('otros'));
    expect(r.source).toBe('usuario');
  });
  it('pagar el resumen de la tarjeta no es un gasto nuevo', () => {
    const r = categorize('PAGO TARJETA VISA');
    expect(r.kind).toBe('transf_interna');
    expect(r.categoryId).toBeNull();
  });
});

describe('CSV', () => {
  it('detecta delimitador y respeta comillas', () => {
    const text = 'Fecha;Descripción;Importe\n01/12/2026;"COTO; sucursal 4";-1.500,00\n';
    expect(detectDelimiter(text)).toBe(';');
    expect(parseCsv(text)[1]).toEqual(['01/12/2026', 'COTO; sucursal 4', '-1.500,00']);
  });
  it('decodifica Latin-1 cuando no es UTF-8 válido y quita BOM', () => {
    const latin1 = Uint8Array.from([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0x70, 0x63, 0x69, 0xf3, 0x6e]); // "Descripción"
    expect(decodeBytes(latin1)).toBe('Descripción');
    const utf8 = new TextEncoder().encode('﻿Descripción');
    expect(decodeBytes(utf8)).toBe('Descripción');
  });
  it('parseDate usa día/mes/año', () => {
    expect(parseDate('02/12/2026')).toBe('2026-12-02');
    expect(parseDate('2/12/26')).toBe('2026-12-02');
    expect(parseDate('2026-12-02 10:30:00')).toBe('2026-12-02');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('hola')).toBeNull();
  });

  const CSV = [
    'Resumen de cuenta;;;;',
    'Titular: Fulano;;;;',
    'Fecha;Descripción;Débito;Crédito;Saldo',
    '02/12/2026;COMPRA COTO CICLO 123;15.234,50;;100.000,00',
    '02/12/2026;CAFE MARTINEZ;1.800,00;;98.200,00',
    '02/12/2026;CAFE MARTINEZ;1.800,00;;96.400,00',
    '03/12/2026;SUELDO DICIEMBRE;;850.000,00;946.400,00',
    '04/12/2026;PAGO TARJETA VISA;120.000,00;;826.400,00',
    '31/02/2026;FECHA ROTA;10,00;;0,00',
  ].join('\n');

  it('encuentra el encabezado aunque haya líneas de título antes', () => {
    const rows = parseCsv(CSV);
    const m = detectMapping(rows)!;
    expect(m.headerRow).toBe(2);
    expect(m.debit).toBe(2);
    expect(m.credit).toBe(3);
  });

  it('arma la vista previa: gastos, ingresos, transferencias y errores', () => {
    const rows = parseCsv(CSV);
    const m = detectMapping(rows)!;
    const out = buildImport(rows, m, { signMode: 'negativo_es_gasto', defaultCurrency: 'ARS', accountId: 'acc1', existingHashes: new Set() });
    expect(out).toHaveLength(6);
    expect(out[0]).toMatchObject({ occurredOn: '2026-12-02', amountMinor: 1523450, kind: 'gasto', categoryId: catId('supermercado'), status: 'nuevo' });
    expect(out[3]).toMatchObject({ kind: 'ingreso', amountMinor: 85000000 });
    expect(out[4]).toMatchObject({ kind: 'transf_interna', categoryId: null });
    expect(out[5].status).toBe('error');
  });

  it('dos cafés iguales el mismo día NO son duplicados, pero re-importar el archivo sí', () => {
    const rows = parseCsv(CSV);
    const m = detectMapping(rows)!;
    const first = buildImport(rows, m, { signMode: 'negativo_es_gasto', defaultCurrency: 'ARS', accountId: 'acc1', existingHashes: new Set() });
    expect(first[1].dedupeHash).not.toBe(first[2].dedupeHash);
    expect(first.filter((r) => r.status === 'nuevo')).toHaveLength(5);
    const hashes = new Set(first.map((r) => r.dedupeHash!).filter(Boolean));
    const again = buildImport(rows, m, { signMode: 'negativo_es_gasto', defaultCurrency: 'ARS', accountId: 'acc1', existingHashes: hashes });
    expect(again.filter((r) => r.status === 'duplicado')).toHaveLength(5);
  });

  it('resumen de tarjeta con consumos en positivo: sugiere invertir el signo', () => {
    const card = ['Fecha;Detalle;Monto', '05/12/2026;MERCADOLIBRE;12.000,00', '06/12/2026;UBER;3.500,00'].map((l) => l).join('\n');
    const rows = parseCsv(card);
    const m = detectMapping(rows)!;
    expect(suggestSignMode(rows, m)).toBe('positivo_es_gasto');
    const out = buildImport(rows, m, { signMode: 'positivo_es_gasto', defaultCurrency: 'ARS', accountId: 'tc', existingHashes: new Set() });
    expect(out.every((r) => r.kind === 'gasto')).toBe(true);
    expect(out[0].amountMinor).toBe(1200000);
  });

  it('lee la moneda por fila', () => {
    const t = ['Fecha;Concepto;Importe;Moneda', '05/12/2026;AMAZON;-20,00;USD', '05/12/2026;COTO;-1.000,00;ARS'].join('\n');
    const rows = parseCsv(t);
    const out = buildImport(rows, detectMapping(rows)!, { signMode: 'negativo_es_gasto', defaultCurrency: 'ARS', accountId: 'a', existingHashes: new Set() });
    expect(out.map((r) => r.currency)).toEqual(['USD', 'ARS']);
  });
});

describe('presupuestos', () => {
  it('estados ok / cerca / pasado', () => {
    expect(budgetStatus(50000, 100000, 80).state).toBe('ok');
    expect(budgetStatus(80000, 100000, 80).state).toBe('cerca');
    expect(budgetStatus(100000, 100000, 80).state).toBe('cerca');
    const over = budgetStatus(130000, 100000, 80);
    expect(over.state).toBe('pasado');
    expect(over.overMinor).toBe(30000);
  });
  it('gasto del mes por categoría: ignora ingresos, transferencias, otros meses y USD sin cotización', () => {
    const txns = [
      tx({ id: '1', occurredOn: '2026-12-02', amountMinor: 1000, categoryId: catId('supermercado') }),
      tx({ id: '2', occurredOn: '2026-12-03', amountMinor: 500, categoryId: catId('supermercado') }),
      tx({ id: '3', occurredOn: '2026-12-03', amountMinor: 9999, kind: 'ingreso' }),
      tx({ id: '4', occurredOn: '2026-12-03', amountMinor: 9999, kind: 'transf_interna' }),
      tx({ id: '5', occurredOn: '2026-11-30', amountMinor: 7777, categoryId: catId('supermercado') }),
      tx({ id: '6', occurredOn: '2026-12-04', amountMinor: 20, currency: 'USD', categoryId: catId('compras') }),
      tx({ id: '7', occurredOn: '2026-12-04', amountMinor: 20, currency: 'USD', fxRate: '1000', categoryId: catId('compras') }),
    ];
    const s = spendByCategory(txns, '2026-12');
    expect(s.byCategory.get(catId('supermercado'))).toBe(1500);
    expect(s.byCategory.get(catId('compras'))).toBe(20000);
    expect(s.skippedNoFx).toBe(1);
    const o = budgetOverview([{ categoryId: catId('supermercado'), limitMinor: 1200, alertPct: 80 }], s);
    expect(o[0].state).toBe('pasado');
  });
});
