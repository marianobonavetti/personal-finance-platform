import type { ApplyPush, PullChanges } from '@pfp/application';
import { DomainError } from '@pfp/domain';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from './app-env.js';
import type { AuthGateway } from './auth/auth-gateway.js';
import { requireAuth } from './auth/require-auth.js';
import type { TokenVerifier } from './auth/token-verifier.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { syncRoutes } from './routes/sync.js';

export interface AppDependencies {
  readonly tokenVerifier: TokenVerifier;
  readonly authGateway: AuthGateway;
  readonly applyPush: ApplyPush;
  readonly pullChanges: PullChanges;
  readonly allowedOrigins: readonly string[];
  readonly version: string;
}

/**
 * Composition of the HTTP layer. Infrastructure is injected so tests can build the
 * app with fakes and the Worker entry point can wire the real adapters.
 */
export function createApp(deps: AppDependencies) {
  const app = new Hono<AppEnv>();

  app.use(
    '*',
    cors({
      origin: (origin) => (deps.allowedOrigins.includes(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      maxAge: 600,
    }),
  );

  app.route('/health', healthRoutes(deps.version));
  app.route('/v1/auth', authRoutes(deps.authGateway, deps.tokenVerifier));

  const v1 = new Hono<AppEnv>();
  v1.use('*', requireAuth(deps.tokenVerifier));
  v1.route('/me', meRoutes());
  v1.route('/sync', syncRoutes(deps.applyPush, deps.pullChanges));
  app.route('/v1', v1);

  app.notFound((c) => c.json({ error: { code: 'not_found' } }, 404));

  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return error.getResponse();
    }
    if (error instanceof DomainError) {
      return c.json({ error: { code: error.code, message: error.message } }, 400);
    }
    console.error('Unhandled error', error);
    return c.json({ error: { code: 'internal_error' } }, 500);
  });

  return app;
}
