import { createApp } from './app.js';
import { SupabaseJwtVerifier } from './auth/supabase-jwt-verifier.js';

/** Bindings configured in wrangler.jsonc (vars) and Cloudflare secrets. */
export interface Env {
  readonly SUPABASE_URL: string;
  /** Comma-separated list of origins allowed to call the API from a browser. */
  readonly ALLOWED_ORIGINS: string;
  readonly VERSION?: string;
}

let app: ReturnType<typeof createApp> | undefined;

/** Builds the app once per isolate so the JWKS cache survives across requests. */
function getApp(env: Env) {
  app ??= createApp({
    tokenVerifier: new SupabaseJwtVerifier(env.SUPABASE_URL),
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
