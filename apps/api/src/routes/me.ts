import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';

export function meRoutes() {
  return new Hono<AppEnv>().get('/', (c) => {
    const user = c.get('user');
    return c.json({ id: user.id, email: user.email });
  });
}
