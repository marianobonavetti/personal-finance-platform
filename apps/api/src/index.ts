import { PerRequestPostgresSyncStore } from '@pfp/adapters-postgres';
import { ApplyPush, PullChanges } from '@pfp/application';
import { createApp } from './app.js';
import { SupabaseAuthGateway } from './auth/supabase-auth-gateway.js';
import { SupabaseJwtVerifier } from './auth/supabase-jwt-verifier.js';

/** Bindings configured in wrangler.jsonc (vars) and Cloudflare secrets. */
export interface Env {
  readonly SUPABASE_URL: string;
  /** Public "publishable" key (sb_publishable_...), safe to keep in vars. */
  readonly SUPABASE_PUBLISHABLE_KEY: string;
  /** Secret: Postgres connection string of the Supabase pooler (transaction mode). */
  readonly DATABASE_URL: string;
  /** Comma-separated list of origins allowed to call the API from a browser. */
  readonly ALLOWED_ORIGINS: string;
  readonly VERSION?: string;
}

let app: ReturnType<typeof createApp> | undefined;

/** Builds the app once per isolate so the JWKS cache survives across requests. */
function getApp(env: Env) {
  if (app) return app;
  const syncStore = new PerRequestPostgresSyncStore(env.DATABASE_URL);
  const clock = { now: () => Date.now() };
  const tokenVerifier = new SupabaseJwtVerifier(env.SUPABASE_URL);
  app = createApp({
    tokenVerifier,
    authGateway: new SupabaseAuthGateway(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    applyPush: new ApplyPush(syncStore, clock),
    pullChanges: new PullChanges(syncStore),
    allowedOrigins: env.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    version: env.VERSION ?? 'dev',
  });
  return app;
}

export default {
  fetch(request, env, ctx) {
    return getApp(env).fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
