import { deleteFromDrive, downloadFromDrive } from './drive.ts';
import type { Env } from './env.ts';
import { ApiError, log } from './errors.ts';

const copySeconds = 60 * 24 * 60 * 60;

/** A public file is copied to KV when it is first visited, so visitors do not wait for Google Drive or depend on it. */
export async function getPublicFile(env: Env, key: string): Promise<ReadableStream | ArrayBuffer | null> {
  const copy = await env.FILES_KV.get(key, 'stream');
  if (copy) return copy;
  const data = await (await downloadFromDrive(env, key))?.arrayBuffer();
  if (!data) return null;
  await env.FILES_KV.put(key, data, { expirationTtl: copySeconds }).catch((error) => log('copy_failed', { key, message: String(error) }));
  return data;
}

export const getPrivateFile = async (env: Env, key: string) => (await downloadFromDrive(env, key))?.body ?? null;

/** Never fails: a file that could not be deleted is logged and stays in the Drive folder. */
export async function deleteFiles(env: Env, keys: string[]) {
  const results = await Promise.allSettled([deleteFromDrive(env, keys), ...keys.map((key) => env.FILES_KV.delete(key))]);
  if (results.some(({ status }) => status === 'rejected')) log('orphan_files', { keys });
}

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
