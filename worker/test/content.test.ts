import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectionNames, collections, storedFields, toColumn, type CollectionName } from '../../shared/schema.ts';
import { call, client, fakeGitHub, imageForm, pdf, png, publishBasics, signIn, siteOrigin, upload, values } from './helpers.ts';

let cookie: string;
let api: ReturnType<typeof client>;
let github: ReturnType<typeof fakeGitHub>;
const newId = () => crypto.randomUUID();
const paragraph = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

beforeEach(async () => {
  for (const table of ['post_tags', 'tags', 'posts', 'projects', 'publications', 'news', 'experience', 'education', 'achievements', 'profile', 'settings',
    'categories', 'media', 'resumes', 'pending_deletes', 'contact_messages', 'publish_history', 'sessions']) await env.DB.prepare(`DELETE FROM ${table}`).run();
  for (const { name } of (await env.FILES_KV.list()).keys) await env.FILES_KV.delete(name);
  cookie = await signIn();
  api = client(cookie);
  github = fakeGitHub();
});
afterEach(() => vi.unstubAllGlobals());

const samples: Record<Exclude<CollectionName, 'profile' | 'settings'>, Record<string, unknown>> = {
  news: { title: 'News title', date: '2026-01', description: paragraph('Text') },
  publications: { title: 'Paper title', date: '2026', category: 'Journal article', authors: ['B. Second', 'A. First'], links: [{ label: 'Code', url: 'https://example.com' }] },
  projects: { name: 'Project title', summary: 'Short', category: 'Independent product', technologies: ['Swift'] },
  experience: { title: 'Engineer', organization: 'Company', startDate: '2022', current: true },
  education: { degree: 'Ph.D.', institution: 'University', startDate: '2025', current: true },
  achievements: { title: 'Award title', category: 'Award', date: '2024-05-01' },
  posts: { title: 'Post title', date: '2026-02-03', body: paragraph('Body'), category: 'Research', tags: ['AI', 'Imaging'] },
};
const kinds = Object.keys(samples) as (keyof typeof samples)[];

it('has a database column for every field', async () => {
  for (const name of collectionNames) {
    const { results } = await env.DB.prepare(`SELECT name FROM pragma_table_info('${name}')`).all<{ name: string }>();
    const columns = results.map((row) => row.name);
    for (const field of storedFields(collections[name])) expect(columns, `${name}.${field.name}`).toContain(toColumn(field.name));
  }
});

it('changes several items with one update of the website', async () => {
  await publishBasics(api);
  const [good, incomplete] = [newId(), newId()];
  await api.put(`/items/news/${good}`, { version: 0, values: values('news', samples.news) });
  await api.put(`/items/news/${incomplete}`, { version: 0, values: values('news', { title: 'No date' }) });
  const overview = async () => (await api.get('/overview')).json<any>();
  const names = (rows: any[]) => rows.filter((row) => row.collection === 'news').map((row) => row.id).sort();
  expect(names((await overview()).waiting)).toEqual([good, incomplete].sort());

  const bulk = async (action: string, ids = [good, incomplete]) => (await api.post('/items/news/bulk', { action, ids })).json<any>();
  expect(await bulk('publish')).toMatchObject({ status: 'committed', failed: [{ id: incomplete, message: 'Fill in the marked fields to publish.' }] });
  expect(github.site().news).toMatchObject([{ id: good }]);
  expect(await overview()).toMatchObject({ published: expect.arrayContaining([expect.objectContaining({ id: good, status: 'published' })]) });
  expect(names((await overview()).waiting)).toEqual([incomplete]);

  expect(await bulk('remove')).toMatchObject({ status: 'committed', failed: [] });
  expect(github.site().news).toHaveLength(0);
  expect(await bulk('restore', [good])).toMatchObject({ status: 'unchanged', failed: [] });
  expect(await bulk('purge')).toMatchObject({ failed: [{ id: good }] });
  for (const body of [{ action: 'toString', ids: [good] }, { action: 'publish', ids: [] }, { action: 'publish', ids: Array(11).fill(good) }]) {
    expect((await api.post('/items/news/bulk', body)).status).toBe(400);
  }
});

