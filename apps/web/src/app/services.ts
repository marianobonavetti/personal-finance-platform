import { SystemClock, UuidV7Generator } from '@pfp/adapters-memory';
import { Ledger, SyncEngine } from '@pfp/application';
import { UserId } from '@pfp/domain';
import { BffClient } from '../infrastructure/http/bff-client.js';
import { LocalStorageSessionStore } from '../infrastructure/http/session-store.js';
import { migrate } from '../infrastructure/sqlite/schema.js';
import { SqliteLocalStore } from '../infrastructure/sqlite/sqlite-local-store.js';
import { WorkerSqlDriver } from '../infrastructure/sqlite/worker-sql-driver.js';
import { config } from '../config.js';

/** Composition root of the web app. */
export function createBffClient(): BffClient {
  return new BffClient(config.apiUrl, new LocalStorageSessionStore());
}

export interface UserServices {
  readonly ledger: Ledger;
  readonly engine: SyncEngine;
  /** False when data only lives in memory (no OPFS support). */
  readonly persistent: boolean;
  close(): void;
}

/** Opens the user's own local database (one per user on a shared device). */
export async function openUserServices(userId: string, api: BffClient): Promise<UserServices> {
  const driver = await WorkerSqlDriver.open(`ledger-${userId}.sqlite3`);
  await migrate(driver);
  const store = new SqliteLocalStore(driver);
  const clock = new SystemClock();
  const ids = new UuidV7Generator(clock);
  return {
    ledger: new Ledger(store, ids, clock, UserId(userId)),
    engine: new SyncEngine(store, api, clock, ids),
    persistent: driver.persistent,
    close: () => {
      driver.close();
    },
  };
}
