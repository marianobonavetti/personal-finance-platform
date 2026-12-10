import { UserId } from '@pfp/domain';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { InvalidTokenError, type AuthenticatedUser, type TokenVerifier } from './token-verifier.js';

const AUDIENCE = 'authenticated';

/**
 * Verifies Supabase Auth access tokens with the project's public signing keys
 * (asymmetric JWT signing keys, served as a JWKS). No shared secret is needed.
 */
export class SupabaseJwtVerifier implements TokenVerifier {
  private readonly issuer: string;
  private readonly keys: JWTVerifyGetKey;

  constructor(supabaseUrl: string, keys?: JWTVerifyGetKey) {
    const base = supabaseUrl.replace(/\/+$/, '');
    this.issuer = `${base}/auth/v1`;
    this.keys = keys ?? createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`));
  }

  async verify(token: string): Promise<AuthenticatedUser> {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.keys, {
        issuer: this.issuer,
        audience: AUDIENCE,
        requiredClaims: ['sub', 'exp'],
      }));
    } catch (error) {
      throw new InvalidTokenError(error instanceof Error ? error.message : 'verification failed', {
        cause: error,
      });
    }

    if (payload['role'] !== AUDIENCE) {
      throw new InvalidTokenError('token does not belong to a signed-in user');
    }
    try {
      return {
        id: UserId(payload.sub ?? ''),
        email: typeof payload['email'] === 'string' ? payload['email'] : null,
      };
    } catch (error) {
      throw new InvalidTokenError('subject is not a user id', { cause: error });
    }
  }
}