describe.each(kinds)('%s', (name) => {
  const id = newId();
  const url = `/items/${name}/${id}`;

  it('goes through its whole life', async () => {
    await publishBasics(api);
    const sample = values(name, samples[name]);

    const created = await (await api.put(url, { version: 0, values: sample })).json<any>();
    expect(created).toMatchObject({ version: 1, status: 'draft' });
    expect(created.values).toMatchObject(samples[name]);
    expect(github.site()[name]).toHaveLength(0);

    const published = await api.post(`${url}/publish`);
    expect(await published.json()).toMatchObject({ status: 'committed' });
    expect(github.site()[name]).toMatchObject([{ id, ...samples[name] }]);

    const title = collections[name].titleField;
    const edited = await (await api.put(url, { version: 1, values: { ...sample, [title]: 'Edited' } })).json<any>();
    expect(edited.status).toBe('changed');
    await api.post('/sync');
    expect(github.text).not.toContain('Edited');

    await api.post(`${url}/unpublish`);
    expect(github.site()[name]).toHaveLength(0);
    expect(await (await api.get(`/items/${name}`)).json()).toMatchObject([{ id, title: 'Edited', status: 'draft' }]);

    await api.post(`${url}/publish`);
    await api.delete(url);
    expect(github.site()[name]).toHaveLength(0);
    expect(await (await api.get(`/items/${name}`)).json()).toHaveLength(0);
    expect(await (await api.get(`/items/${name}?trash=1`)).json()).toHaveLength(1);

    await api.post(`${url}/restore`);
    expect((await (await api.get(url)).json<any>()).status).toBe('draft');
    expect((await api.delete(`${url}?forever=1`)).status).toBe(404);
    await api.delete(url);
    expect((await api.delete(`${url}?forever=1`)).status).toBe(200);
    expect((await api.get(url)).status).toBe(404);
  });
});

describe('saving', () => {
  it('refuses a stale version and a repeated create', async () => {
    const url = `/items/news/${newId()}`;
    await api.put(url, { version: 0, values: samples.news });
    expect((await api.put(url, { version: 0, values: samples.news })).status).toBe(409);
    expect((await api.put(url, { version: 1, values: samples.news })).status).toBe(200);
    expect((await api.put(url, { version: 1, values: samples.news })).status).toBe(409);
  });

  it('keeps an incomplete draft but refuses to publish it', async () => {
    const url = `/items/publications/${newId()}`;
    expect((await api.put(url, { version: 0, values: { title: 'Only a title' } })).status).toBe(200);
    const response = await api.post(`${url}/publish`);
    expect(response.status).toBe(422);
    expect((await response.json<any>()).error.fields).toMatchObject({ date: expect.any(String), category: expect.any(String) });
  });

  it('gives each item its own address', async () => {
    const [first, second] = [newId(), newId()];
    await api.put(`/items/posts/${first}`, { version: 0, values: samples.posts });
    const other = await (await api.put(`/items/posts/${second}`, { version: 0, values: samples.posts })).json<any>();
    expect(other.slug).toMatch(/^post-title-.+/);
    expect((await api.put(`/items/posts/${second}`, { version: 1, values: { ...samples.posts, slug: 'post-title' } })).status).toBe(422);
  });

  it('treats input as data, not as SQL', async () => {
    const title = "'); DROP TABLE news; --";
    const url = `/items/news/${newId()}`;
    expect((await (await api.put(url, { version: 0, values: { title } })).json<any>()).values.title).toBe(title);
    expect((await api.get('/items/sessions')).status).toBe(404);
  });

  it('keeps a hand-picked order', async () => {
    await publishBasics(api);
    const ids = [newId(), newId(), newId()];
    for (const id of ids) {
      await api.put(`/items/publications/${id}`, { version: 0, values: samples.publications });
      await api.post(`/items/publications/${id}/publish`);
    }
    const order = [ids[1]!, ids[2]!, ids[0]!];
    await api.post('/items/publications/order', { ids: order });
    expect(github.site().publications.map((item) => item.id)).toEqual(order);
    expect((await api.post('/items/news/order', { ids: [] })).status).toBe(400);
  });

  it('refuses a file that does not exist', async () => {
    expect((await api.put(`/items/news/${newId()}`, { version: 0, values: { ...samples.news, image: newId() } })).status).toBe(422);
  });
});

