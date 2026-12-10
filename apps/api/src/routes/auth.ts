import { refreshRequestSchema, signInRequestSchema } from '@pfp/sync-protocol';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../app-env.js';
import {
  AuthRateLimitedError,
  InvalidCredentialsError,
  type AuthGateway,
} from '../auth/auth-gateway.js';
import { requireAuth } from '../auth/require-auth.js';
import type { TokenVerifier } from '../auth/token-verifier.js';
import { parseOrBadRequest, readJson } from '../http/validation.js';

export function authRoutes(gateway: AuthGateway, verifier: TokenVerifier) {
  return new Hono<AppEnv>()
    .post('/sign-in', async (c) => {
      const { email, password } = parseOrBadRequest(signInRequestSchema, await readJson(c.req.raw));
      return c.json(await withAuthErrors(() => gateway.signIn(email, password)));
    })
    .post('/refresh', async (c) => {
      const { refreshToken } = parseOrBadRequest(refreshRequestSchema, await readJson(c.req.raw));
      return c.json(await withAuthErrors(() => gateway.refresh(refreshToken)));
    })
    .post('/sign-out', requireAuth(verifier), async (c) => {
      const token = (c.req.header('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      await gateway.signOut(token);
      return c.body(null, 204);
    });
}

async function withAuthErrors<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof InvalidCredentialsError) {
      throw jsonError(401, 'invalid_credentials');
    }
    if (error instanceof AuthRateLimitedError) {
      throw jsonError(429, 'rate_limited');
    }
    throw error;
  }
}

function jsonError(status: 401 | 429, code: string): HTTPException {
  return new HTTPException(status, {
    res: Response.json({ error: { code } }, { status }),
  });
}
