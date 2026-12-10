import type { SyncStore, SyncUnitOfWork } from '@pfp/application';
import type { UserId } from '@pfp/domain';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { PostgresSyncStore } from './postgres-sync-store.js';

/**
 * Opens a short-lived connection for each unit of work. Cloudflare Workers cannot
 * reuse sockets across requests, so pooling is left to Supabase's pooler (or
 * Hyperdrive) in front of the database.
 */
export class PerRequestPostgresSyncStore implements SyncStore {
  constructor(private readonly connectionString: string) {}

  async withUser<T>(userId: UserId, work: (uow: SyncUnitOfWork) => Promise<T>): Promise<T> {
    // prepare: false is required by transaction-mode poolers (Supavisor, Hyperdrive).
    const client = postgres(this.connectionString, { max: 1, prepare: false, fetch_types: false });
    try {
      return await new PostgresSyncStore(drizzle(client)).withUser(userId, work);
    } finally {
      await client.end({ timeout: 5 });
    }
  }
}
