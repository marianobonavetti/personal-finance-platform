/**
 * Local development entry point that needs no Supabase: data lives in memory and
 * any email signs in with the password "dev". Used by `pnpm dev:memory` only; the
 * production Worker (src/index.ts) never imports this file.
 */
import { MemorySyncStore } from '@pfp/adapters-memory';
import { ApplyPush, PullChanges } from '@pfp/application';
import { UserId } from '@pfp/domain';
import { createApp } from './app.js';
import { InvalidCredentialsError, type AuthGateway } from './auth/auth-gateway.js';
import { InvalidTokenError, type TokenVerifier } from './auth/token-verifier.js';

const DEV_PASSWORD = 'dev';
const TOKEN_PREFIX = 'dev-token:';

/** Same email, same user id, so several browsers share one account. */
async function userIdFor(email: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email)),
  );
  const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const devAuth: AuthGateway & TokenVerifier = {
  async signIn(email, password) {
    if (password !== DEV_PASSWORD) throw new InvalidCredentialsError();
    const id = await userIdFor(email);
    const token = `${TOKEN_PREFIX}${id}:${email}`;
    return {
      accessToken: token,
      refreshToken: token,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      user: { id, email },
    };
  },
  refresh(refreshToken) {
    const [, id = '', email = ''] = refreshToken.split(':');
    return Promise.resolve({
      accessToken: refreshToken,
      refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      user: { id, email },
    });
  },
  signOut: () => Promise.resolve(),
  verify(token) {
    if (!token.startsWith(TOKEN_PREFIX))
      return Promise.reject(new InvalidTokenError('not a dev token'));
    const [, id = '', email = ''] = token.split(':');
    return Promise.resolve({ id: UserId(id), email });
  },
};

const store = new MemorySyncStore();
const clock = { now: () => Date.now() };
const app = createApp({
  tokenVerifier: devAuth,
  authGateway: devAuth,
  applyPush: new ApplyPush(store, clock),
  pullChanges: new PullChanges(store),
  allowedOrigins: ['http://localhost:5173', 'http://localhost:4173'],
  version: 'dev-in-memory',
});

export default app;
