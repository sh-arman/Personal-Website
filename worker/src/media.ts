import { stills, type MediaItem, type MediaVariant } from '../../shared/content.ts';
import { collectionNames, collections, toColumn } from '../../shared/schema.ts';
import type { Env } from './env.ts';
import { ApiError, log, notFound, now } from './errors.ts';
import { cleanFilename, deleteFiles, detectType, ensureRoom, fileHeaders, getFile, putFile, rangeResponse, readForm, typeOf } from './files.ts';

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
    await deleteFiles(env, keys).catch(() => log('orphan_files', { keys }));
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

/** Every item that uses a file, in its working copy, its public copy or the trash. */
export async function mediaUsage(env: Env, id: string) {
  const statements = collectionNames.map((name) => {
    const collection = collections[name];
    const columns = collection.fields
      .filter((field) => ['image', 'pdf', 'images', 'richtext'].includes(field.kind))
      .map((field) => toColumn(field.name));
    const title = toColumn(collection.titleField);
    const matches = [...columns, 'published_data'].map((column) => `instr(COALESCE(${column}, ''), ?1) > 0`).join(' OR ');
    return env.DB.prepare(`SELECT id, ${title} AS title, deleted_at IS NOT NULL AS trashed FROM ${name} WHERE ${matches}`).bind(id);
  });
  const results = await env.DB.batch<{ id: string; title: string; trashed: number }>(statements);
  return results.flatMap(({ results: rows }, i) =>
    rows.map((row) => ({ collection: collectionNames[i]!, id: row.id, title: row.title, trashed: row.trashed === 1 })));
}

export async function deleteMedia(env: Env, id: string) {
  const row = await findMedia(env, id);
  if (!row) throw notFound();
  const usage = await mediaUsage(env, id);
  if (usage.length) {
    throw new ApiError(409, 'in_use', `This file is used by: ${usage.map((item) => `${item.title}${item.trashed ? ' (in the trash)' : ''}`).join(', ')}.`);
  }
  await env.DB.prepare('DELETE FROM media WHERE id = ?').bind(id).run();
  const names = row.kind === 'pdf' ? ['file.pdf'] : (JSON.parse(row.variants) as MediaVariant[]).map(({ name }) => name);
  const keys = names.map((name) => keyOf(id, name));
  await deleteFiles(env, keys).catch(() => log('orphan_files', { keys }));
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
