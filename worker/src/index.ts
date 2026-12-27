import { Hono } from 'hono';
import { isCollectionName, type CollectionName } from '../../shared/schema.ts';
import { auth, requireAdmin, requireSameOrigin } from './auth.ts';
import { deleteMessage, listMessages, markMessage, receiveMessage } from './contact.ts';
import type { App } from './env.ts';
import { ApiError, log, notFound } from './errors.ts';
import { getItem, listItems, publishItem, purgeItem, reorderItems, restoreItem, saveItem, trashItem, unpublishItem } from './items.ts';
import { deleteMedia, describeMedia, listMedia, serveMedia, uploadMedia, usageByMedia } from './media.ts';
import { backupSql, overview } from './overview.ts';
import { buildContent, publishStatus, syncSite, type PublishResult } from './publish.ts';
import { activateResume, deleteResume, listResumes, serveResume, uploadResume } from './resumes.ts';
import { deleteLeftovers, deleteUnused, findLeftovers, removePending, storageReport } from './storage.ts';

const app = new Hono<App>();
const nothingToPublish: PublishResult = { status: 'unchanged', commitSha: null, error: null };
const originOf = (request: Request) => new URL(request.url).origin;

app.use(async (c, next) => {
  const started = Date.now();
  c.set('requestId', c.req.header('CF-Ray') ?? crypto.randomUUID());
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  log('request', { id: c.get('requestId'), method: c.req.method, path: new URL(c.req.url).pathname, status: c.res.status, ms: Date.now() - started });
});

app.onError((error, c) => {
  if (error instanceof ApiError) {
    return c.json({ error: { code: error.code, message: error.message, fields: error.fields } }, error.status);
  }
  log('error', { id: c.get('requestId'), message: String(error), stack: error.stack });
  return c.json({ error: { code: 'internal', message: `Something went wrong. Reference: ${c.get('requestId')}` } }, 500);
});
app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404));

// Public
app.get('/api/health', async (c) => {
  await c.env.DB.prepare('SELECT 1').first();
  return c.json({ ok: true });
});
app.get('/media/:id/:name', (c) => serveMedia(c.env, c.req.raw, c.req.param('id'), c.req.param('name'), false));
app.get('/resume.pdf', (c) => serveResume(c.env, c.req.raw));

app.use('/api/contact', async (c, next) => {
  const siteOrigin = new URL(c.env.SITE_URL).origin;
  if (c.req.header('Origin') === siteOrigin) c.header('Access-Control-Allow-Origin', siteOrigin);
  c.header('Vary', 'Origin');
  await next();
});
app.options('/api/contact', (c) => c.body(null, 204, {
  'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400',
}));
app.post('/api/contact', async (c) => {
  await receiveMessage(c.env, c.req.raw);
  return c.json({ ok: true });
});

app.route('/auth', auth);

// Everything below needs the administrator
const admin = new Hono<App>();
admin.use(requireAdmin, requireSameOrigin, async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
});

admin.get('/session', (c) => c.json({ email: c.get('adminEmail'), siteUrl: c.env.SITE_URL }));
admin.get('/overview', async (c) => c.json(await overview(c.env)));
admin.get('/status', async (c) => c.json(await publishStatus(c.env)));
admin.get('/preview', async (c) => c.json(await buildContent(c.env, originOf(c.req.raw), 'preview')));
admin.get('/content', async (c) => c.json(await buildContent(c.env, originOf(c.req.raw), 'public')));
admin.post('/sync', async (c) => c.json(await syncSite(c.env, originOf(c.req.raw), 'update site')));
admin.get('/backup', async (c) => c.body(await backupSql(c.env), 200, {
  'Content-Type': 'application/sql', 'Content-Disposition': `attachment; filename="backup-${new Date().toISOString().slice(0, 10)}.sql"`,
}));
admin.get('/categories', async (c) => {
  const [categories, tags] = await c.env.DB.batch<{ name: string }>([
    c.env.DB.prepare('SELECT name FROM categories ORDER BY name'), c.env.DB.prepare('SELECT name FROM tags ORDER BY name'),
  ]);
  return c.json({ categories: categories!.results.map((row) => row.name), tags: tags!.results.map((row) => row.name) });
});

admin.get('/media', async (c) => c.json(await listMedia(c.env)));
admin.post('/media', async (c) => c.json(await uploadMedia(c.env, c.req.raw), 201));
admin.get('/media/:id/usage', async (c) => c.json((await usageByMedia(c.env)).get(c.req.param('id')) ?? []));
admin.get('/media/:id/:name', (c) => serveMedia(c.env, c.req.raw, c.req.param('id'), c.req.param('name'), true));
admin.patch('/media/:id', async (c) => {
  const isPublic = await describeMedia(c.env, c.req.param('id'), await readJson(c.req.raw));
  return c.json(isPublic ? await syncSite(c.env, originOf(c.req.raw), 'update image text') : nothingToPublish);
});
admin.delete('/media/:id', async (c) => {
  await deleteMedia(c.env, c.req.param('id'));
  return c.body(null, 204);
});

admin.get('/resumes', async (c) => c.json(await listResumes(c.env)));
admin.post('/resumes', async (c) => {
  const saved = await uploadResume(c.env, c.req.raw);
  return c.json({ ...saved, ...await syncSite(c.env, originOf(c.req.raw), 'update resume') }, 201);
});
admin.get('/resumes/:id/file', (c) => serveResume(c.env, c.req.raw, c.req.param('id')));
admin.post('/resumes/:id/activate', async (c) => {
  await activateResume(c.env, c.req.param('id'));
  return c.json(await syncSite(c.env, originOf(c.req.raw), 'update resume'));
});
admin.delete('/resumes/:id', async (c) => {
  await deleteResume(c.env, c.req.param('id'));
  return c.body(null, 204);
});

