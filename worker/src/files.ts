import type { Env } from './env.ts';
import { ApiError } from './errors.ts';

/**
 * Files live in R2 when it is turned on, and in Workers KV otherwise. KV needs no payment card.
 * Reads try both, so turning R2 on later does not break files that were uploaded before.
 */
const limitBytes = (env: Env) => (env.FILES_R2 ? 9_000_000_000 : 900_000_000);

export const storageName = (env: Env) => (env.FILES_R2 ? 'R2' : 'KV');

export async function usedBytes(env: Env) {
  const row = await env.DB.prepare(
    'SELECT (SELECT COALESCE(SUM(size), 0) FROM media) + (SELECT COALESCE(SUM(size), 0) FROM resumes) AS used',
  ).first<{ used: number }>();
  return { used: row?.used ?? 0, limit: limitBytes(env) };
}

/** Stops uploads before the free allowance runs out, so storage can never cost money. */
export async function ensureRoom(env: Env, incoming: number) {
  const { used, limit } = await usedBytes(env);
  if (used + incoming > limit) throw new ApiError(413, 'storage_full', 'The free storage is almost full. Delete files you no longer use.');
}

export const putFile = async (env: Env, key: string, data: ArrayBuffer) => {
  if (env.FILES_R2) await env.FILES_R2.put(key, data);
  else await env.FILES_KV.put(key, data, { metadata: { size: data.byteLength, at: Date.now() } });
};

export async function getFile(env: Env, key: string): Promise<ReadableStream | null> {
  const object = await env.FILES_R2?.get(key);
  return object?.body ?? env.FILES_KV.get(key, 'stream');
}

export const deleteFile = async (env: Env, key: string) => {
  await Promise.all([env.FILES_R2?.delete(key), env.FILES_KV.delete(key)]);
};

export interface StoredFile { key: string; size?: number; at?: number }

/** Everything that is really in storage. KV knows the size and time only of files saved since they were added. */
export async function listStored(env: Env): Promise<StoredFile[]> {
  const files: StoredFile[] = [];
  for (let cursor: string | undefined, done = false; !done;) {
    const page = await env.FILES_KV.list<Omit<StoredFile, 'key'>>({ cursor });
    files.push(...page.keys.map(({ name, metadata }) => ({ key: name, ...metadata })));
    done = page.list_complete;
    cursor = page.list_complete ? undefined : page.cursor;
  }
  for (let cursor: string | undefined, done = !env.FILES_R2; !done;) {
    const page: R2Objects = await env.FILES_R2!.list({ cursor });
    files.push(...page.objects.map(({ key, size, uploaded }) => ({ key, size, at: uploaded.getTime() })));
    done = !page.truncated;
    cursor = page.truncated ? page.cursor : undefined;
  }
  return files;
}

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((byte, i) => bytes[offset + i] === byte);

/** Decides the type from the file's own bytes. The name and the type sent by the browser are not trusted. */
export function detectType(data: ArrayBuffer): string | null {
  const bytes = new Uint8Array(data, 0, Math.min(16, data.byteLength));
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm';
  // "ftyp" also starts QuickTime files, which many browsers cannot play.
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4) && !startsWith(bytes, [0x71, 0x74], 8)) return 'video/mp4';
  return null;
}

export const typeOf = (name: string) =>
  ({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' })[name.split('.').at(-1) ?? ''] ?? 'application/octet-stream';

/** Reads an upload form, refusing it early when it is larger than allowed. */
export async function readForm(request: Request, maxBytes: number) {
  const length = Number(request.headers.get('Content-Length') ?? NaN);
  if (!Number.isFinite(length) || length > maxBytes) {
    throw new ApiError(413, 'too_large', `Files can be up to ${Math.floor(maxBytes / 1_000_000)} MB.`);
  }
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data')) throw new ApiError(415, 'not_a_form', 'Send the file as a form.');
  return request.formData().catch(() => { throw new ApiError(400, 'invalid', 'The upload could not be read.'); });
}

export const cleanFilename = (name: string) =>
  name.normalize('NFKC').replace(/[^\p{L}\p{N}._ -]/gu, '').trim().slice(0, 120) || 'file';

/** Sends one part of a file when the browser asks for it. Safari plays video only from servers that do this. */
export async function rangeResponse(body: ReadableStream, range: string, headers: Record<string, string>) {
  const data = await new Response(body).arrayBuffer();
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(range) ?? [];
  const start = first ? Number(first) : data.byteLength - Number(last || NaN);
  const end = first && last ? Math.min(Number(last), data.byteLength - 1) : data.byteLength - 1;
  if (!(start >= 0 && start <= end)) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${data.byteLength}` } });
  return new Response(data.slice(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.byteLength}` } });
}

export const fileHeaders = (type: string, filename: string, cache: string, disposition = 'inline') => ({
  'Content-Type': type,
  'Content-Disposition': `${disposition}; filename="${filename.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  'Cache-Control': cache,
  'X-Content-Type-Options': 'nosniff',
});
