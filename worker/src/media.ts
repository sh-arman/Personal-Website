import { stills, type MediaItem, type MediaVariant } from '../../shared/content.ts';
import { collectionNames, collections, toColumn, type CollectionName } from '../../shared/schema.ts';
import type { Env } from './env.ts';
import { ApiError, notFound, now } from './errors.ts';
import { cleanFilename, detectType, ensureRoom, fileHeaders, getFile, putFile, rangeResponse, readForm, typeOf } from './files.ts';
import { deleteUnused, discardFiles } from './storage.ts';

const maxUploadBytes = 20_000_000;
const variantName = /^(\d{2,4}\.(webp|jpg|png)|share\.jpg|animation\.gif|video\.(mp4|webm)|file\.pdf)$/;

interface MediaRow {
  id: string; kind: 'image' | 'pdf'; filename: string; size: number; width: number | null; height: number | null;
  variants: string; alt: string; caption: string; is_public: number; created_at: string;
}
export const toMediaItem = (row: MediaRow): MediaItem => ({
  id: row.id, kind: row.kind, filename: row.filename, size: row.size, width: row.width, height: row.height,
  alt: row.alt, caption: row.caption, variants: JSON.parse(row.variants),
});
const keyOf = (id: string, name: string) => `media/${id}/${name}`;

const findMedia = (env: Env, id: string) => env.DB.prepare('SELECT * FROM media WHERE id = ?').bind(id).first<MediaRow>();

export async function listMedia(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM media ORDER BY created_at DESC LIMIT 2000').all<MediaRow>();
  return results.map((row) => ({ ...toMediaItem(row), isPublic: row.is_public === 1, createdAt: row.created_at }));
}

export async function mediaByIds(env: Env, ids: string[]) {
  const { results } = await env.DB.prepare('SELECT * FROM media WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id')
    .bind(JSON.stringify(ids)).all<MediaRow>();
  return results.map(toMediaItem);
}