describe('publishing', () => {
  const add = async (own: Record<string, unknown> = {}) => {
    const id = newId();
    await api.put(`/items/news/${id}`, { version: 0, values: { ...samples.news, ...own } });
    return id;
  };

  it('never sends drafts, and says nothing when nothing changed', async () => {
    await publishBasics(api);
    await add({ title: 'Secret draft' });
    expect(await (await api.post('/sync')).json()).toMatchObject({ status: 'unchanged' });
    expect(github.text).not.toContain('Secret draft');
    expect(github.authorization).toBe('Bearer github-token');
  });

  it('retries when the branch moved, and always ends with the full state', async () => {
    await publishBasics(api);
    const id = await add();
    github.conflicts = 2;
    expect(await (await api.post(`/items/news/${id}/publish`)).json()).toMatchObject({ status: 'committed' });
  });

  it('two publishes at once both reach the site', async () => {
    await publishBasics(api);
    const ids = [await add({ title: 'One' }), await add({ title: 'Two' })];
    await Promise.all(ids.map((id) => api.post(`/items/news/${id}/publish`)));
    expect(github.site().news.map((item) => item.title).sort()).toEqual(['One', 'Two']);
  });

  it('records a failure, keeps the live site and can be repaired', async () => {
    await publishBasics(api);
    const before = github.text;
    const id = await add();
    github.failWith = 401;
    const response = await api.post(`/items/news/${id}/publish`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'failed', error: expect.stringContaining('token') });
    expect(github.text).toBe(before);
    expect(await (await api.get('/status')).json()).toMatchObject({ state: 'failed' });
    github.failWith = 0;
    await api.post('/sync');
    expect(github.site().news).toHaveLength(1);
  });

  it('shows drafts only in the private preview', async () => {
    await publishBasics(api);
    await add({ title: 'Secret draft' });
    expect(JSON.stringify(await (await api.get('/preview')).json())).toContain('Secret draft');
    expect((await call('/api/admin/preview')).status).toBe(401);
  });
});

