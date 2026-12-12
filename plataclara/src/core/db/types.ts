export type Param = string | number | null;

/** Interfaz mínima de base de datos. La app usa expo-sqlite (cifrado); los tests usan node:sqlite. */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: Param[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: Param[]): Promise<T[]>;
  get<T>(sql: string, params?: Param[]): Promise<T | null>;
  /** Ejecuta `fn` en una transacción: si lanza, se revierte todo. No anidar. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}
