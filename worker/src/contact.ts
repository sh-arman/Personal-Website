import type { Env } from './env.ts';
import { ApiError, log, notFound, now } from './errors.ts';
import type { FieldErrors } from '../../shared/schema.ts';

const dailyLimit = 100;
const limits = { name: 120, email: 254, subject: 200, message: 5000 };

export async function receiveMessage(env: Env, request: Request) {
  if (request.headers.get('Origin') !== new URL(env.SITE_URL).origin) throw new ApiError(403, 'wrong_origin', 'This request was blocked.');
  if (Number(request.headers.get('Content-Length') ?? 0) > 40_000) throw new ApiError(413, 'too_large', 'Your message is too long.');
  const { success } = await env.CONTACT_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
  if (!success) throw new ApiError(429, 'too_many_requests', 'You have sent several messages. Wait a minute and try again.');

  const input = await request.json<Record<string, unknown>>().catch(() => null);
  if (!input || typeof input !== 'object') throw new ApiError(400, 'invalid', 'The message could not be read.');
  // Bots fill the hidden field or answer at once. They get the same reply as everyone, and nothing is stored.
  if (input.website || !(Number(input.elapsed) > 2500)) {
    log('contact_spam', {});
    return;
  }
  const errors: FieldErrors = {};
  const values = Object.fromEntries(Object.entries(limits).map(([field, max]) => {
    const value = typeof input[field] === 'string' ? (input[field] as string).trim() : '';
    if (!value) errors[field] = 'This is needed.';
    if (value.length > max) errors[field] = `Use at most ${max} characters.`;
    return [field, value];
  }));
  if (!errors.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(values.email!)) errors.email = 'Enter a valid email address.';
  if (Object.keys(errors).length) {
    const [field, message] = Object.entries(errors)[0]!;
    throw new ApiError(422, 'invalid', `${field[0]!.toUpperCase()}${field.slice(1)}: ${message}`, errors);
  }
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM contact_messages WHERE created_at > ?')
    .bind(new Date(Date.now() - 86_400_000).toISOString()).first<{ count: number }>();
  if ((recent?.count ?? 0) >= dailyLimit) throw new ApiError(503, 'full', 'The contact form is busy today. Please send an email instead.');
  await env.DB.prepare('INSERT INTO contact_messages (id, name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), values.name, values.email, values.subject, values.message, now()).run();
}

export async function listMessages(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 1000')
    .all<{ id: string; name: string; email: string; subject: string; message: string; is_read: number; created_at: string }>();
  return results.map((row) => ({
    id: row.id, name: row.name, email: row.email, subject: row.subject, message: row.message, isRead: row.is_read === 1, createdAt: row.created_at,
  }));
}

export async function markMessage(env: Env, id: string, isRead: boolean) {
  const { meta } = await env.DB.prepare('UPDATE contact_messages SET is_read = ? WHERE id = ?').bind(isRead ? 1 : 0, id).run();
  if (!meta.changes) throw notFound();
}

export async function deleteMessage(env: Env, id: string) {
  const { meta } = await env.DB.prepare('DELETE FROM contact_messages WHERE id = ?').bind(id).run();
  if (!meta.changes) throw notFound();
}
