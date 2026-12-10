import type { SqlDriver } from './sql-driver.js';

/**
 * Local schema, versioned with `PRAGMA user_version`. Records are stored as JSON
 * (fields plus per-field versions) because the device only needs to replicate and
 * filter them; typed columns live on the server.
 */
const MIGRATIONS: readonly string[] = [
  `create table records (
     entity text not null,
     id text not null,
     fields text not null,
     versions text not null,
     primary key (entity, id)
   );
   create table outbox (
     seq integer primary key autoincrement,
     op_id text not null unique,
     entity text not null,
     id text not null,
     fields text not null,
     hlc text not null
   );
   create table meta (
     key text primary key,
     value text not null
   );`,
];

export async function migrate(driver: SqlDriver): Promise<void> {
  const [row] = await driver.all('pragma user_version');
  const current = Number(row?.['user_version'] ?? 0);
  for (let version = current; version < MIGRATIONS.length; version++) {
    await driver.run('begin');
    try {
      for (const statement of (MIGRATIONS[version] ?? '').split(';')) {
        if (statement.trim()) await driver.run(statement);
      }
      await driver.run(`pragma user_version = ${version + 1}`);
      await driver.run('commit');
    } catch (error) {
      await driver.run('rollback');
      throw error;
    }
  }
}
