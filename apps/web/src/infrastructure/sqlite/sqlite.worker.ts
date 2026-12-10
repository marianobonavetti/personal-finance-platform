/// <reference lib="webworker" />
import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm';
import type { SqlRow } from './sql-driver.js';
import type { WorkerRequest, WorkerResponse } from './worker-protocol.js';

/**
 * Owns the SQLite database inside a dedicated worker. The OPFS "SAH pool" VFS
 * persists data in the origin private file system and, unlike the plain OPFS VFS,
 * needs no cross-origin isolation headers.
 */
declare const self: DedicatedWorkerGlobalScope;

let db: Database | null = null;

async function open(name: string): Promise<boolean> {
  const sqlite3 = await sqlite3InitModule();
  try {
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'pfp' });
    db = new pool.OpfsSAHPoolDb(`/${name}`);
    return true;
  } catch (error) {
    // Without OPFS (very old browsers) keep working in memory; the UI warns.
    console.warn('OPFS unavailable, using an in-memory database', error);
    db = new sqlite3.oo1.DB(':memory:');
    return false;
  }
}

function requireDb(): Database {
  if (!db) throw new Error('Database not opened');
  return db;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  let response: WorkerResponse;
  try {
    if (request.type === 'open') {
      response = { id: request.id, ok: true, persistent: await open(request.name) };
    } else if (request.type === 'run') {
      requireDb().exec({ sql: request.sql, bind: [...request.params] });
      response = { id: request.id, ok: true };
    } else {
      const rows = requireDb().selectObjects(request.sql, [...request.params]) as SqlRow[];
      response = { id: request.id, ok: true, rows };
    }
  } catch (error) {
    response = {
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  self.postMessage(response);
};
