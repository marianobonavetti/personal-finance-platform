import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { SupabaseJwtVerifier } from '../src/auth/supabase-jwt-verifier.js';
import { InvalidTokenError } from '../src/auth/token-verifier.js';

const SUPABASE_URL = 'https://project.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const USER_ID = '0193b9a0-0000-7000-8000-000000000001';

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

let signingKey: PrivateKey;
let otherKey: PrivateKey;
let verifier: SupabaseJwtVerifier;

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  signingKey = pair.privateKey;
  otherKey = (await generateKeyPair('ES256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'key-1', alg: 'ES256' };
  verifier = new SupabaseJwtVerifier(`${SUPABASE_URL}/`, createLocalJWKSet({ keys: [jwk] }));
});

function sign(claims: JWTPayload, options: { key?: PrivateKey; expiresIn?: string } = {}) {
  return new SignJWT({
    iss: ISSUER,
    aud: 'authenticated',
    sub: USER_ID,
    role: 'authenticated',
    email: 'someone@example.com',
    ...claims,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'key-1' })
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? '5m')
    .sign(options.key ?? signingKey);
}

describe('SupabaseJwtVerifier', () => {
  it('accepts a valid access token', async () => {
    await expect(verifier.verify(await sign({}))).resolves.toEqual({
      id: USER_ID,
      email: 'someone@example.com',
    });
  });

  it.each([
    ['signed with another key', () => sign({}, { key: otherKey })],
    ['expired', () => sign({}, { expiresIn: '-1m' })],
    ['from another issuer', () => sign({ iss: 'https://other.supabase.co/auth/v1' })],
    ['for the anon role', () => sign({ role: 'anon' })],
    ['with a non-UUID subject', () => sign({ sub: 'service' })],
  ])('rejects a token %s', async (_, makeToken) => {
    await expect(verifier.verify(await makeToken())).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('rejects garbage', async () => {
    await expect(verifier.verify('not.a.jwt')).rejects.toBeInstanceOf(InvalidTokenError);
  });
});
