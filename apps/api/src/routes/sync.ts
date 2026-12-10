import type { ApplyPush, PullChanges } from '@pfp/application';
import { pullQuerySchema, pushRequestSchema } from '@pfp/sync-protocol';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../app-env.js';
import { parseOrBadRequest, readJson } from '../http/validation.js';

const MAX_PUSH_BYTES = 1024 * 1024;

export function syncRoutes(applyPush: ApplyPush, pullChanges: PullChanges) {
  return new Hono<AppEnv>()
    .post('/push', bodyLimit({ maxSize: MAX_PUSH_BYTES }), async (c) => {
      const { changes } = parseOrBadRequest(pushRequestSchema, await readJson(c.req.raw));
      return c.json(await applyPush.execute(c.get('user').id, changes));
    })
    .get('/pull', async (c) => {
      const { cursor, limit } = parseOrBadRequest(pullQuerySchema, c.req.query());
      return c.json(await pullChanges.execute(c.get('user').id, cursor, limit));
    });
}
