import { ManualClock, MemorySyncStore } from '@pfp/adapters-memory';
import { ApplyPush, PullChanges } from '@pfp/application';
import { UserId } from '@pfp/domain';
import type { Session } from '@pfp/sync-protocol';
import { createApp } from '../src/app.js';
import { InvalidCredentialsError, type AuthGateway } from '../src/auth/auth-gateway.js';
import { InvalidTokenError, type TokenVerifier } from '../src/auth/token-verifier.js';

export const userId = UserId('0193b9a0-0000-7000-8000-000000000001');
export const otherUserId = UserId('0193b9a0-0000-7000-8000-000000000002');

export const session: Session = {
  accessToken: 'good-token',
  refreshToken: 'refresh-1',
  expiresAt: 1_800_000_000,
  user: { id: userId, email: 'someone@example.com' },
};

const verifier: TokenVerifier = {
  verify(token) {
    if (token === 'good-token')
      return Promise.resolve({ id: userId, email: 'someone@example.com' });
    if (token === 'other-token') return Promise.resolve({ id: otherUserId, email: null });
    return Promise.reject(new InvalidTokenError('unknown token'));
  },
};

export function createTestApp() {
  const signedOut: string[] = [];
  const gateway: AuthGateway = {
    signIn: (email, password) =>
      email === 'someone@example.com' && password === 'secret'
        ? Promise.resolve(session)
        : Promise.reject(new InvalidCredentialsError()),
    refresh: (token) =>
      token === 'refresh-1'
        ? Promise.resolve({ ...session, refreshToken: 'refresh-2' })
        : Promise.reject(new InvalidCredentialsError()),
    signOut: (token) => {
      signedOut.push(token);
      return Promise.resolve();
    },
  };
  const clock = new ManualClock();
  const store = new MemorySyncStore();
  const app = createApp({
    tokenVerifier: verifier,
    authGateway: gateway,
    applyPush: new ApplyPush(store, clock),
    pullChanges: new PullChanges(store),
    allowedOrigins: ['https://app.example.com'],
    version: 'test',
  });
  return { app, clock, signedOut };
}

export const auth = (token = 'good-token') => ({ Authorization: `Bearer ${token}` });
