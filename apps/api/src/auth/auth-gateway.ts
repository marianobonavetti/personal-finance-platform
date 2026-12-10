import type { Session } from '@pfp/sync-protocol';

/** Port: the identity provider that issues sessions (Supabase Auth). */
export interface AuthGateway {
  signIn(email: string, password: string): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
  signOut(accessToken: string): Promise<void>;
}

/** Wrong email/password or an expired/revoked refresh token. */
export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid credentials');
    this.name = 'InvalidCredentialsError';
  }
}

export class AuthRateLimitedError extends Error {
  constructor() {
    super('Too many authentication attempts');
    this.name = 'AuthRateLimitedError';
  }
}
