import type { Category } from '@/core/types';

type Def = Omit<Category, 'id' | 'parentId'>;

/** Ids determinísticos `cat_<key>` para que las reglas del sistema no dependan de la BD. */
export const catId = (key: string) => `cat_${key}`;

export const DEFAULT_CATEGORIES: Def[] = [
  { key: 'vivienda', name: 'Vivienda', icon: 'home-outline', kind: 'gasto', isFixed: true, sort: 1 },
  { key: 'servicios', name: 'Servicios', icon: 'flash-outline', kind: 'gasto', isFixed: true, sort: 2 },
  { key: 'supermercado', name: 'Supermercado', icon: 'cart-outline', kind: 'gasto', isFixed: false, sort: 3 },
  { key: 'comida_afuera', name: 'Comida afuera y delivery', icon: 'restaurant-outline', kind: 'gasto', isFixed: false, sort: 4 },
  { key: 'transporte', name: 'Transporte y combustible', icon: 'bus-outline', kind: 'gasto', isFixed: false, sort: 5 },
  { key: 'salud', name: 'Salud', icon: 'medkit-outline', kind: 'gasto', isFixed: false, sort: 6 },
  { key: 'educacion', name: 'Educación', icon: 'school-outline', kind: 'gasto', isFixed: false, sort: 7 },
  { key: 'suscripciones', name: 'Suscripciones', icon: 'tv-outline', kind: 'gasto', isFixed: true, sort: 8 },
  { key: 'entretenimiento', name: 'Entretenimiento', icon: 'game-controller-outline', kind: 'gasto', isFixed: false, sort: 9 },
  { key: 'compras', name: 'Compras', icon: 'bag-handle-outline', kind: 'gasto', isFixed: false, sort: 10 },
  { key: 'mascotas', name: 'Mascotas', icon: 'paw-outline', kind: 'gasto', isFixed: false, sort: 11 },
  { key: 'impuestos_tasas', name: 'Impuestos y tasas', icon: 'receipt-outline', kind: 'gasto', isFixed: true, sort: 12 },
  { key: 'seguros', name: 'Seguros', icon: 'shield-checkmark-outline', kind: 'gasto', isFixed: true, sort: 13 },
  { key: 'cuotas_deudas', name: 'Cuotas y deudas', icon: 'card-outline', kind: 'gasto', isFixed: true, sort: 14 },
  { key: 'otros', name: 'Otros', icon: 'ellipsis-horizontal-circle-outline', kind: 'gasto', isFixed: false, sort: 99 },
  { key: 'sueldo', name: 'Sueldo', icon: 'cash-outline', kind: 'ingreso', isFixed: false, sort: 101 },
  { key: 'ingresos_extra', name: 'Ingresos extra', icon: 'briefcase-outline', kind: 'ingreso', isFixed: false, sort: 102 },
  { key: 'otros_ingresos', name: 'Otros ingresos', icon: 'add-circle-outline', kind: 'ingreso', isFixed: false, sort: 199 },
];

export function defaultCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c, id: catId(c.key), parentId: null }));
}