/** Takes the sizes the dashboard already made, with the GIF or video they came from if there is one, or one PDF. */
export async function uploadMedia(env: Env, request: Request) {
  const form = await readForm(request, maxUploadBytes);
  const files = form.getAll('file').filter((entry) => typeof entry !== 'string') as File[];
  if (!files.length || files.length > 6) throw new ApiError(400, 'invalid', 'Choose a file to upload.');

  const uploads = await Promise.all(files.map(async (file) => ({ name: file.name, data: await file.arrayBuffer() })));
  for (const { name, data } of uploads) {
    const type = detectType(data);
    if (!variantName.test(name) || type !== typeOf(name)) throw new ApiError(415, 'wrong_type', 'Use a JPEG, PNG, WebP or GIF image, an MP4 or WebM video, or a PDF.');
  }
  if (new Set(uploads.map(({ name }) => name)).size !== uploads.length) throw new ApiError(400, 'invalid', 'The upload could not be read.');
  const kind = uploads.some(({ name }) => name === 'file.pdf') ? 'pdf' : 'image';
  if (kind === 'pdf' && uploads.length !== 1) throw new ApiError(400, 'invalid', 'Upload one PDF at a time.');

  let variants: MediaVariant[] = [];
  if (kind === 'image') {
    const sizes: unknown = JSON.parse(String(form.get('sizes') ?? '[]'));
    if (!Array.isArray(sizes) || sizes.length !== uploads.length) throw new ApiError(400, 'invalid', 'The image sizes are missing.');
    variants = sizes.map((size): MediaVariant => {
      const [width, height] = [Number(size?.width), Number(size?.height)];
      const known = uploads.some(({ name }) => name === size?.name);
      if (!known || ![width, height].every((side) => Number.isInteger(side) && side > 0 && side <= 10_000)) throw new ApiError(400, 'invalid', 'The image sizes are not valid.');
      return { name: size.name, width, height };
    }).sort((a, b) => a.width - b.width);
  }

  const id = crypto.randomUUID();
  const size = uploads.reduce((total, { data }) => total + data.byteLength, 0);
  const largest = stills({ variants }).at(-1);
  if (kind === 'image' && !largest) throw new ApiError(400, 'invalid', 'The image sizes are not valid.');
  await ensureRoom(env, size);
  const keys = uploads.map(({ name }) => keyOf(id, name));
  try {
    await Promise.all(uploads.map(({ name, data }) => putFile(env, keyOf(id, name), data)));
    const text = (field: string) => String(form.get(field) ?? '').trim().slice(0, 500);
    await env.DB.prepare(
      `INSERT INTO media (id, kind, filename, size, width, height, variants, alt, caption, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, kind, cleanFilename(text('filename')), size, largest?.width ?? null, largest?.height ?? null,
      JSON.stringify(variants), text('alt'), text('caption'), now(), now()).run();
  } catch (error) {
    await discardFiles(env, keys).catch(() => {});
    throw error;
  }
  return toMediaItem((await findMedia(env, id))!);
}

/** Reports whether the file is public, so the caller knows to update the site. */
export async function describeMedia(env: Env, id: string, input: Record<string, unknown>) {
  const text = (value: unknown) => String(value ?? '').trim().slice(0, 500);
  const row = await env.DB.prepare('UPDATE media SET alt = ?, caption = ?, updated_at = ? WHERE id = ? RETURNING is_public')
    .bind(text(input.alt), text(input.caption), now(), id).first<{ is_public: number }>();
  if (!row) throw notFound();
  return row.is_public === 1;
}

/** The columns of each collection that can point at a file: the working copy and the public copy. */
const references = collectionNames.map((name) => {
  const fields = collections[name].fields.filter((field) => ['image', 'pdf', 'images', 'richtext'].includes(field.kind));
  const text = [...fields.map((field) => toColumn(field.name)), 'published_data'].map((column) => `COALESCE(${column}, '')`).join(" || ' ' || ");
  return { name, text };
});

/** A condition on `media` that holds for files no item mentions, not even one in the trash. */
export const unusedMedia = references.map(({ name, text }) => `NOT EXISTS (SELECT 1 FROM ${name} WHERE instr(${text}, media.id) > 0)`).join(' AND ');

export interface Usage { collection: CollectionName; id: string; title: string; trashed: boolean }

/** Every item that uses each file, in its working copy, its public copy or the trash. */
export async function usageByMedia(env: Env) {
  const results = await env.DB.batch<{ id: string; title: string; trashed: number; text: string }>(references.map(({ name, text }) => env.DB.prepare(
    `SELECT id, ${toColumn(collections[name].titleField)} AS title, deleted_at IS NOT NULL AS trashed, ${text} AS text FROM ${name}`,
  )));
  const usage = new Map<string, Usage[]>();
  results.forEach(({ results: rows }, i) => rows.forEach(({ id, title, trashed, text }) => {
    for (const mediaId of new Set(text.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g))) {
      usage.set(mediaId, [...usage.get(mediaId) ?? [], { collection: references[i]!.name, id, title, trashed: trashed === 1 }]);
    }
  }));
  return usage;
}

export async function deleteMedia(env: Env, id: string) {
  if (!await findMedia(env, id)) throw notFound();
  const { deleted } = await deleteUnused(env, [id]);
  if (deleted.length) return;
  const usage = (await usageByMedia(env)).get(id) ?? [];
  throw new ApiError(409, 'in_use', `This file is used by: ${usage.map((item) => `${item.title}${item.trashed ? ' (in the trash)' : ''}`).join(', ')}.`);
}

/** Private files answer exactly like missing ones, so nobody can tell that a draft exists. */
export async function serveMedia(env: Env, request: Request, id: string, name: string, asAdmin: boolean) {
  const row = variantName.test(name) ? await findMedia(env, id) : null;
  if (!row || (!asAdmin && !row.is_public)) throw notFound();
  const body = await getFile(env, keyOf(id, name));
  if (!body) throw notFound();
  const headers = {
    ...fileHeaders(typeOf(name), row.kind === 'pdf' ? row.filename : name, asAdmin ? 'private, max-age=3600' : 'public, max-age=86400'),
    ...(asAdmin ? {} : { 'Cross-Origin-Resource-Policy': 'cross-origin' }),
    'Accept-Ranges': 'bytes',
  };
  const range = request.headers.get('Range');
  return range ? rangeResponse(body, range, headers) : new Response(body, { headers });
}
