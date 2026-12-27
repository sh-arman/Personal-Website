import { digest, toHex } from './crypto.ts';
import type { Env } from './env.ts';
import { ApiError, log, notFound, now } from './errors.ts';
import { cleanFilename, deleteFiles, detectType, ensureRoom, fileHeaders, getFile, putFile, readForm } from './files.ts';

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

export async function uploadResume(env: Env, request: Request) {
  const form = await readForm(request, maxResumeBytes);
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'invalid', 'Choose a PDF to upload.');
  const data = await (file as File).arrayBuffer();
  if (detectType(data) !== 'application/pdf') throw new ApiError(415, 'wrong_type', 'A resume must be a PDF file.');
  await ensureRoom(env, data.byteLength);
  const id = crypto.randomUUID();
  const filename = cleanFilename((file as File).name);
  const label = String(form.get('label') ?? '').trim().slice(0, 120) || filename;
  try {
    await putFile(env, keyOf(id), data);
    await env.DB.prepare('INSERT INTO resumes (id, label, filename, size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, label, filename, data.byteLength, toHex(await digest('SHA-256', data)), now()).run();
  } catch (error) {
    await deleteFiles(env, [keyOf(id)]).catch(() => log('orphan_files', { keys: [keyOf(id)] }));
    throw error;
  }
  return id;
}

/** The public link always serves whichever row is active, so switching needs no new address. */
export async function activateResume(env: Env, id: string) {
  const exists = await env.DB.prepare('SELECT 1 FROM resumes WHERE id = ?').bind(id).first();
  if (!exists) throw notFound();
  await env.DB.batch([
    env.DB.prepare('UPDATE resumes SET is_active = 0 WHERE is_active = 1'),
    env.DB.prepare('UPDATE resumes SET is_active = 1, activated_at = ? WHERE id = ?').bind(now(), id),
  ]);
}

export async function deleteResume(env: Env, id: string) {
  const { meta } = await env.DB.prepare('DELETE FROM resumes WHERE id = ? AND is_active = 0').bind(id).run();
  if (!meta.changes) throw new ApiError(409, 'active', 'Make another resume active before deleting this one.');
  await deleteFiles(env, [keyOf(id)]).catch(() => log('orphan_files', { keys: [keyOf(id)] }));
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