admin.get('/storage', async (c) => c.json(await storageReport(c.env)));
admin.post('/storage/delete', async (c) => {
  const { ids } = await readJson(c.req.raw);
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every((id) => typeof id === 'string')) throw new ApiError(400, 'invalid', 'Choose up to 100 files.');
  return c.json(await deleteUnused(c.env, ids));
});
admin.post('/storage/retry', async (c) => c.json({ pending: await removePending(c.env) }));
admin.get('/storage/leftovers', async (c) => {
  const files = await findLeftovers(c.env);
  return c.json({ count: files.length, size: files.reduce((total, { size = 0 }) => total + size, 0) });
});
admin.post('/storage/leftovers/delete', async (c) => c.json(await deleteLeftovers(c.env)));

admin.get('/messages', async (c) => c.json(await listMessages(c.env)));
admin.patch('/messages/:id', async (c) => {
  await markMessage(c.env, c.req.param('id'), (await readJson(c.req.raw)).isRead === true);
  return c.body(null, 204);
});
admin.delete('/messages/:id', async (c) => {
  await deleteMessage(c.env, c.req.param('id'));
  return c.body(null, 204);
});

const collectionOf = (value: string): CollectionName => {
  if (!isCollectionName(value)) throw notFound();
  return value;
};
const publicChange = (verb: string, name: CollectionName) => `${verb} ${name}`;

admin.get('/items/:collection', async (c) => c.json(await listItems(c.env, collectionOf(c.req.param('collection')), c.req.query('trash') === '1')));
admin.post('/items/:collection/order', async (c) => {
  const name = collectionOf(c.req.param('collection'));
  await reorderItems(c.env, name, (await readJson(c.req.raw)).ids);
  return c.json(await syncSite(c.env, originOf(c.req.raw), publicChange('reorder', name)));
});
const bulkActions = { publish: publishItem, unpublish: unpublishItem, remove: trashItem, restore: restoreItem, purge: purgeItem };
/** Changes up to 10 items and updates the website once. Items that cannot be changed are reported and the rest goes on. */
admin.post('/items/:collection/bulk', async (c) => {
  const name = collectionOf(c.req.param('collection'));
  const { action, ids } = await readJson(c.req.raw);
  const run = Object.hasOwn(bulkActions, String(action)) && bulkActions[action as keyof typeof bulkActions];
  if (!run || !Array.isArray(ids) || !ids.length || ids.length > 10 || ids.some((id) => typeof id !== 'string')) throw new ApiError(400, 'invalid', 'The request is not valid.');
  const failed: { id: string; message: string }[] = [];
  for (const id of new Set(ids as string[])) {
    try { await run(c.env, name, id); } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failed.push({ id, message: error.message });
    }
  }
  const isPublic = ['publish', 'unpublish', 'remove'].includes(action as string) && failed.length < new Set(ids).size;
  return c.json({ failed, ...isPublic ? await syncSite(c.env, originOf(c.req.raw), publicChange(action as string, name)) : nothingToPublish });
});
admin.get('/items/:collection/:id', async (c) => c.json(await getItem(c.env, collectionOf(c.req.param('collection')), c.req.param('id'))));
admin.put('/items/:collection/:id', async (c) => {
  const id = c.req.param('id');
  const name = collectionOf(c.req.param('collection'));
  const { version, values } = await readJson(c.req.raw);
  if (!Number.isInteger(version) || (version as number) < 0 || !values || typeof values !== 'object') throw new ApiError(400, 'invalid', 'The request is not valid.');
  if (version === 0 && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) && id !== name) throw new ApiError(400, 'invalid', 'The request is not valid.');
  return c.json(await saveItem(c.env, name, id, version as number, values as Record<string, unknown>));
});
admin.post('/items/:collection/:id/:action', async (c) => {
  const name = collectionOf(c.req.param('collection'));
  const { id, action } = c.req.param();
  if (action === 'publish') await publishItem(c.env, name, id);
  else if (action === 'unpublish') await unpublishItem(c.env, name, id);
  else if (action === 'restore') {
    await restoreItem(c.env, name, id);
    return c.json(nothingToPublish);
  } else throw notFound();
  return c.json(await syncSite(c.env, originOf(c.req.raw), publicChange(action, name)));
});
admin.delete('/items/:collection/:id', async (c) => {
  const name = collectionOf(c.req.param('collection'));
  if (c.req.query('forever') === '1') {
    await purgeItem(c.env, name, c.req.param('id'));
    return c.json(nothingToPublish);
  }
  const wasPublic = await trashItem(c.env, name, c.req.param('id'));
  return c.json(wasPublic ? await syncSite(c.env, originOf(c.req.raw), publicChange('remove', name)) : nothingToPublish);
});

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new ApiError(415, 'not_json', 'Send JSON.');
  if (Number(request.headers.get('Content-Length') ?? 0) > 2_000_000) throw new ApiError(413, 'too_large', 'This text is too long.');
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new ApiError(400, 'invalid', 'The request is not valid.');
  return body as Record<string, unknown>;
}

app.route('/api/admin', admin);

export default app;
