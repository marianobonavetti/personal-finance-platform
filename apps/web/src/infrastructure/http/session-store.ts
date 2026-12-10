import { sessionSchema, type Session } from '@pfp/sync-protocol';

export interface SessionStore {
  load(): Session | null;
  save(session: Session): void;
  clear(): void;
}

const KEY = 'pfp.session';

/**
 * Keeps the session in localStorage so the app opens signed in and offline.
 * Tokens are short-lived and refreshed by the BFF; never store anything else here.
 */
export class LocalStorageSessionStore implements SessionStore {
  constructor(private readonly storage: Storage = localStorage) {}

  load(): Session | null {
    const raw = this.storage.getItem(KEY);
    if (!raw) return null;
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  }

  save(session: Session): void {
    this.storage.setItem(KEY, JSON.stringify(session));
  }

  clear(): void {
    this.storage.removeItem(KEY);
  }
}

export class MemorySessionStore implements SessionStore {
  private session: Session | null = null;

  load(): Session | null {
    return this.session;
  }

  save(session: Session): void {
    this.session = session;
  }

  clear(): void {
    this.session = null;
  }
}
