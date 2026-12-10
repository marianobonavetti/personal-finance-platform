import {
  InProcessSyncApi,
  ManualClock,
  MemoryLocalStore,
  MemorySyncStore,
  UuidV7Generator,
} from '@pfp/adapters-memory';
import { UserId } from '@pfp/domain';
import { ApplyPush, Ledger, PullChanges, SyncEngine } from '../src/index.js';

export const alice = UserId('0193b9a0-0000-7000-8000-00000000000a');
export const bob = UserId('0193b9a0-0000-7000-8000-00000000000b');

/** A server plus any number of devices that sync with it in-process. */
export function createWorld() {
  const clock = new ManualClock();
  const ids = new UuidV7Generator(clock);
  const server = new MemorySyncStore();
  const applyPush = new ApplyPush(server, clock);
  const pullChanges = new PullChanges(server);

  function device(userId = alice, deviceClock = clock) {
    const store = new MemoryLocalStore();
    const api = new InProcessSyncApi(userId, applyPush, pullChanges);
    return {
      store,
      api,
      ledger: new Ledger(store, ids, deviceClock, userId),
      engine: new SyncEngine(store, api, deviceClock, ids, { pushBatchSize: 2, pullPageSize: 2 }),
    };
  }

  return { clock, ids, server, applyPush, pullChanges, device };
}
