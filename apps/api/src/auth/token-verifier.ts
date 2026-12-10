import type { UserId } from '@pfp/domain';

/** The caller, as established by a verified access token. */
export interface AuthenticatedUser {
  readonly id: UserId;
  readonly email: string | null;
}

/** Port: turns a bearer token into a user, or rejects it. */
export interface TokenVerifier {
  verify(token: string): Promise<AuthenticatedUser>;
}

export class InvalidTokenError extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(`Invalid access token: ${reason}`, options);
    this.name = 'InvalidTokenError';
  }
}
