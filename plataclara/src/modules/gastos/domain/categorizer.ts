import { normalizeText } from '@/core/ids';
import type { TxnKind } from '@/core/types';
import { catId } from './defaultCategories';

export interface UserRule {
  id: string;
  /** Texto ya normalizado (ver normalizeText). */
  pattern: string;
  categoryId: string;
  priority: number;
}

export interface CategorizeResult {
  categoryId: string | null;
  /** Si la regla además indica que no es un gasto real (ej. pago de tarjeta). */
  kind?: TxnKind;
  source: 'usuario' | 'sistema' | null;
  matched?: string;
}

/**
 * Reglas del sistema: palabras completas (ya normalizadas) -> categoría.
 * Son heurísticas genéricas de texto, NO datos oficiales. El usuario las corrige
 * y sus correcciones tienen prioridad (ver UserRule).
 */
const SYSTEM_RULES: Array<{ key: string; patterns: string[] }> = [
  { key: 'supermercado', patterns: ['carrefour', 'coto', 'jumbo', 'disco', 'dia', 'changomas', 'chango mas', 'vea', 'la anonima', 'walmart', 'supermercado', 'mayorista', 'makro', 'diarco', 'verduleria', 'carniceria', 'almacen'] },
  { key: 'comida_afuera', patterns: ['rappi', 'pedidosya', 'pedidos ya', 'mcdonald', 'mcdonalds', 'burger king', 'starbucks', 'cafe', 'restaurante', 'resto', 'pizzeria', 'heladeria', 'parrilla', 'mostaza', 'havanna', 'delivery'] },
  { key: 'transporte', patterns: ['uber', 'cabify', 'sube', 'didi', 'ypf', 'shell', 'axion', 'puma', 'combustible', 'nafta', 'peaje', 'autopista', 'estacionamiento', 'subte', 'colectivo'] },
  { key: 'salud', patterns: ['farmacity', 'farmacia', 'osde', 'swiss medical', 'galeno', 'medicus', 'hospital', 'clinica', 'laboratorio', 'odontologia', 'dentista', 'prepaga'] },
  { key: 'cuotas_deudas', patterns: ['prestamo', 'credito personal', 'cuota prestamo'] },
  { key: 'servicios', patterns: ['edenor', 'edesur', 'metrogas', 'camuzzi', 'aysa', 'personal', 'claro', 'movistar', 'telecentro', 'fibertel', 'flow', 'telecom', 'iplan', 'internet', 'luz', 'gas natural'] },
  { key: 'suscripciones', patterns: ['netflix', 'spotify', 'disney', 'hbo', 'hbo max', 'prime video', 'amazon prime', 'youtube premium', 'apple', 'icloud', 'google one', 'chatgpt', 'openai', 'paramount', 'deezer', 'crunchyroll', 'tidal'] },
  { key: 'vivienda', patterns: ['alquiler', 'expensas', 'consorcio'] },
  { key: 'educacion', patterns: ['universidad', 'colegio', 'udemy', 'coursera', 'curso', 'instituto'] },
  { key: 'entretenimiento', patterns: ['cine', 'cinemark', 'hoyts', 'teatro', 'steam', 'playstation', 'xbox', 'nintendo', 'ticketek', 'allaccess', 'eventbrite'] },
  { key: 'compras', patterns: ['mercadolibre', 'mercado libre', 'amazon', 'shein', 'temu', 'falabella', 'garbarino', 'fravega', 'musimundo', 'cetrogar', 'zara'] },
  { key: 'impuestos_tasas', patterns: ['arca', 'afip', 'monotributo', 'abl', 'inmobiliario', 'patente', 'rentas', 'municipalidad', 'arba', 'agip'] },
  { key: 'seguros', patterns: ['seguro', 'seguros', 'sancor', 'zurich', 'allianz', 'mapfre', 'federacion patronal'] },
  { key: 'mascotas', patterns: ['veterinaria', 'petshop', 'pet shop'] },
  { key: 'sueldo', patterns: ['sueldo', 'haberes', 'remuneracion', 'liquidacion'] },
  { key: 'ingresos_extra', patterns: ['honorarios', 'cobro factura'] },
];

/** Movimientos que suelen duplicar gastos (pagar el resumen de la tarjeta, mover plata propia). */
const INTERNAL_PATTERNS = ['transferencia propia', 'entre cuentas propias', 'pago tarjeta', 'pago de tarjeta', 'pago resumen', 'resumen tarjeta', 'pago visa', 'pago master', 'pago mastercard'];

export function containsWords(normalizedText: string, normalizedPattern: string): boolean {
  if (!normalizedPattern) return false;
  return ` ${normalizedText} `.includes(` ${normalizedPattern} `);
}

export function categorize(description: string, userRules: UserRule[] = []): CategorizeResult {
  const text = normalizeText(description);
  if (!text) return { categoryId: null, source: null };

  const sortedUser = [...userRules].sort((a, b) => b.priority - a.priority);
  for (const r of sortedUser) {
    if (containsWords(text, r.pattern)) return { categoryId: r.categoryId, source: 'usuario', matched: r.pattern };
  }

  for (const p of INTERNAL_PATTERNS) {
    if (containsWords(text, p)) return { categoryId: null, kind: 'transf_interna', source: 'sistema', matched: p };
  }

  for (const rule of SYSTEM_RULES) {
    for (const p of rule.patterns) {
      if (containsWords(text, p)) return { categoryId: catId(rule.key), source: 'sistema', matched: p };
    }
  }
  return { categoryId: null, source: null };
}
