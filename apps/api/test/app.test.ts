import { UserId } from '@pfp/domain';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { InvalidTokenError, type TokenVerifier } from '../src/auth/token-verifier.js';

const userId = UserId('0193b9a0-0000-7000-8000-000000000001');

const fakeVerifier: TokenVerifier = {
  verify(token) {
    if (token === 'good-token') {
      return Promise.resolve({ id: userId, email: 'someone@example.com' });
    }
    return Promise.reject(new InvalidTokenError('unknown token'));
  },
};

const app = createApp({
  tokenVerifier: fakeVerifier,
  allowedOrigins: ['https://app.example.com'],
  version: 'test',
});

describe('API', () => {
  it('reports health without authentication', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', version: 'test' });
  });

  it('rejects /v1 requests without a token', async () => {
    const res = await app.request('/v1/me');
    expect(res.status).toBe(401);
    expect(res.headers.get('WWW-Authenticate')).toBe('Bearer');
    expect(await res.json()).toEqual({ error: { code: 'missing_token' } });
  });

  it('rejects /v1 requests with an invalid token', async () => {
    const res = await app.request('/v1/me', { headers: { Authorization: 'Bearer nope' } });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'invalid_token' } });
  });

  it('returns the authenticated user', async () => {
    const res = await app.request('/v1/me', { headers: { Authorization: 'Bearer good-token' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: userId, email: 'someone@example.com' });
  });

  it('answers unknown routes with a JSON 404', async () => {
    const res = await app.request('/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found' } });
  });

  it('allows CORS only for configured origins', async () => {
    const preflight = (origin: string) =>
      app.request('/v1/me', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
      });
    const allowed = await preflight('https://app.example.com');
    const denied = await preflight('https://evil.example.com');
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example.com');
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
