import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from '../app-env.js';
import { InvalidTokenError, type TokenVerifier } from './token-verifier.js';

const BEARER = /^Bearer\s+(\S+)$/i;

/** Rejects requests without a valid Supabase access token and exposes the user. */
export function requireAuth(verifier: TokenVerifier) {
  return defineMiddleware<AppEnv>(async (c, next) => {
    const token = BEARER.exec(c.req.header('Authorization') ?? '')?.[1];
    if (!token) {
      throw unauthorized('missing_token');
    }
    try {
      c.set('user', await verifier.verify(token));
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        throw unauthorized('invalid_token');
      }
      throw error;
    }
    await next();
  });
}

function unauthorized(code: string): HTTPException {
  return new HTTPException(401, {
    res: Response.json(
      { error: { code } },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    ),
  });
}
