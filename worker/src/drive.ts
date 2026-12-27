import { decrypt, encrypt } from './crypto.ts';
import type { Env } from './env.ts';
import { ApiError, log, now } from './errors.ts';

export const driveScope = 'https://www.googleapis.com/auth/drive.file';

interface Connection { folder_id: string; refresh_token: string; is_lost: number }
interface Tokens { access_token?: string; refresh_token?: string; refresh_token_expires_in?: number; id_token?: string; expires_in?: number; error?: string }

const lost = () => new ApiError(503, 'drive_lost', 'Google Drive is not connected. Open the Overview page to connect it.');
const readConnection = (env: Env) => env.DB.prepare('SELECT * FROM drive_connection').first<Connection>();

export async function requestTokens(env: Env, params: Record<string, string>) {
  const response = await fetch(env.GOOGLE_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ ...params, client_id: env.GOOGLE_CLIENT_ID ?? '', client_secret: env.GOOGLE_CLIENT_SECRET ?? '' }),
    signal: AbortSignal.timeout(10_000),
  });
  return { ok: response.ok, status: response.status, tokens: await response.json<Tokens>().catch((): Tokens => ({})) };
}

let cached = { source: '', token: '', until: 0 };

async function accessToken(env: Env, { refresh_token: source }: Connection) {
  if (cached.source === source && cached.until > Date.now()) return cached.token;
  const refreshToken = await decrypt(source, env.GOOGLE_CLIENT_SECRET ?? '').catch(() => null);
  const result = refreshToken && await requestTokens(env, { grant_type: 'refresh_token', refresh_token: refreshToken });
  if (result && result.ok && result.tokens.access_token) {
    cached = { source, token: result.tokens.access_token, until: Date.now() + ((result.tokens.expires_in ?? 3600) - 120) * 1000 };
    return cached.token;
  }
  if (result && result.tokens.error !== 'invalid_grant') {
    log('drive_error', { step: 'refresh', status: result.status, reason: result.tokens.error });
    throw new ApiError(503, 'drive_unavailable', 'Google Drive did not answer. Try again in a minute.');
  }
  log('drive_lost', {});
  await env.DB.prepare('UPDATE drive_connection SET is_lost = 1 WHERE refresh_token = ?').bind(source).run();
  throw lost();
}

const send = (url: string, token: string, init: RequestInit = {}) =>
  fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });

async function refused(step: string, response: Response) {
  const reason = (await response.json<{ error?: { errors?: { reason?: string }[] } }>().catch(() => null))?.error?.errors?.[0]?.reason;
  log('drive_error', { step, status: response.status, reason });
  if (reason === 'storageQuotaExceeded') return new ApiError(413, 'drive_full', 'Your Google Drive is full. Free some space and try again.');
  if (step === 'create' && response.status === 404) return new ApiError(409, 'drive_folder', 'The Google Drive folder was not found. Choose a folder again on the Overview page.');
  return new ApiError(503, 'drive_unavailable', 'Google Drive did not accept the request. Try again in a minute.');
}

async function openDrive(env: Env) {
  const connection = await readConnection(env);
  if (!connection || connection.is_lost) throw lost();
  return { folder: connection.folder_id, token: await accessToken(env, connection) };
}

export async function driveStatus(env: Env) {
  const [connection, used] = await Promise.all([
    readConnection(env),
    env.DB.prepare('SELECT (SELECT COALESCE(SUM(size), 0) FROM media) + (SELECT COALESCE(SUM(size), 0) FROM resumes) AS bytes').first<{ bytes: number }>(),
  ]);
  return {
    state: !connection ? 'none' : connection.is_lost ? 'lost' : 'connected',
    folderUrl: connection && `https://drive.google.com/drive/folders/${connection.folder_id}`,
    used: used?.bytes ?? 0,
  };
}

/** Keeps the chosen folder once a test file could be written to it. Refuses one that anyone with the link can open. */
export async function connectDrive(env: Env, folder: string, tokens: Tokens): Promise<'connected' | 'temporary' | 'folder' | 'shared'> {
  const files = `${env.GOOGLE_API_URL}/drive/v3/files`;
  const created = await send(`${files}?fields=id,permissionIds`, tokens.access_token!, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Connection test', mimeType: 'text/plain', parents: [folder] }),
  });
  if (!created.ok) {
    await refused('connect', created);
    return 'folder';
  }
  const test = await created.json<{ id: string; permissionIds?: string[] }>();
  await send(`${files}/${test.id}`, tokens.access_token!, { method: 'DELETE' });
  if (test.permissionIds?.some((id) => id.startsWith('anyone'))) return 'shared';
  await env.DB.prepare('INSERT OR REPLACE INTO drive_connection (id, folder_id, refresh_token, connected_at) VALUES (1, ?, ?, ?)')
    .bind(folder, await encrypt(tokens.refresh_token!, env.GOOGLE_CLIENT_SECRET!), now()).run();
  log('drive_connected', {});
  return tokens.refresh_token_expires_in ? 'temporary' : 'connected';
}

export async function uploadToDrive(env: Env, key: string, file: { name: string; type: string; data: ArrayBuffer }) {
  const { folder, token } = await openDrive(env);
  const started = await send(`${env.GOOGLE_API_URL}/upload/drive/v3/files?uploadType=resumable&fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': file.type, 'X-Upload-Content-Length': String(file.data.byteLength) },
    body: JSON.stringify({ name: file.name, mimeType: file.type, parents: [folder] }),
  });
  const session = started.headers.get('Location');
  if (!started.ok || !session) throw await refused('create', started);
  const stored = await send(session, token, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file.data });
  if (!stored.ok) throw await refused('upload', stored);
  const { id } = await stored.json<{ id: string }>();
  await env.DB.prepare('INSERT INTO drive_files (key, drive_id) VALUES (?, ?)').bind(key, id).run();
}

export async function downloadFromDrive(env: Env, key: string) {
  const file = await env.DB.prepare('SELECT drive_id FROM drive_files WHERE key = ?').bind(key).first<{ drive_id: string }>();
  if (!file) return null;
  const { token } = await openDrive(env);
  const response = await send(`${env.GOOGLE_API_URL}/drive/v3/files/${file.drive_id}?alt=media`, token);
  if (response.ok) return response;
  if (response.status === 404) {
    log('drive_file_missing', { key });
    return null;
  }
  throw await refused('download', response);
}

export async function deleteFromDrive(env: Env, keys: string[]) {
  const { results } = await env.DB.prepare('SELECT key, drive_id FROM drive_files WHERE key IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(keys)).all<{ key: string; drive_id: string }>();
  if (!results.length) return;
  const { token } = await openDrive(env);
  await Promise.all(results.map(async ({ key, drive_id: id }) => {
    const response = await send(`${env.GOOGLE_API_URL}/drive/v3/files/${id}`, token, { method: 'DELETE' });
    if (!response.ok && response.status !== 404) throw await refused('delete', response);
    await env.DB.prepare('DELETE FROM drive_files WHERE key = ?').bind(key).run();
  }));
}
