import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { base64Url, digest, randomToken, toHex } from './crypto.ts';
import { connectDrive, driveScope, requestTokens } from './drive.ts';
import type { App, Env } from './env.ts';
import { ApiError, log } from './errors.ts';

const sessionCookie = '__Host-session';
const loginCookie = '__Host-login';
const driveCookie = '__Host-drive';
const flowCookie = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax', maxAge: 600 } as const;
const sessionSeconds = 12 * 60 * 60;
const idleSeconds = 2 * 60 * 60;
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

const seconds = () => Math.floor(Date.now() / 1000);
const hashToken = async (token: string) => toHex(await digest('SHA-256', token));
const isAdmin = (env: Env, email: unknown) =>
  typeof email === 'string' && Boolean(env.ADMIN_EMAIL?.trim()) && email.toLowerCase() === env.ADMIN_EMAIL!.trim().toLowerCase();
const callbackUrl = (c: Context<App>) => `${new URL(c.req.url).origin}/auth/callback`;
const backToLogin = (c: Context<App>, reason: string) => c.redirect(`/admin/?login=${reason}`);

/** Every route behind this needs a live session that belongs to the configured administrator. */
export const requireAdmin: MiddlewareHandler<App> = async (c, next) => {
  const token = getCookie(c, sessionCookie);
  if (!token) throw new ApiError(401, 'signed_out', 'Please sign in.');
  const tokenHash = await hashToken(token);
  const session = await c.env.DB.prepare('SELECT email, last_seen_at, expires_at FROM sessions WHERE token_hash = ?')
    .bind(tokenHash).first<{ email: string; last_seen_at: number; expires_at: number }>();
  const time = seconds();
  if (!session || session.expires_at <= time || session.last_seen_at + idleSeconds <= time || !isAdmin(c.env, session.email)) {
    if (session) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    throw new ApiError(401, 'signed_out', 'Your session has ended. Please sign in again.');
  }
  if (time - session.last_seen_at > 300) {
    await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').bind(time, tokenHash).run();
  }
  c.set('adminEmail', session.email);
  await next();
};

/** Cookies are SameSite=Strict already; this also refuses any write that did not come from our own pages. */
export const requireSameOrigin: MiddlewareHandler<App> = async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('Origin') !== new URL(c.req.url).origin) {
    throw new ApiError(403, 'wrong_origin', 'This request was blocked.');
  }
  await next();
};

const googleUrl = async (c: Context<App>, state: string, verifier: string, params: Record<string, string>) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: callbackUrl(c),
    response_type: 'code',
    state,
    code_challenge: base64Url(await digest('SHA-256', verifier)),
    code_challenge_method: 'S256',
    ...params,
  })}`;

const exchangeCode = (c: Context<App>, code: string, verifier: string) =>
  requestTokens(c.env, { grant_type: 'authorization_code', code, redirect_uri: callbackUrl(c), code_verifier: verifier });

export const auth = new Hono<App>();

auth.use(async (c, next) => {
  // Only starting or finishing a login is limited. Signing out always works.
  if (c.req.method === 'GET' && !(await c.env.LOGIN_LIMIT.limit({ key: c.req.header('CF-Connecting-IP') ?? 'local' })).success) {
    throw new ApiError(429, 'too_many_requests', 'Too many attempts. Wait a minute and try again.');
  }
  c.header('Cache-Control', 'no-store');
  await next();
});

auth.get('/login', async (c) => {
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET || !c.env.ADMIN_EMAIL) return backToLogin(c, 'setup');
  const [state, nonce, verifier] = [randomToken(), randomToken(), randomToken()];
  setCookie(c, loginCookie, `${state}.${nonce}.${verifier}`, flowCookie);
  return c.redirect(await googleUrl(c, state, verifier, { scope: 'openid email', nonce, prompt: 'select_account' }));
});

/**
 * Asks for access to one Drive folder. Google shows its own folder picker, and the backend can use nothing outside that folder.
 * The state cookie can only come from here, so it proves that the administrator started the request.
 */
auth.get('/drive', requireAdmin, async (c) => {
  const [state, verifier] = [randomToken(), randomToken()];
  setCookie(c, driveCookie, `${state}.${verifier}`, flowCookie);
  return c.redirect(await googleUrl(c, state, verifier, {
    scope: driveScope, access_type: 'offline', prompt: 'consent',
    trigger_onepick: 'true', allow_folder_selection: 'true', mimetypes: 'application/vnd.google-apps.folder',
  }));
});

async function finishDrive(c: Context<App>, verifier: string) {
  const back = (result: string) => c.redirect(`/admin/?drive=${result}`);
  const { code, picked_file_ids: folder = '' } = c.req.query();
  if (!code) return back('failed');
  if (!/^[\w-]{10,100}$/.test(folder)) return back('folder');
  const { ok, status, tokens } = await exchangeCode(c, code, verifier);
  if (!ok || !tokens.access_token || !tokens.refresh_token) {
    log('drive_error', { step: 'token_exchange', status, reason: tokens.error });
    return back('failed');
  }
  return back(await connectDrive(c.env, folder, tokens));
}

auth.get('/callback', async (c) => {
  const [state, nonce, verifier] = getCookie(c, loginCookie)?.split('.') ?? [];
  deleteCookie(c, loginCookie, { path: '/', secure: true });
  const { code, state: returnedState } = c.req.query();
  const [driveState, driveVerifier] = getCookie(c, driveCookie)?.split('.') ?? [];
  if (driveState && driveVerifier && returnedState === driveState) {
    deleteCookie(c, driveCookie, { path: '/', secure: true });
    return finishDrive(c, driveVerifier);
  }
  if (!state || !nonce || !verifier || !code || returnedState !== state) return backToLogin(c, 'failed');

  const { ok, status, tokens } = await exchangeCode(c, code, verifier);
  if (!ok || !tokens.id_token) {
    log('login_failed', { reason: 'token_exchange', status });
    return backToLogin(c, 'failed');
  }

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(tokens.id_token, googleKeys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: c.env.GOOGLE_CLIENT_ID!,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'nonce'],
    }));
  } catch (error) {
    log('login_failed', { reason: 'id_token', message: String(error) });
    return backToLogin(c, 'failed');
  }
  if (claims.nonce !== nonce) return backToLogin(c, 'failed');
  if (claims.email_verified !== true || !isAdmin(c.env, claims.email)) {
    log('login_refused', { reason: 'not_admin' });
    return backToLogin(c, 'refused');
  }

  const token = randomToken();
  const time = seconds();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(time),
    c.env.DB.prepare('INSERT INTO sessions (token_hash, email, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await hashToken(token), claims.email, time, time, time + sessionSeconds),
  ]);
  setCookie(c, sessionCookie, token, { path: '/', httpOnly: true, secure: true, sameSite: 'Strict', maxAge: sessionSeconds });
  log('login', {});
  return c.redirect('/admin/');
});

auth.post('/logout', requireSameOrigin, async (c) => {
  const token = getCookie(c, sessionCookie);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
  deleteCookie(c, sessionCookie, { path: '/', secure: true });
  return c.body(null, 204);
});
