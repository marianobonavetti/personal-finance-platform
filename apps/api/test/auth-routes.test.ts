import { describe, expect, it } from 'vitest';
import { auth, createTestApp, session } from './test-app.js';

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  createTestApp().app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

describe('auth routes', () => {
  it('signs in with email and password', async () => {
    const res = await post('/v1/auth/sign-in', {
      email: 'someone@example.com',
      password: 'secret',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(session);
  });

  it('answers 401 on wrong credentials and 400 on malformed input', async () => {
    const wrong = await post('/v1/auth/sign-in', { email: 'someone@example.com', password: 'x' });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: { code: 'invalid_credentials' } });

    const malformed = await post('/v1/auth/sign-in', { email: 'nope' });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: 'invalid_request' } });
  });

  it('refreshes a session', async () => {
    const res = await post('/v1/auth/refresh', { refreshToken: 'refresh-1' });
    expect(await res.json()).toMatchObject({ refreshToken: 'refresh-2' });
  });

  it('signs out only with a valid access token', async () => {
    const { app, signedOut } = createTestApp();
    expect((await app.request('/v1/auth/sign-out', { method: 'POST' })).status).toBe(401);
    const res = await app.request('/v1/auth/sign-out', { method: 'POST', headers: auth() });
    expect(res.status).toBe(204);
    expect(signedOut).toEqual(['good-token']);
  });
});
