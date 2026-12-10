import { serializeHlc } from '@pfp/domain';
import { describe, expect, it } from 'vitest';
import { auth, createTestApp } from './test-app.js';

const account = (hlc: string) => ({
  opId: '0193b9a0-0000-7000-8000-0000000000f1',
  entity: 'account',
  id: '0193b9a0-0000-7000-8000-0000000000a1',
  fields: { name: 'Efectivo', type: 'CASH', currency: 'ARS', archived: false, deleted: false },
  hlc,
});

describe('sync routes', () => {
  it('pushes changes and pulls them back for the same user only', async () => {
    const { app, clock } = createTestApp();
    const hlc = serializeHlc({ wallTime: clock.now(), counter: 0, nodeId: 'phone' });

    const push = await app.request('/v1/sync/push', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: [account(hlc)] }),
    });
    expect(push.status).toBe(200);
    expect(await push.json()).toEqual({
      results: [{ opId: '0193b9a0-0000-7000-8000-0000000000f1', status: 'applied' }],
    });

    const pull = await app.request('/v1/sync/pull?cursor=0', { headers: auth() });
    expect(await pull.json()).toMatchObject({
      records: [{ entity: 'account', fields: { name: 'Efectivo' } }],
      hasMore: false,
    });

    const other = await app.request('/v1/sync/pull', { headers: auth('other-token') });
    expect(await other.json()).toMatchObject({ records: [], cursor: 0 });
  });

  it('validates the push body and the pull query', async () => {
    const { app } = createTestApp();
    const badPush = await app.request('/v1/sync/push', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: [account('yesterday')] }),
    });
    expect(badPush.status).toBe(400);

    const badPull = await app.request('/v1/sync/pull?limit=99999', { headers: auth() });
    expect(badPull.status).toBe(400);
  });

  it('requires authentication', async () => {
    const { app } = createTestApp();
    expect((await app.request('/v1/sync/pull')).status).toBe(401);
  });
});
