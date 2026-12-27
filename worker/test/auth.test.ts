import { env } from 'cloudflare:workers';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, origin, signIn } from './helpers.ts';

let keys: CryptoKeyPair;
let otherKeys: CryptoKeyPair;
let jwks: unknown;
beforeAll(async () => {
  keys = await generateKeyPair('RS256') as CryptoKeyPair;
  otherKeys = await generateKeyPair('RS256') as CryptoKeyPair;
  jwks = { keys: [{ ...await exportJWK(keys.publicKey), kid: 'test', alg: 'RS256', use: 'sig' }] };
});
afterEach(() => vi.unstubAllGlobals());

interface Attempt { claims?: Record<string, unknown>; issuer?: string; audience?: string; expires?: string; key?: CryptoKeyPair; state?: string; dropCookie?: boolean }

let visitor = 0;
async function logIn(attempt: Attempt = {}) {
  const address = { 'CF-Connecting-IP': `10.0.0.${++visitor}` };
  const start = await call('/auth/login', { headers: address });
  const google = new URL(start.headers.get('Location')!);
  const cookie = start.headers.get('Set-Cookie')!.split(';')[0]!;
  let tokenRequest: URLSearchParams | undefined;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/certs')) return Response.json(jwks);
    tokenRequest = new URLSearchParams(String(init?.body));
    const token = await new SignJWT({ email: 'admin@example.com', email_verified: true, nonce: google.searchParams.get('nonce'), ...attempt.claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' }).setSubject('1').setIssuedAt()
      .setIssuer(attempt.issuer ?? 'https://accounts.google.com').setAudience(attempt.audience ?? 'client-id')
      .setExpirationTime(attempt.expires ?? '5m').sign((attempt.key ?? keys).privateKey);
    return Response.json({ id_token: token });
  });
  const state = attempt.state ?? google.searchParams.get('state');
  const response = await call(`/auth/callback?code=abc&state=${state}`, { headers: attempt.dropCookie ? address : { ...address, Cookie: cookie } });
  const session = response.headers.getSetCookie().find((entry) => entry.startsWith('__Host-session=') && !entry.includes('Max-Age=0'));
  return { google, response, session, tokenRequest };
}

describe('Google sign-in', () => {
  it('sends state, nonce and a PKCE challenge, and returns to a fixed address', async () => {
    const { google } = await logIn();
    expect(google.origin + google.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(google.searchParams.get('code_challenge_method')).toBe('S256');
    expect(google.searchParams.get('redirect_uri')).toBe(`${origin}/auth/callback`);
    for (const name of ['state', 'nonce', 'code_challenge']) expect(google.searchParams.get(name)!.length).toBeGreaterThan(40);
  });

  it('signs in the administrator with a strict cookie and proves the PKCE verifier', async () => {
    const { response, session, tokenRequest, google } = await logIn();
    expect(response.headers.get('Location')).toBe('/admin/');
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/SameSite=Strict/);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tokenRequest!.get('code_verifier')!));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    expect(challenge).toBe(google.searchParams.get('code_challenge'));
    const me = await call('/api/admin/session', { headers: { Cookie: session!.split(';')[0]! } });
    expect(await me.json()).toMatchObject({ email: 'admin@example.com' });
  });

  it('stores only a hash of the session token', async () => {
    const { session } = await logIn();
    const token = session!.split(';')[0]!.split('=')[1]!;
    const { results } = await env.DB.prepare('SELECT token_hash FROM sessions').all<{ token_hash: string }>();
    expect(results.some((row) => row.token_hash === token)).toBe(false);
  });

  const refused: [string, Attempt, string][] = [
    ['another Google account', { claims: { email: 'someone@example.com' } }, 'refused'],
    ['an unverified email', { claims: { email_verified: false } }, 'refused'],
    ['a wrong nonce', { claims: { nonce: 'other' } }, 'failed'],
    ['a wrong issuer', { issuer: 'https://evil.example' }, 'failed'],
    ['a token for another app', { audience: 'other-client' }, 'failed'],
    ['an expired token', { expires: '-5m' }, 'failed'],
    ['a wrong state', { state: 'forged' }, 'failed'],
    ['a missing login cookie', { dropCookie: true }, 'failed'],
  ];
  it.each(refused)('refuses %s', async (_, attempt, reason) => {
    const { response, session } = await logIn(attempt);
    expect(response.headers.get('Location')).toBe(`/admin/?login=${reason}`);
    expect(session).toBeUndefined();
  });

  it('refuses a token signed with another key', async () => {
    expect((await logIn({ key: otherKeys })).session).toBeUndefined();
  });

  it('refuses everyone while no administrator is configured', async () => {
    const response = await call('/auth/login', {}, { ADMIN_EMAIL: '' });
    expect(response.headers.get('Location')).toBe('/admin/?login=setup');
    const cookie = await signIn({ email: '' });
    expect((await call('/api/admin/session', { headers: { Cookie: cookie } }, { ADMIN_EMAIL: '' })).status).toBe(401);
  });
});

it('limits login attempts from one address', async () => {
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await call('/auth/login', { headers: { 'CF-Connecting-IP': '10.1.1.1' } })).status);
  expect(statuses.at(-1)).toBe(429);
});

describe('sessions', () => {
  const session = (cookie: string, bindings = {}) => call('/api/admin/session', { headers: { Cookie: cookie } }, bindings);

  it('end when they expire or sit idle', async () => {
    expect((await session(await signIn({ expiresIn: -1 }))).status).toBe(401);
    expect((await session(await signIn({ idleFor: 3 * 3600 }))).status).toBe(401);
    expect((await session(await signIn())).status).toBe(200);
  });

  it('stop working when the administrator email changes', async () => {
    const cookie = await signIn();
    expect((await session(cookie, { ADMIN_EMAIL: 'new@example.com' })).status).toBe(401);
  });

  it('end on the server at logout', async () => {
    const cookie = await signIn();
    const response = await call('/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: origin } });
    expect(response.status).toBe(204);
    expect((await session(cookie)).status).toBe(401);
  });
});

describe('every admin route', () => {
  const routes: [string, string][] = [
    ['GET', '/session'], ['GET', '/overview'], ['GET', '/status'], ['GET', '/preview'], ['POST', '/sync'], ['GET', '/backup'], ['GET', '/categories'],
    ['GET', '/media'], ['POST', '/media'], ['GET', '/media/a/usage'], ['GET', '/media/a/480.webp'], ['PATCH', '/media/a'], ['DELETE', '/media/a'],
    ['GET', '/resumes'], ['POST', '/resumes'], ['GET', '/resumes/a/file'], ['POST', '/resumes/a/activate'], ['DELETE', '/resumes/a'],
    ['GET', '/messages'], ['PATCH', '/messages/a'], ['DELETE', '/messages/a'],
    ['GET', '/items/news'], ['POST', '/items/news/order'], ['GET', '/items/news/a'], ['PUT', '/items/news/a'], ['DELETE', '/items/news/a'],
    ['POST', '/items/news/a/publish'], ['POST', '/items/news/a/unpublish'], ['POST', '/items/news/a/restore'],
  ];
  it.each(routes)('%s %s needs a session', async (method, path) => {
    expect((await call(`/api/admin${path}`, { method, headers: { Origin: origin } })).status).toBe(401);
  });

  it.each(routes.filter(([method]) => method !== 'GET'))('%s %s refuses other origins', async (method, path) => {
    const cookie = await signIn();
    expect((await call(`/api/admin${path}`, { method, headers: { Cookie: cookie, Origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call(`/api/admin${path}`, { method, headers: { Cookie: cookie } })).status).toBe(403);
  });
});
