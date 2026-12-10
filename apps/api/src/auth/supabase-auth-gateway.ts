import type { Session } from '@pfp/sync-protocol';
import { z } from 'zod';
import { AuthRateLimitedError, InvalidCredentialsError, type AuthGateway } from './auth-gateway.js';

const tokenResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_at: z.number().int().optional(),
  expires_in: z.number().int(),
  user: z.object({ id: z.string(), email: z.string().nullish() }),
});

/**
 * Talks to Supabase Auth (GoTrue) over HTTP on behalf of the web app, so the
 * browser never needs Supabase keys or URLs.
 */
export class SupabaseAuthGateway implements AuthGateway {
  private readonly authUrl: string;

  constructor(
    supabaseUrl: string,
    private readonly publishableKey: string,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {
    this.authUrl = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
  }

  signIn(email: string, password: string): Promise<Session> {
    return this.token('password', { email, password });
  }

  refresh(refreshToken: string): Promise<Session> {
    return this.token('refresh_token', { refresh_token: refreshToken });
  }

  async signOut(accessToken: string): Promise<void> {
    const response = await this.fetchFn(`${this.authUrl}/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: this.publishableKey, Authorization: `Bearer ${accessToken}` },
    });
    // An already invalid session is as good as signed out.
    if (!response.ok && response.status !== 401 && response.status !== 403) {
      throw new Error(`Supabase sign-out failed with ${response.status}`);
    }
  }

  private async token(grantType: string, body: Record<string, string>): Promise<Session> {
    const response = await this.fetchFn(`${this.authUrl}/token?grant_type=${grantType}`, {
      method: 'POST',
      headers: { apikey: this.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status === 429) throw new AuthRateLimitedError();
    if (response.status === 400 || response.status === 401) throw new InvalidCredentialsError();
    if (!response.ok) {
      throw new Error(`Supabase token request failed with ${response.status}`);
    }
    const data = tokenResponseSchema.parse(await response.json());
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: data.expires_at ?? Math.floor(Date.now() / 1000) + data.expires_in,
      user: { id: data.user.id, email: data.user.email ?? null },
    };
  }
}
