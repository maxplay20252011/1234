import { createRequire } from 'node:module';
import type { Db, Param } from '@/core/db/types';

const require = createRequire(import.meta.url);

/** Adaptador de Db sobre node:sqlite (solo para tests: corre el mismo SQL y migraciones que la app). */
export function createNodeDb(): Db {
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  let inTx = false;
  const bind = (p?: Param[]) => (p ?? []) as Array<string | number | null>;
  return {
    async exec(sql) {
      sqlite.exec(sql);
    },
    async run(sql, params) {
      const r = sqlite.prepare(sql).run(...bind(params));
      return { changes: Number(r.changes) };
    },
    async all<T>(sql: string, params?: Param[]) {
      return sqlite.prepare(sql).all(...bind(params)) as T[];
    },
    async get<T>(sql: string, params?: Param[]) {
      return (sqlite.prepare(sql).get(...bind(params)) as T | undefined) ?? null;
    },
    async transaction<T>(fn: () => Promise<T>) {
      if (inTx) throw new Error('No se permiten transacciones anidadas');
      inTx = true;
      sqlite.exec('BEGIN');
      try {
        const r = await fn();
        sqlite.exec('COMMIT');
        return r;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      } finally {
        inTx = false;
      }
    },
  };
}
