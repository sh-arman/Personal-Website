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
  else await env.FILES_KV.put(key, data);
};

export async function getFile(env: Env, key: string): Promise<ReadableStream | null> {
  const object = await env.FILES_R2?.get(key);
  return object?.body ?? env.FILES_KV.get(key, 'stream');
}

export const deleteFiles = async (env: Env, keys: string[]) => {
  await Promise.all([env.FILES_R2?.delete(keys), ...keys.map((key) => env.FILES_KV.delete(key))]);
};

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((byte, i) => bytes[offset + i] === byte);

/** Decides the type from the file's own bytes. The name and the type sent by the browser are not trusted. */
export function detectType(data: ArrayBuffer): string | null {
  const bytes = new Uint8Array(data, 0, Math.min(16, data.byteLength));
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  return null;
}

export const typeOf = (name: string) =>
  ({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' })[name.split('.').at(-1) ?? ''] ?? 'application/octet-stream';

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

export const fileHeaders = (type: string, filename: string, cache: string) => ({
  'Content-Type': type,
  'Content-Disposition': `inline; filename="${filename.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  'Cache-Control': cache,
  'X-Content-Type-Options': 'nosniff',
});
