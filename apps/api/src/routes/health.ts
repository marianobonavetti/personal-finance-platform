import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';

export function healthRoutes(version: string) {
  return new Hono<AppEnv>().get('/', (c) => c.json({ status: 'ok', version }));
}
