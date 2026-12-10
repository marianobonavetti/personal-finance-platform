import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { SqlDriver, SqlParam, SqlRow } from '../src/infrastructure/sqlite/sql-driver.js';

/** In-memory SQLite (same WASM build as the browser) for tests. */
export async function createMemoryDriver(): Promise<SqlDriver> {
  const sqlite3 = await sqlite3InitModule();
  const db = new sqlite3.oo1.DB(':memory:');
  return {
    run(sql: string, params: readonly SqlParam[] = []) {
      db.exec({ sql, bind: [...params] });
      return Promise.resolve();
    },
    all(sql: string, params: readonly SqlParam[] = []) {
      return Promise.resolve(db.selectObjects(sql, [...params]) as SqlRow[]);
    },
  };
}
