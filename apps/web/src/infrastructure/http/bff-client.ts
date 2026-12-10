import type { PullResult, PushResult, SyncApi } from '@pfp/application';
import type { Change } from '@pfp/domain';
import {
  errorResponseSchema,
  pullResponseSchema,
  pushResponseSchema,
  sessionSchema,
  type Session,
} from '@pfp/sync-protocol';
import type { z } from 'zod';
import type { SessionStore } from './session-store.js';

/** Refresh this many seconds before the access token expires. */
const REFRESH_MARGIN_S = 60;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? `Request failed with ${status} (${code})`);
    this.name = 'ApiError';
  }
}

/** The session can no longer be refreshed: the user must sign in again. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Session expired');
    this.name = 'SessionExpiredError';
  }
}

/**
 * HTTP client for the BFF, the only backend the web app talks to. Handles access
 * token refresh transparently and implements the SyncApi port for the engine.
 */
export class BffClient implements SyncApi {
  private readonly baseUrl: string;
  private refreshing: Promise<Session> | null = null;
  private readonly listeners = new Set<(session: Session | null) => void>();

  constructor(
    baseUrl: string,
    private readonly sessions: SessionStore,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
    private readonly nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  get session(): Session | null {
    return this.sessions.load();
  }

  onSessionChange(listener: (session: Session | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async health(signal?: AbortSignal): Promise<{ status: string; version: string }> {
    const response = await this.fetchFn(`${this.baseUrl}/health`, signal ? { signal } : {});
    if (!response.ok) throw await toApiError(response);
    return (await response.json()) as { status: string; version: string };
  }

  async signIn(email: string, password: string): Promise<Session> {
    const session = await this.postJson('/v1/auth/sign-in', { email, password }, sessionSchema);
    this.setSession(session);
    return session;
  }

  async signOut(): Promise<void> {
    const session = this.sessions.load();
    this.setSession(null);
    if (!session) return;
    // Best effort: the local session is already gone even if this fails.
    await this.fetchFn(`${this.baseUrl}/v1/auth/sign-out`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.accessToken}` },
    }).catch(() => undefined);
  }

  push(changes: readonly Change[]): Promise<PushResult> {
    return this.authorized('/v1/sync/push', pushResponseSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes }),
    });
  }

  pull(cursor: number, limit: number): Promise<PullResult> {
    const query = new URLSearchParams({ cursor: String(cursor), limit: String(limit) });
    return this.authorized(`/v1/sync/pull?${query.toString()}`, pullResponseSchema);
  }

  private async authorized<T extends z.ZodType>(
    path: string,
    schema: T,
    init: RequestInit = {},
  ): Promise<z.infer<T>> {
    let session = await this.validSession();
    let response = await this.send(path, init, session.accessToken);
    if (response.status === 401) {
      session = await this.refresh(session);
      response = await this.send(path, init, session.accessToken);
    }
    if (!response.ok) throw await toApiError(response);
    return schema.parse(await response.json());
  }

  private send(path: string, init: RequestInit, accessToken: string): Promise<Response> {
    return this.fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string>),
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }

  private async validSession(): Promise<Session> {
    const session = this.sessions.load();
    if (!session) throw new SessionExpiredError();
    return session.expiresAt - REFRESH_MARGIN_S > this.nowSeconds()
      ? session
      : this.refresh(session);
  }

  /** Single flight: concurrent callers share one refresh request. */
  private refresh(session: Session): Promise<Session> {
    this.refreshing ??= this.postJson(
      '/v1/auth/refresh',
      { refreshToken: session.refreshToken },
      sessionSchema,
    )
      .then((fresh) => {
        this.setSession(fresh);
        return fresh;
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          this.setSession(null);
          throw new SessionExpiredError();
        }
        throw error;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async postJson<T extends z.ZodType>(
    path: string,
    body: unknown,
    schema: T,
  ): Promise<z.infer<T>> {
    const response = await this.fetchFn(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await toApiError(response);
    return schema.parse(await response.json());
  }

  private setSession(session: Session | null): void {
    if (session) this.sessions.save(session);
    else this.sessions.clear();
    for (const listener of this.listeners) listener(session);
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = errorResponseSchema.safeParse(body);
  return parsed.success
    ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message)
    : new ApiError(response.status, 'http_error');
}
