import * as SQLite from 'expo-sqlite';
import type { Db, Param } from './types';

const DB_NAME = 'plataclara.db';

class ExpoDb implements Db {
  constructor(private readonly inner: SQLite.SQLiteDatabase) {}

  exec(sql: string) {
    return this.inner.execAsync(sql);
  }
  async run(sql: string, params: Param[] = []) {
    const r = await this.inner.runAsync(sql, params);
    return { changes: r.changes };
  }
  all<T>(sql: string, params: Param[] = []) {
    return this.inner.getAllAsync<T>(sql, params);
  }
  get<T>(sql: string, params: Param[] = []) {
    return this.inner.getFirstAsync<T>(sql, params);
  }
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    let result!: T;
    await this.inner.withTransactionAsync(async () => {
      result = await fn();
    });
    return result;
  }
  close() {
    return this.inner.closeAsync();
  }
}

/**
 * Abre la base cifrada con SQLCipher. La clave (64 hex = 256 bits) sale del llavero seguro.
 * `PRAGMA key` tiene que ir ANTES de cualquier lectura del esquema.
 */
export async function openEncryptedDb(hexKey: string): Promise<ExpoDb & { close(): Promise<void> }> {
  if (!/^[0-9a-f]{64}$/.test(hexKey)) throw new Error('Clave de base inválida');
  const inner = await SQLite.openDatabaseAsync(DB_NAME);
  await inner.execAsync(`PRAGMA key = "x'${hexKey}'";`);
  // Si la clave es incorrecta (o la BD no está cifrada), esta lectura falla: no seguimos.
  await inner.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
  await inner.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return new ExpoDb(inner);
}

export async function deleteDatabaseFile(): Promise<void> {
  await SQLite.deleteDatabaseAsync(DB_NAME);
}
