import { readFile, readdir } from 'node:fs/promises';
import { PGlite, type Transaction } from '@electric-sql/pglite';

const here = new URL('.', import.meta.url);
const migrationsDir = new URL('../migrations/', import.meta.url);

/** Fresh in-memory Postgres with the Supabase stubs and every migration applied. */
export async function createMigratedDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(await readFile(new URL('supabase-stubs.sql', here), 'utf8'));
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    await db.exec(await readFile(new URL(file, migrationsDir), 'utf8'));
  }
  return db;
}

/**
 * Runs `work` the way the BFF will: inside a transaction, as the `authenticated`
 * role, with the caller's JWT claims set so RLS policies see `auth.uid()`.
 */
export async function asUser<T>(
  db: PGlite,
  userId: string,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    await tx.exec('set local role authenticated');
    return work(tx);
  });
}
