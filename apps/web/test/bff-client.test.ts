import type { Session } from '@pfp/sync-protocol';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, BffClient, SessionExpiredError } from '../src/infrastructure/http/bff-client.js';
import { MemorySessionStore } from '../src/infrastructure/http/session-store.js';

const NOW = 1_800_000_000;
const user = { id: '0193b9a0-0000-7000-8000-00000000000a', email: 'a@b.c' };
const session = (n: number, expiresAt = NOW + 3600): Session => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  expiresAt,
  user,
});
const emptyPull = { records: [], cursor: 0, hasMore: false };

type Handler = (url: string, init: RequestInit | undefined) => Response;

function setup(handler: Handler, initial: Session | null = session(1)) {
  const sessions = new MemorySessionStore();
  if (initial) sessions.save(initial);
  const fetchFn = vi.fn<typeof fetch>((input, init) =>
    Promise.resolve(handler(input as string, init)),
  );
  return {
    sessions,
    fetchFn,
    client: new BffClient('https://api.test', sessions, fetchFn, () => NOW),
  };
}

const bearer = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.['Authorization'];

describe('BffClient', () => {
  it('signs in and stores the session', async () => {
    const { client, sessions } = setup(() => Response.json(session(1)), null);
    const listener = vi.fn();
    client.onSessionChange(listener);
    await client.signIn('a@b.c', 'secret');
    expect(sessions.load()).toEqual(session(1));
    expect(listener).toHaveBeenCalledWith(session(1));
  });

  it('surfaces API error codes', async () => {
    const { client } = setup(
      () => Response.json({ error: { code: 'invalid_credentials' } }, { status: 401 }),
      null,
    );
    await expect(client.signIn('a@b.c', 'x')).rejects.toEqual(
      expect.objectContaining({ status: 401, code: 'invalid_credentials' }),
    );
  });

  it('sends the access token and parses pull responses', async () => {
    const { client, fetchFn } = setup(() => Response.json(emptyPull));
    await expect(client.pull(0, 100)).resolves.toEqual(emptyPull);
    expect(bearer(fetchFn.mock.calls[0]?.[1])).toBe('Bearer access-1');
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://api.test/v1/sync/pull?cursor=0&limit=100');
  });

  it('refreshes an expiring token before calling, once for concurrent calls', async () => {
    const { client, fetchFn, sessions } = setup(
      (url, init) => {
        if (url.endsWith('/v1/auth/refresh')) return Response.json(session(2));
        return bearer(init) === 'Bearer access-2'
          ? Response.json(emptyPull)
          : Response.json({ error: { code: 'invalid_token' } }, { status: 401 });
      },
      session(1, NOW + 10),
    );

    await Promise.all([client.pull(0, 1), client.pull(0, 1)]);
    const refreshes = fetchFn.mock.calls.filter(([url]) => (url as string).endsWith('/refresh'));
    expect(refreshes).toHaveLength(1);
    expect(sessions.load()?.accessToken).toBe('access-2');
  });

  it('retries once after a 401 with a refreshed token', async () => {
    const { client } = setup((url, init) => {
      if (url.endsWith('/v1/auth/refresh')) return Response.json(session(2));
      return bearer(init) === 'Bearer access-2'
        ? Response.json(emptyPull)
        : Response.json({ error: { code: 'invalid_token' } }, { status: 401 });
    });
    await expect(client.pull(0, 1)).resolves.toEqual(emptyPull);
  });

  it('signs out locally when the refresh token is rejected', async () => {
    const { client, sessions } = setup(
      () => Response.json({ error: { code: 'invalid_credentials' } }, { status: 401 }),
      session(1, NOW),
    );
    await expect(client.pull(0, 1)).rejects.toBeInstanceOf(SessionExpiredError);
    expect(sessions.load()).toBeNull();
  });

  it('does not sign out on server errors', async () => {
    const { client, sessions } = setup(() => Response.json({}, { status: 503 }));
    await expect(client.pull(0, 1)).rejects.toBeInstanceOf(ApiError);
    expect(sessions.load()).not.toBeNull();
  });
});
