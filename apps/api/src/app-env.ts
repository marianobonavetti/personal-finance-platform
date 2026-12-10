import type { AuthenticatedUser } from './auth/token-verifier.js';

/** Hono typing for values that middleware attaches to the request context. */
export interface AppEnv {
  Variables: {
    user: AuthenticatedUser;
  };
}