describe('files', () => {
  it('stay private until something public uses them', async () => {
    await publishBasics(api);
    const media = await (await upload(cookie, '/media', imageForm())).json<any>();
    const file = `/media/${media.id}/480.png`;
    expect((await call(file)).status).toBe(404);
    expect((await api.get(file)).status).toBe(200);

    const id = newId();
    await api.put(`/items/news/${id}`, { version: 0, values: { ...samples.news, image: media.id } });
    expect((await call(file)).status).toBe(404);
    await api.post(`/items/news/${id}/publish`);
    const response = await call(file);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
    expect(github.site().media[media.id]).toMatchObject({ alt: 'A photo' });

    expect((await api.delete(`/media/${media.id}`)).status).toBe(409);
    await api.post(`/items/news/${id}/unpublish`);
    expect((await call(file)).status).toBe(404);
    await api.put(`/items/news/${id}`, { version: 1, values: samples.news });
    expect((await api.delete(`/media/${media.id}`)).status).toBe(204);
    expect(await env.FILES_KV.list()).toMatchObject({ keys: [] });
  });

  it('keep a video with its first frame, and send it in parts', async () => {
    const video = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4]);
    const form = imageForm();
    form.append('file', new File([video], 'video.mp4'));
    form.set('sizes', JSON.stringify([{ name: '480.png', width: 480, height: 320 }, { name: 'video.mp4', width: 1600, height: 1000 }]));
    const media = await (await upload(cookie, '/media', form)).json<any>();
    expect(media).toMatchObject({ kind: 'image', width: 480, variants: [{ name: '480.png' }, { name: 'video.mp4' }] });
    const part = (range: string) => call(`/api/admin/media/${media.id}/video.mp4`, { headers: { Cookie: cookie, Range: range } });
    const response = await part('bytes=12-13');
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(response.headers.get('Content-Range')).toBe('bytes 12-13/16');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    expect((await part('bytes=-2')).headers.get('Content-Range')).toBe('bytes 14-15/16');
    expect((await part('bytes=99-')).status).toBe(416);
    expect((await call(`/media/${media.id}/video.mp4`)).status).toBe(404);
  });

  it('are found inside article text', async () => {
    const media = await (await upload(cookie, '/media', imageForm())).json<any>();
    const body = { type: 'doc', content: [{ type: 'figure', attrs: { mediaId: media.id, caption: '' } }] };
    await api.put(`/items/posts/${newId()}`, { version: 0, values: { ...samples.posts, body } });
    expect((await api.delete(`/media/${media.id}`)).status).toBe(409);
  });

  const html = new TextEncoder().encode('<script>alert(1)</script>');
  it.each([
    ['a script named as an image', html, '480.png'],
    ['an SVG', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), '480.svg'],
    ['a PDF named as an image', pdf, '480.png'],
    ['a path in the name', png, '../480.png'],
    ['a QuickTime file named as a video', new TextEncoder().encode('....ftypqt  '), 'video.mp4'],
    ['a QuickTime name', new TextEncoder().encode('....ftypisom'), 'video.mov'],
  ])('refuse %s', async (_, bytes, name) => {
    expect((await upload(cookie, '/media', imageForm(bytes, name))).status).toBe(415);
  });

  it('refuse uploads that are too large or would pass the free limit', async () => {
    expect((await call('/api/admin/media', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://cms.example.com', 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': '99000000' }, body: 'x' })).status).toBe(413);
    await env.DB.prepare("INSERT INTO media (id, kind, filename, size, variants, created_at, updated_at) VALUES ('big', 'pdf', 'big.pdf', 900000000, '[]', '', '')").run();
    expect((await upload(cookie, '/media', imageForm())).status).toBe(413);
  });
});

describe('resume', () => {
  const form = (text: string, keep = false, name = 'cv.pdf', type = 'application/pdf') => {
    const data = new FormData();
    data.append('file', new File([text], name, { type }));
    if (keep) data.append('keep', '1');
    return data;
  };
  const send = async (text: string, keep = false) => (await upload(cookie, '/resumes', form(`%PDF-1.7 ${text}`, keep))).json<any>();
  const live = async () => (await call('/resume.pdf')).text();
  const stored = async () => (await env.FILES_KV.list()).keys.map(({ name }) => name);
  /** Storage where one operation fails. */
  const broken = (method: 'get' | 'put' | 'delete', result: () => unknown) => new Proxy(env.FILES_KV, {
    get: (target, name) => (name === method ? result : (target as any)[name].bind(target)),
  });
  const sendWith = async (files: KVNamespace, text: string) => {
    const body = new Response(form(`%PDF-1.7 ${text}`));
    const bytes = await body.arrayBuffer();
    return call('/api/admin/resumes', { method: 'POST', body: bytes, headers: {
      Cookie: cookie, Origin: 'https://cms.example.com', 'Content-Type': body.headers.get('Content-Type')!, 'Content-Length': String(bytes.byteLength),
    } }, { FILES_KV: files });
  };

  it('is live at one address as soon as it is uploaded', async () => {
    await publishBasics(api);
    expect((await call('/resume.pdf')).status).toBe(404);
    expect(github.site().hasResume).toBe(false);
    await send('first');
    expect(github.site().hasResume).toBe(true);
    const response = await call('/resume.pdf');
    expect(await response.text()).toContain('first');
    expect(response.headers.get('Content-Disposition')).toMatch(/^inline/);
    expect((await call('/resume.pdf?download')).headers.get('Content-Disposition')).toMatch(/^attachment/);
    expect((await call('/resume.pdf', { headers: { 'If-None-Match': response.headers.get('ETag')! } })).status).toBe(304);
  });

  it('replaces the old one and frees its storage', async () => {
    await publishBasics(api);
    await send('first');
    const { id, pending } = await send('second');
    expect(pending).toBe(0);
    expect(await live()).toContain('second');
    expect(await stored()).toEqual([`resumes/${id}.pdf`]);
    expect(await (await api.get('/resumes')).json()).toMatchObject([{ id, isActive: true }]);
    expect((await api.delete(`/resumes/${id}`)).status).toBe(409);
  });

  it('keeps the old one when asked, and can go back to it', async () => {
    await publishBasics(api);
    const first = await send('first');
    const second = await send('second', true);
    expect(await stored()).toHaveLength(2);
    await api.post(`/resumes/${first.id}/activate`);
    expect(await live()).toContain('first');
    expect((await api.delete(`/resumes/${second.id}`)).status).toBe(204);
    expect(await stored()).toEqual([`resumes/${first.id}.pdf`]);
  });

  it.each([
    ['cannot be saved', () => broken('put', async () => { throw new Error('no'); })],
    ['cannot be read back', () => broken('get', async () => null)],
    ['comes back damaged', () => broken('get', async () => new Response('%PDF-1.7 other').body)],
  ])('stays when the new one %s', async (_, files) => {
    await publishBasics(api);
    const { id } = await send('first');
    expect((await sendWith(files(), 'second')).status).toBeGreaterThanOrEqual(500);
    expect(await live()).toContain('first');
    expect(await stored()).toEqual([`resumes/${id}.pdf`]);
  });

  it('remembers an old file that could not be removed', async () => {
    await publishBasics(api);
    await send('first');
    const response = await sendWith(broken('delete', async () => { throw new Error('no'); }), 'second');
    expect(await response.json()).toMatchObject({ pending: 1 });
    expect(await live()).toContain('second');
    expect(await stored()).toHaveLength(2);
    expect(await (await api.get('/storage')).json()).toMatchObject({ pending: 1 });
    expect(await (await api.post('/storage/retry')).json()).toEqual({ pending: 0 });
    expect(await stored()).toHaveLength(1);
    expect(await live()).toContain('second');
  });

  it.each([
    ['text named as a PDF', form('not a pdf')],
    ['a PDF with another name', form('%PDF-1.7', false, 'cv.exe')],
    ['a PDF with another type', form('%PDF-1.7', false, 'cv.pdf', 'text/html')],
  ])('refuses %s', async (_, data) => {
    expect((await upload(cookie, '/resumes', data)).status).toBe(415);
  });
});

describe('storage', () => {
  const add = async () => (await (await upload(cookie, '/media', imageForm())).json<any>()).id as string;

  it('shows what uses each file and deletes only what nothing uses', async () => {
    await publishBasics(api);
    const [unused, inNews, inTrash, inText] = [await add(), await add(), await add(), await add()];
    const [news, trashed] = [newId(), newId()];
    await api.put(`/items/news/${news}`, { version: 0, values: { ...samples.news, image: inNews } });
    await api.post(`/items/news/${news}/publish`);
    // The working copy no longer uses the file, but the public copy does.
    await api.put(`/items/news/${news}`, { version: 1, values: samples.news });
    await api.put(`/items/projects/${trashed}`, { version: 0, values: { ...samples.projects, thumbnail: inTrash } });
    await api.delete(`/items/projects/${trashed}`);
    await api.put(`/items/posts/${newId()}`, { version: 0, values: { ...samples.posts, body: { type: 'doc', content: [{ type: 'gallery', attrs: { mediaIds: [inText] } }] } } });

    const { media } = await (await api.get('/storage')).json<any>();
    const usage = Object.fromEntries(media.map((item: any) => [item.id, item.usage.map((use: any) => [use.collection, use.trashed])]));
    expect(usage).toEqual({ [unused]: [], [inNews]: [['news', false]], [inTrash]: [['projects', true]], [inText]: [['posts', false]] });

    const result = await (await api.post('/storage/delete', { ids: [unused, inNews, inTrash, inText] })).json();
    expect(result).toEqual({ deleted: [unused], pending: 0 });
    expect((await env.FILES_KV.list()).keys).toHaveLength(3);
    expect((await call(`/media/${inNews}/480.png`)).status).toBe(200);
  });

  it('deletes nothing while the website is behind', async () => {
    await publishBasics(api);
    const id = await add();
    github.failWith = 500;
    await api.post('/sync');
    expect((await api.post('/storage/delete', { ids: [id] })).status).toBe(409);
    github.failWith = 0;
    await api.post('/sync');
    expect(await (await api.post('/storage/delete', { ids: [id] })).json()).toMatchObject({ deleted: [id] });
  });

  it('finds files without a record, but not those of a running upload', async () => {
    const id = await add();
    const old = { metadata: { size: 5, at: Date.now() - 7_200_000 } };
    await env.FILES_KV.put(`media/${newId()}/480.png`, 'stray', old);
    await env.FILES_KV.put(`resumes/${newId()}.pdf`, 'stray', old);
    await env.FILES_KV.put(`media/${newId()}/480.png`, 'running', { metadata: { size: 7, at: Date.now() } });
    await env.FILES_KV.put('something-else', 'not ours', old);
    expect(await (await api.get('/storage/leftovers')).json()).toEqual({ count: 2, size: 10 });
    expect(await (await api.post('/storage/leftovers/delete')).json()).toEqual({ deleted: 2, pending: 0 });
    expect((await env.FILES_KV.list()).keys).toHaveLength(3);
    expect((await api.get(`/media/${id}/480.png`)).status).toBe(200);
  });

  it('never removes a listed file that has a record', async () => {
    const id = await add();
    await env.DB.prepare("INSERT INTO pending_deletes VALUES (?, '')").bind(`media/${id}/480.png`).run();
    await api.post('/storage/retry');
    expect((await api.get(`/media/${id}/480.png`)).status).toBe(200);
  });

  it('is only for the administrator', async () => {
    for (const path of ['/storage', '/storage/leftovers']) expect((await call(`/api/admin${path}`)).status).toBe(401);
    for (const path of ['/storage/delete', '/storage/retry', '/storage/leftovers/delete']) expect((await call(`/api/admin${path}`, { method: 'POST' })).status).toBe(401);
  });
});

describe('contact form', () => {
  const good = { name: 'Visitor', email: 'visitor@example.com', subject: 'Hello', message: 'A real message.', website: '', elapsed: 9000 };
  let ip = 0;
  const send = (body: unknown, origin = siteOrigin, address = `10.0.0.${++ip}`) => call('/api/contact', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': address }, body: JSON.stringify(body),
  });
  const stored = async () => (await api.get('/messages')).json<any[]>();

  it('stores a message only the administrator can read', async () => {
    const response = await send(good);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(siteOrigin);
    const [message] = await stored();
    expect(message).toMatchObject({ name: 'Visitor', isRead: false });
    expect((await call('/api/admin/messages')).status).toBe(401);
    await api.patch(`/messages/${message.id}`, { isRead: true });
    expect((await stored())[0].isRead).toBe(true);
    await api.delete(`/messages/${message.id}`);
    expect(await stored()).toHaveLength(0);
  });

  it('refuses other sites and bad input, and drops spam quietly', async () => {
    const other = await send(good, 'https://evil.example');
    expect(other.status).toBe(403);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect((await send({ ...good, email: 'nope' })).status).toBe(422);
    expect((await send({ ...good, message: 'x'.repeat(5001) })).status).toBe(422);
    expect((await send({ ...good, website: 'spam' })).status).toBe(200);
    expect((await send({ ...good, elapsed: 100 })).status).toBe(200);
    expect(await stored()).toHaveLength(0);
  });

  it('limits how often one visitor can write', async () => {
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await send(good, siteOrigin, '10.9.9.9')).status);
    expect(statuses).toContain(429);
  });
});

it('makes a backup that restores, without sessions', async () => {
  await publishBasics(api);
  await api.put(`/items/posts/${newId()}`, { version: 0, values: { ...samples.posts, title: "It's a draft" } });
  await api.put(`/items/publications/${newId()}`, { version: 0, values: samples.publications });
  const sql = await (await api.get('/backup')).text();
  expect(sql).not.toContain('token_hash');
  await env.DB.prepare('DELETE FROM posts').run();
  await env.DB.prepare('DELETE FROM publications').run();
  for (const line of sql.split('\n').filter((entry) => entry.startsWith('INSERT'))) await env.DB.prepare(line).run();
  expect(await (await api.get('/items/posts')).json()).toMatchObject([{ title: "It's a draft" }]);
  expect(await (await api.get('/overview')).json()).toMatchObject({ unreadMessages: 0 });
});
