import { env } from 'cloudflare:workers';
import { vi } from 'vitest';
import { collections, emptyItem, type CollectionName } from '../../shared/schema.ts';
import type { SiteContent } from '../../shared/content.ts';
import app from '../src/index.ts';

export const origin = 'https://cms.example.com';
export const siteOrigin = 'https://sh-arman.github.io';

export const call = (path: string, init: RequestInit = {}, bindings: Partial<typeof env> = {}) =>
  app.fetch(new Request(`${origin}${path}`, { redirect: 'manual', ...init }), { ...env, ...bindings } as typeof env, {
    waitUntil() {}, passThroughOnException() {}, props: {},
  } as unknown as ExecutionContext);

const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export async function signIn(options: { email?: string; expiresIn?: number; idleFor?: number } = {}) {
  const token = crypto.randomUUID();
  const time = Math.floor(Date.now() / 1000);
  await env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), options.email ?? 'admin@example.com', time, time - (options.idleFor ?? 0), time + (options.expiresIn ?? 3600)).run();
  return `__Host-session=${token}`;
}

export function client(cookie: string) {
  const send = (method: string) => (path: string, body?: unknown) => call(`/api/admin${path}`, {
    method,
    headers: { Cookie: cookie, Origin: origin, ...(body instanceof FormData || body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  return { get: send('GET'), post: send('POST'), put: send('PUT'), patch: send('PATCH'), delete: send('DELETE') };
}

/** Uploads need a Content-Length, which browsers always send. */
export async function upload(cookie: string, path: string, form: FormData) {
  const encoded = new Response(form);
  const body = await encoded.arrayBuffer();
  return call(`/api/admin${path}`, {
    method: 'POST', body,
    headers: { Cookie: cookie, Origin: origin, 'Content-Type': encoded.headers.get('Content-Type')!, 'Content-Length': String(body.byteLength) },
  });
}

const blobSha = async (text: string) => {
  const bytes = new TextEncoder().encode(text);
  const data = new Uint8Array([...new TextEncoder().encode(`blob ${bytes.length}\0`), ...bytes]);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', data))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

/** A stand-in for the GitHub contents API that enforces the same "file changed" rule. */
export function fakeGitHub() {
  const state = { text: '', commits: [] as string[], failWith: 0, conflicts: 0, authorization: '' };
  const answer = async (_url: URL, init?: RequestInit) => {
    state.authorization = new Headers(init?.headers).get('Authorization') ?? '';
    if (state.failWith) return Response.json({ message: 'no' }, { status: state.failWith });
    if (init?.method !== 'PUT') return state.text ? Response.json({ sha: await blobSha(state.text) }) : new Response(null, { status: 404 });
    const body = JSON.parse(String(init.body)) as { sha?: string; content: string; message: string };
    if (state.conflicts-- > 0 || (state.text && body.sha !== await blobSha(state.text))) return Response.json({}, { status: 409 });
    state.text = new TextDecoder().decode(Uint8Array.from(atob(body.content), (char) => char.charCodeAt(0)));
    state.commits.push(body.message);
    return Response.json({ commit: { sha: `commit-${state.commits.length}` } });
  };
  return Object.assign(state, { answer, site: () => JSON.parse(state.text) as SiteContent });
}

/** A stand-in for Google's token endpoint and Drive. It only accepts files for the folder it knows. */
export function fakeDrive() {
  const files = new Map<string, { name: string; data: ArrayBuffer }>();
  const state = {
    files, folder: 'folder-the-owner-chose', permissionIds: ['owner'], revoked: false, refuse: null as { status: number; reason: string } | null,
    downloads: 0, tokenRequest: new URLSearchParams(), tokens: { access_token: 'drive-access', refresh_token: 'drive-refresh', expires_in: 3600 } as Record<string, unknown>,
  };
  const names = new Map<string, string>();
  const missing = () => Response.json({ error: { errors: [{ reason: 'notFound' }] } }, { status: 404 });
  const answer = async (url: URL, init?: RequestInit) => {
    if (url.hostname === 'oauth2.googleapis.com') {
      state.tokenRequest = new URLSearchParams(String(init?.body));
      return state.revoked ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json(state.tokens);
    }
    if (new Headers(init?.headers).get('Authorization') !== 'Bearer drive-access') return Response.json({}, { status: 401 });
    if (state.refuse) return Response.json({ error: { errors: [{ reason: state.refuse.reason }] } }, { status: state.refuse.status });
    const id = url.pathname.split('/files/')[1] ?? '';
    if (init?.method === 'POST') {
      const { name, parents } = JSON.parse(String(init.body)) as { name: string; parents: string[] };
      if (parents[0] !== state.folder) return missing();
      const created = crypto.randomUUID();
      names.set(created, name);
      if (!url.pathname.startsWith('/upload/')) {
        files.set(created, { name, data: new ArrayBuffer(0) });
        return Response.json({ id: created, permissionIds: state.permissionIds });
      }
      return new Response(null, { headers: { Location: `https://www.googleapis.com/upload/files/${created}` } });
    }
    if (init?.method === 'PUT') {
      files.set(id, { name: names.get(id)!, data: init.body as ArrayBuffer });
      return Response.json({ id });
    }
    if (init?.method === 'DELETE') return files.delete(id) ? new Response(null, { status: 204 }) : missing();
    state.downloads++;
    return files.has(id) ? new Response(files.get(id)!.data) : missing();
  };
  return Object.assign(state, { answer });
}

export function stubFetch(github: ReturnType<typeof fakeGitHub>, drive: ReturnType<typeof fakeDrive>) {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === 'api.github.com') return github.answer(url, init);
    if (url.hostname.endsWith('.googleapis.com')) return drive.answer(url, init);
    throw new Error(`Unexpected request to ${url.hostname}`);
  });
}

/** Goes through the connect flow the way a browser does. */
export async function connectDrive(cookie: string, picked = 'folder-the-owner-chose') {
  const start = await call('/auth/drive', { headers: { Cookie: cookie, 'CF-Connecting-IP': crypto.randomUUID() } });
  const google = new URL(start.headers.get('Location')!);
  const flow = start.headers.get('Set-Cookie')!.split(';')[0]!;
  const query = new URLSearchParams({ state: google.searchParams.get('state')!, code: 'code', ...(picked && { picked_file_ids: picked }) });
  const response = await call(`/auth/callback?${query}`, { headers: { Cookie: flow, 'CF-Connecting-IP': crypto.randomUUID() } });
  return { google, result: new URL(response.headers.get('Location')!, origin).searchParams.get('drive') };
}

export const values = (name: CollectionName, own: Record<string, unknown>) => ({ ...emptyItem(collections[name]), ...own });

export async function publishBasics(api: ReturnType<typeof client>) {
  await api.put('/items/profile/profile', { version: 0, values: values('profile', { fullName: 'Test Person' }) });
  await api.put('/items/settings/settings', { version: 0, values: values('settings', { siteTitle: 'Test', seoDescription: 'A test site.' }) });
  await api.post('/items/settings/settings/publish');
  await api.post('/items/profile/profile/publish');
}

export const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
export const pdf = new TextEncoder().encode('%PDF-1.7 test');
export function imageForm(bytes: Uint8Array = png, name = '480.png') {
  const form = new FormData();
  form.append('file', new File([bytes as BlobPart], name));
  form.append('sizes', JSON.stringify([{ name, width: 480, height: 320 }]));
  form.append('filename', 'photo.png');
  form.append('alt', 'A photo');
  return form;
}
