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
    'categories', 'media', 'resumes', 'contact_messages', 'publish_history', 'sessions']) await env.DB.prepare(`DELETE FROM ${table}`).run();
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
  const send = async (text: string) => {
    const form = new FormData();
    form.append('file', new File([`%PDF-1.7 ${text}`], 'cv.pdf'));
    return (await (await upload(cookie, '/resumes', form)).json<{ id: string }>()).id;
  };

  it('serves the active version at one address', async () => {
    await publishBasics(api);
    const first = await send('first');
    expect((await call('/resume.pdf')).status).toBe(404);
    expect(github.site().hasResume).toBe(false);
    await api.post(`/resumes/${first}/activate`);
    expect(github.site().hasResume).toBe(true);
    const response = await call('/resume.pdf');
    expect(await response.text()).toContain('first');
    expect(response.headers.get('Content-Disposition')).toMatch(/^inline/);
    expect((await call('/resume.pdf?download')).headers.get('Content-Disposition')).toMatch(/^attachment/);
    expect((await call('/resume.pdf', { headers: { 'If-None-Match': response.headers.get('ETag')! } })).status).toBe(304);

    const second = await send('second');
    await api.post(`/resumes/${second}/activate`);
    expect(await (await call('/resume.pdf')).text()).toContain('second');
    expect(await (await api.get('/resumes')).json()).toHaveLength(2);
    expect((await api.delete(`/resumes/${second}`)).status).toBe(409);
    expect((await api.delete(`/resumes/${first}`)).status).toBe(204);
  });

  it('must be a real PDF', async () => {
    const form = new FormData();
    form.append('file', new File(['not a pdf'], 'cv.pdf'));
    expect((await upload(cookie, '/resumes', form)).status).toBe(415);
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
