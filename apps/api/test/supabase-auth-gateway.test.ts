import { describe, expect, it, vi } from 'vitest';
import { AuthRateLimitedError, InvalidCredentialsError } from '../src/auth/auth-gateway.js';
import { SupabaseAuthGateway } from '../src/auth/supabase-auth-gateway.js';

const tokenBody = {
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 3600,
  expires_at: 1_800_000_000,
  token_type: 'bearer',
  user: { id: '0193b9a0-0000-7000-8000-000000000001', email: 'someone@example.com' },
};

function gatewayResponding(status: number, body: unknown = {}) {
  const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
  return {
    fetchFn,
    gateway: new SupabaseAuthGateway('https://ref.supabase.co/', 'sb_publishable_x', fetchFn),
  };
}

describe('SupabaseAuthGateway', () => {
  it('exchanges email and password for a session', async () => {
    const { gateway, fetchFn } = gatewayResponding(200, tokenBody);
    await expect(gateway.signIn('someone@example.com', 'secret')).resolves.toEqual({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 1_800_000_000,
      user: { id: tokenBody.user.id, email: 'someone@example.com' },
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://ref.supabase.co/auth/v1/token?grant_type=password');
    expect(init?.headers).toMatchObject({ apikey: 'sb_publishable_x' });
  });

  it('maps Supabase errors', async () => {
    await expect(gatewayResponding(400).gateway.signIn('a@b.c', 'x')).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    await expect(gatewayResponding(429).gateway.refresh('r')).rejects.toBeInstanceOf(
      AuthRateLimitedError,
    );
    await expect(gatewayResponding(500).gateway.refresh('r')).rejects.toThrow(/500/);
  });

  it('treats an already invalid session as signed out', async () => {
    await expect(gatewayResponding(401).gateway.signOut('old')).resolves.toBeUndefined();
  });
});
