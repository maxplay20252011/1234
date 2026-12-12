import { hashString, normalizeText } from '@/core/ids';
import { parseAmount, type Currency } from '@/core/money';
import { isValidISO, toISO } from '@/core/dates';
import type { TxnKind } from '@/core/types';
import { categorize, type UserRule } from './categorizer';

/* ------------------------------------------------------------------ */
/* Decodificación: los CSV de bancos suelen venir en Latin-1, no UTF-8 */
/* ------------------------------------------------------------------ */

function decodeUtf8Strict(bytes: Uint8Array): string | null {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
      i += 1;
      continue;
    }
    let need = 0;
    let cp = 0;
    if (b >= 0xc2 && b <= 0xdf) {
      need = 1;
      cp = b & 0x1f;
    } else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      cp = b & 0x0f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      cp = b & 0x07;
    } else return null;
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    if (cp > 0x10ffff) return null;
    out += String.fromCodePoint(cp);
    i += need + 1;
  }
  return out;
}

/** UTF-8 si es válido; si no, Latin-1 (lo habitual en exportaciones bancarias). Quita BOM. */
export function decodeBytes(bytes: Uint8Array): string {
  let text = decodeUtf8Strict(bytes);
  if (text === null) {
    text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/* ------------------------------ Parser ------------------------------ */

export function detectDelimiter(text: string): string {
  const candidates = [';', ',', '\t', '|'];
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ',';
  let bestScore = -1;
  for (const d of candidates) {
    const counts = lines.map((l) => {
      let n = 0;
      let inQ = false;
      for (const ch of l) {
        if (ch === '"') inQ = !inQ;
        else if (ch === d && !inQ) n++;
      }
      return n;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (!nonZero.length) continue;
    const score = nonZero.length * 100 + Math.min(...nonZero);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function parseCsv(text: string, delimiter?: string): string[][] {
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

/* ------------------------------- Fechas ------------------------------ */

export function parseDate(input: string): string | null {
  const s = input.trim().split(/[ T]/)[0];
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) {
    const iso = toISO(+m[1], +m[2], +m[3]);
    return isValidISO(iso) ? iso : null;
  }
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const iso = toISO(year, +m[2], +m[1]); // formato argentino: día/mes/año
    return isValidISO(iso) ? iso : null;
  }
  return null;
}

/* ------------------------------ Mapeo ------------------------------- */

export interface ColumnMapping {
  headerRow: number;
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  currency: number | null;
}

const SYN = {
  date: ['fecha', 'fecha operacion', 'fecha movimiento', 'fecha mov', 'fecha valor', 'date', 'fecha de consumo', 'fecha consumo'],
  description: ['descripcion', 'concepto', 'detalle', 'movimiento', 'referencia', 'description', 'comercio', 'leyenda', 'establecimiento'],
  amount: ['importe', 'monto', 'amount', 'valor', 'importe en pesos', 'importe pesos'],
  debit: ['debito', 'debitos', 'debe', 'egreso', 'egresos', 'retiro', 'retiros'],
  credit: ['credito', 'creditos', 'haber', 'ingreso', 'ingresos', 'deposito', 'depositos'],
  currency: ['moneda', 'divisa', 'currency'],
};

function findCol(headers: string[], synonyms: string[]): number | null {
  const norm = headers.map(normalizeText);
  for (const s of synonyms) {
    const i = norm.indexOf(s);
    if (i >= 0) return i;
  }
  for (const s of synonyms) {
    const i = norm.findIndex((h) => h.startsWith(s));
    if (i >= 0) return i;
  }
  return null;
}

/** Busca la fila de encabezado (puede haber líneas de título antes) y propone el mapeo. */
export function detectMapping(rows: string[][]): ColumnMapping | null {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const headers = rows[r];
    const date = findCol(headers, SYN.date);
    const description = findCol(headers, SYN.description);
    const amount = findCol(headers, SYN.amount);
    const debit = findCol(headers, SYN.debit);
    const credit = findCol(headers, SYN.credit);
    if (date !== null && description !== null && (amount !== null || debit !== null || credit !== null)) {
      return { headerRow: r, date, description, amount, debit, credit, currency: findCol(headers, SYN.currency) };
    }
  }
  return null;
}

export type SignMode = 'negativo_es_gasto' | 'positivo_es_gasto';

/** Resúmenes de tarjeta suelen listar los consumos en positivo: si no hay negativos, lo sugerimos. */
export function suggestSignMode(rows: string[][], mapping: ColumnMapping): SignMode {
  if (mapping.amount === null) return 'negativo_es_gasto';
  let pos = 0;
  let neg = 0;
  for (const r of rows.slice(mapping.headerRow + 1)) {
    const v = parseAmount(r[mapping.amount] ?? '');
    if (v === null || v === 0) continue;
    if (v > 0) pos++;
    else neg++;
  }
  return neg === 0 && pos > 0 ? 'positivo_es_gasto' : 'negativo_es_gasto';
}

/* ------------------------- Vista previa de importación ------------------------- */

export interface ImportRow {
  rowNumber: number;
  occurredOn: string | null;
  description: string;
  amountMinor: number;
  currency: Currency;
  kind: TxnKind;
  categoryId: string | null;
  dedupeHash: string | null;
  status: 'nuevo' | 'duplicado' | 'error';
  error?: string;
}

export interface BuildImportOptions {
  signMode: SignMode;
  defaultCurrency: Currency;
  accountId: string;
  existingHashes: ReadonlySet<string>;
  userRules?: UserRule[];
}

function readCurrency(raw: string | undefined, fallback: Currency): Currency {
  const t = normalizeText(raw ?? '');
  if (/(^| )(usd|dolares|dolar|us)( |$)/.test(t) || t === 'u$s') return 'USD';
  if (/(^| )(ars|pesos|peso)( |$)/.test(t) || t === '$') return 'ARS';
  return fallback;
}

export function buildImport(rows: string[][], mapping: ColumnMapping, opts: BuildImportOptions): ImportRow[] {
  const out: ImportRow[] = [];
  const seen = new Map<string, number>();

  for (let i = mapping.headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    const rowNumber = i + 1;
    const description = (r[mapping.description] ?? '').trim();
    const dateRaw = r[mapping.date] ?? '';
    const occurredOn = parseDate(dateRaw);

    let signed: number | null = null;
    if (mapping.debit !== null || mapping.credit !== null) {
      const d = mapping.debit !== null ? parseAmount(r[mapping.debit] ?? '') : null;
      const c = mapping.credit !== null ? parseAmount(r[mapping.credit] ?? '') : null;
      if (d && d !== 0) signed = -Math.abs(d);
      else if (c && c !== 0) signed = Math.abs(c);
      else if (mapping.amount !== null) signed = parseAmount(r[mapping.amount] ?? '');
    } else if (mapping.amount !== null) {
      const v = parseAmount(r[mapping.amount] ?? '');
      signed = v === null ? null : opts.signMode === 'positivo_es_gasto' ? -v : v;
    }

    const base = { rowNumber, description, currency: readCurrency(mapping.currency !== null ? r[mapping.currency] : undefined, opts.defaultCurrency) };

    if (!occurredOn || signed === null || signed === 0 || !description) {
      const error = !occurredOn ? `Fecha no válida: "${dateRaw}"` : !description ? 'Sin descripción' : 'Monto no válido o en cero';
      out.push({ ...base, occurredOn, amountMinor: 0, kind: 'gasto', categoryId: null, dedupeHash: null, status: 'error', error });
      continue;
    }

    const kind: TxnKind = signed < 0 ? 'gasto' : 'ingreso';
    const cat = categorize(description, opts.userRules ?? []);
    const finalKind: TxnKind = cat.kind ?? kind;

    // Dedupe: misma cuenta+fecha+monto+texto; la n-ésima repetición dentro del archivo es distinta
    // (dos cafés iguales el mismo día no son duplicados), pero re-importar el archivo sí lo es.
    const baseKey = `${opts.accountId}|${occurredOn}|${signed}|${normalizeText(description)}`;
    const n = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, n);
    const hash = hashString(`${baseKey}#${n}`);

    out.push({
      ...base,
      occurredOn,
      amountMinor: Math.abs(signed),
      kind: finalKind,
      categoryId: finalKind === 'transf_interna' ? null : cat.categoryId,
      dedupeHash: hash,
      status: opts.existingHashes.has(hash) ? 'duplicado' : 'nuevo',
    });
  }
  return out;
}
