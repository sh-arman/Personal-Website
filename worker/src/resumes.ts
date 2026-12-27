import { digest, toHex } from './crypto.ts';
import type { Env } from './env.ts';
import { ApiError, log, notFound, now } from './errors.ts';
import { cleanFilename, detectType, ensureRoom, fileHeaders, getFile, putFile, readForm } from './files.ts';
import { deleteUnused, discardFiles, removePending } from './storage.ts';

const maxResumeBytes = 10_000_000;
interface ResumeRow {
  id: string; label: string; filename: string; size: number; sha256: string; is_active: number; created_at: string; activated_at: string | null;
}
const keyOf = (id: string) => `resumes/${id}.pdf`;

export async function listResumes(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM resumes ORDER BY created_at DESC').all<ResumeRow>();
  return results.map((row) => ({
    id: row.id, label: row.label, filename: row.filename, size: row.size, isActive: row.is_active === 1,
    createdAt: row.created_at, activatedAt: row.activated_at,
  }));
}

/**
 * Puts a new resume on the website and removes the one it replaces, unless `keep` is set. The old one goes only after
 * the new file was read back from storage and the database points at it, so the public link always works.
 */
export async function uploadResume(env: Env, request: Request) {
  const form = await readForm(request, maxResumeBytes);
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'invalid', 'Choose a PDF to upload.');
  const { name, type } = file as File;
  const data = await (file as File).arrayBuffer();
  if (!/\.pdf$/i.test(name) || type !== 'application/pdf' || detectType(data) !== 'application/pdf') throw new ApiError(415, 'wrong_type', 'A resume must be a PDF file.');
  await ensureRoom(env, data.byteLength);
  const id = crypto.randomUUID();
  const filename = cleanFilename(name);
  const sha256 = toHex(await digest('SHA-256', data));
  const time = now();
  const replace = form.get('keep') === '1'
    ? [env.DB.prepare('UPDATE resumes SET is_active = 0 WHERE is_active = 1')]
    : [env.DB.prepare("INSERT OR IGNORE INTO pending_deletes SELECT 'resumes/' || id || '.pdf', ? FROM resumes WHERE is_active = 1").bind(time),
      env.DB.prepare('DELETE FROM resumes WHERE is_active = 1')];
  try {
    await putFile(env, keyOf(id), data);
    const stored = await getFile(env, keyOf(id));
    if (!stored || toHex(await digest('SHA-256', await new Response(stored).arrayBuffer())) !== sha256) {
      throw new Error('The stored file differs from the upload.');
    }
    await env.DB.batch([...replace,
      env.DB.prepare('INSERT INTO resumes (id, label, filename, size, sha256, is_active, created_at, activated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
        .bind(id, filename, filename, data.byteLength, sha256, time, time)]);
  } catch (error) {
    log('resume_not_saved', { message: String(error) });
    await discardFiles(env, [keyOf(id)]).catch(() => {});
    throw new ApiError(503, 'not_stored', 'The new resume could not be saved. Your current resume is unchanged. Try again.');
  }
  // The new resume is live by now. A file that could not be removed stays on the list for another try.
  return { id, pending: await removePending(env).catch(() => 1) };
}

/** Brings back an older version that was kept. The public link always serves whichever row is active. */
export async function activateResume(env: Env, id: string) {
  const exists = await env.DB.prepare('SELECT 1 FROM resumes WHERE id = ?').bind(id).first();
  if (!exists) throw notFound();
  await env.DB.batch([
    env.DB.prepare('UPDATE resumes SET is_active = 0 WHERE is_active = 1'),
    env.DB.prepare('UPDATE resumes SET is_active = 1, activated_at = ? WHERE id = ?').bind(now(), id),
  ]);
}

export async function deleteResume(env: Env, id: string) {
  const { deleted } = await deleteUnused(env, [id]);
  if (!deleted.length) throw new ApiError(409, 'active', 'This resume is on the website. Upload a new one to replace it.');
}

/** With an id, serves any version to the administrator. Without one, serves the active version to everyone,
 * and saves it to disk when the address ends with ?download. */
export async function serveResume(env: Env, request: Request, id?: string) {
  const row = id
    ? await env.DB.prepare('SELECT * FROM resumes WHERE id = ?').bind(id).first<ResumeRow>()
    : await env.DB.prepare('SELECT * FROM resumes WHERE is_active = 1').first<ResumeRow>();
  if (!row) throw notFound();
  const etag = `"${row.sha256}"`;
  const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline';
  // Browsers check back every time, so a replaced resume is never served from an old copy.
  const headers = { ...fileHeaders('application/pdf', row.filename, id ? 'private, no-cache' : 'public, no-cache', disposition), ETag: etag };
  if (request.headers.get('If-None-Match')?.includes(etag)) return new Response(null, { status: 304, headers });
  const body = await getFile(env, keyOf(row.id));
  if (!body) throw notFound();
  return new Response(body, { headers });
}
