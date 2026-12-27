import type { Env } from './env.ts';
import { ApiError, log, now } from './errors.ts';
import { deleteFile, listStored, storageName, usedBytes } from './files.ts';
import { listMedia, unusedMedia, usageByMedia } from './media.ts';
import { listResumes } from './resumes.ts';

const uploadTime = 60 * 60 * 1000;

/** Removes every file waiting for it, and returns how many could not be removed. */
export async function removePending(env: Env) {
  // A file that still has a record is never removed, whatever put it on the list.
  await env.DB.prepare(`DELETE FROM pending_deletes WHERE EXISTS (SELECT 1 FROM resumes WHERE storage_key = 'resumes/' || id || '.pdf')
    OR EXISTS (SELECT 1 FROM media WHERE instr(storage_key, 'media/' || id || '/') = 1)`).run();
  const { results } = await env.DB.prepare('SELECT storage_key AS key FROM pending_deletes ORDER BY created_at LIMIT 200').all<{ key: string }>();
  if (!results.length) return 0;
  const attempts = await Promise.allSettled(results.map(({ key }) => deleteFile(env, key)));
  const removed = results.filter((_, i) => attempts[i]!.status === 'fulfilled').map(({ key }) => key);
  await env.DB.prepare('DELETE FROM pending_deletes WHERE storage_key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(removed)).run();
  const left = await env.DB.prepare('SELECT COUNT(*) AS count FROM pending_deletes').first<{ count: number }>();
  if (left?.count) log('files_not_removed', { count: left.count });
  return left?.count ?? 0;
}

/** For files whose record was never written, such as after a failed upload. */
export async function discardFiles(env: Env, keys: string[]) {
  await env.DB.prepare('INSERT OR IGNORE INTO pending_deletes SELECT value, ?2 FROM json_each(?1)').bind(JSON.stringify(keys), now()).run();
  return removePending(env);
}

/** Deletes the files that nothing uses. The check and the deletion are one step, so a file put to use meanwhile is kept. */
export async function deleteUnused(env: Env, ids: string[]) {
  const last = await env.DB.prepare('SELECT status FROM publish_history ORDER BY created_at DESC LIMIT 1').first<{ status: string }>();
  if (last?.status === 'failed') {
    throw new ApiError(409, 'not_synced', 'The last update did not reach the website, so the website may still use this file. Choose "Try again" in the menu first.');
  }
  const media = `id IN (SELECT value FROM json_each(?1)) AND ${unusedMedia}`;
  const resumes = 'id IN (SELECT value FROM json_each(?1)) AND is_active = 0';
  const list = JSON.stringify(ids);
  const run = (sql: string) => env.DB.prepare(sql).bind(...(sql.includes('?2') ? [list, now()] : [list]));
  const results = await env.DB.batch<{ id: string }>([
    run(`INSERT OR IGNORE INTO pending_deletes SELECT 'media/' || media.id || '/' || json_extract(size.value, '$.name'), ?2
      FROM media, json_each(CASE media.kind WHEN 'pdf' THEN '[{"name":"file.pdf"}]' ELSE media.variants END) AS size WHERE media.${media}`),
    run(`DELETE FROM media WHERE ${media} RETURNING id`),
    run(`INSERT OR IGNORE INTO pending_deletes SELECT 'resumes/' || id || '.pdf', ?2 FROM resumes WHERE ${resumes}`),
    run(`DELETE FROM resumes WHERE ${resumes} RETURNING id`),
  ]);
  return { deleted: results.flatMap((result) => result.results.map(({ id }) => id)), pending: await removePending(env) };
}

/** Every stored file with the items that use it. */
export async function storageReport(env: Env) {
  const [space, media, usage, resumes, pending] = await Promise.all([
    usedBytes(env), listMedia(env), usageByMedia(env), listResumes(env),
    env.DB.prepare('SELECT COUNT(*) AS count FROM pending_deletes').first<{ count: number }>(),
  ]);
  return {
    ...space, name: storageName(env), pending: pending?.count ?? 0, resumes,
    media: media.map((item) => ({ ...item, usage: usage.get(item.id) ?? [] })),
  };
}

/** Files in storage without a record. Recent ones may belong to an upload that is still running, so they are left out. */
export async function findLeftovers(env: Env) {
  const stored = await listStored(env);
  const [media, resumes, pending] = await env.DB.batch<{ value: string }>([
    env.DB.prepare('SELECT id AS value FROM media'), env.DB.prepare('SELECT id AS value FROM resumes'), env.DB.prepare('SELECT storage_key AS value FROM pending_deletes'),
  ]);
  const values = (result?: D1Result<{ value: string }>) => new Set(result?.results.map(({ value }) => value));
  const [mediaIds, resumeIds, waiting] = [values(media), values(resumes), values(pending)];
  return stored.filter(({ key, at }) => {
    const [, folder, id] = /^(media|resumes)\/([^/.]+)/.exec(key) ?? [];
    return id && !(folder === 'media' ? mediaIds : resumeIds).has(id) && !waiting.has(key) && !(at && Date.now() - at < uploadTime);
  });
}

export async function deleteLeftovers(env: Env) {
  const keys = (await findLeftovers(env)).map(({ key }) => key);
  return { deleted: keys.length, pending: await discardFiles(env, keys) };
}
