import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectionNames, collections, storedFields, toColumn, type CollectionName } from '../../shared/schema.ts';
import { call, client, connectDrive, fakeDrive, fakeGitHub, imageForm, pdf, png, publishBasics, signIn, siteOrigin, stubFetch, upload, values } from './helpers.ts';

let cookie: string;
let api: ReturnType<typeof client>;
let github: ReturnType<typeof fakeGitHub>;
let drive: ReturnType<typeof fakeDrive>;
const newId = () => crypto.randomUUID();
const paragraph = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

beforeEach(async () => {
  for (const table of ['post_tags', 'tags', 'posts', 'projects', 'publications', 'news', 'experience', 'education', 'achievements', 'profile', 'settings',
    'categories', 'media', 'resumes', 'contact_messages', 'publish_history', 'sessions', 'drive_files', 'drive_connection']) await env.DB.prepare(`DELETE FROM ${table}`).run();
  cookie = await signIn();
  api = client(cookie);
  github = fakeGitHub();
  drive = fakeDrive();
  stubFetch(github, drive);
  await connectDrive(cookie);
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
    expect(drive.files.size).toBe(0);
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
  ])('refuse %s', async (_, bytes, name) => {
    expect((await upload(cookie, '/media', imageForm(bytes, name))).status).toBe(415);
  });

  it('refuse uploads that are too large', async () => {
    expect((await call('/api/admin/media', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://cms.example.com', 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': '99000000' }, body: 'x' })).status).toBe(413);
  });
});

describe('Google Drive', () => {
  const connection = () => env.DB.prepare('SELECT * FROM drive_connection').first<{ folder_id: string; refresh_token: string }>();
  const storage = async () => (await api.get('/storage')).json<any>();
  const addPublicImage = async () => {
    await publishBasics(api);
    const media = await (await upload(cookie, '/media', imageForm())).json<any>();
    const id = newId();
    await api.put(`/items/news/${id}`, { version: 0, values: { ...samples.news, image: media.id } });
    await api.post(`/items/news/${id}/publish`);
    return `/media/${media.id}/480.png`;
  };

  it('asks for the chosen folder only, and keeps the access encrypted', async () => {
    const { google, result } = await connectDrive(cookie);
    expect(result).toBe('connected');
    expect(Object.fromEntries(google.searchParams)).toMatchObject({ scope: 'https://www.googleapis.com/auth/drive.file', access_type: 'offline', trigger_onepick: 'true', code_challenge_method: 'S256' });
    expect(drive.tokenRequest.get('code_verifier')!.length).toBeGreaterThan(40);
    expect(await connection()).toMatchObject({ folder_id: drive.folder });
    expect((await connection())!.refresh_token).not.toContain('drive-refresh');
    expect(drive.files.size).toBe(0);
    expect(await storage()).toMatchObject({ state: 'connected', folderUrl: `https://drive.google.com/drive/folders/${drive.folder}` });
    expect(JSON.stringify(await storage())).not.toContain('refresh');
  });

  it('can only be connected by the administrator', async () => {
    expect((await call('/auth/drive')).status).toBe(401);
    expect((await call('/api/admin/storage')).status).toBe(401);
    const before = await connection();
    const forged = await call('/auth/callback?state=x&code=c&picked_file_ids=folder-of-someone-else', { headers: { Cookie: '__Host-drive=y.z', 'CF-Connecting-IP': '10.2.2.2' } });
    expect(forged.headers.get('Location')).toBe('/admin/?login=failed');
    expect(await connection()).toEqual(before);
  });

  it('refuses a folder it cannot use, and keeps the old one', async () => {
    const before = await connection();
    expect((await connectDrive(cookie, 'folder-of-someone-else')).result).toBe('folder');
    expect((await connectDrive(cookie, '')).result).toBe('folder');
    drive.permissionIds = ['owner', 'anyoneWithLink'];
    expect((await connectDrive(cookie)).result).toBe('shared');
    expect(await connection()).toEqual(before);
    expect(drive.files.size).toBe(0);
  });

  it('warns when Google limits how long the access lasts', async () => {
    drive.tokens.refresh_token_expires_in = 604_799;
    expect((await connectDrive(cookie)).result).toBe('temporary');
  });

  it('gives files names people can read', async () => {
    await upload(cookie, '/media', imageForm());
    expect([...drive.files.values()].map(({ name }) => name)).toEqual(['photo-480.png']);
  });

  it('refuses uploads until it is connected', async () => {
    await env.DB.prepare('DELETE FROM drive_connection').run();
    expect(await storage()).toMatchObject({ state: 'none' });
    expect((await upload(cookie, '/media', imageForm())).status).toBe(503);
    expect(await (await api.get('/media')).json()).toEqual([]);
  });

  it('keeps public files online when access is lost, and works again after reconnecting', async () => {
    const file = await addPublicImage();
    await call(file);
    await call(file);
    expect(drive.downloads).toBe(1);

    drive.revoked = true;
    await env.DB.prepare('UPDATE drive_connection SET refresh_token = ?').bind('00.00').run();
    expect((await api.get(file)).status).toBe(503);
    expect(await storage()).toMatchObject({ state: 'lost' });
    expect((await upload(cookie, '/media', imageForm())).status).toBe(503);
    expect((await call(file)).status).toBe(200);

    drive.revoked = false;
    expect((await connectDrive(cookie)).result).toBe('connected');
    expect(new Uint8Array(await (await api.get(file)).arrayBuffer())).toEqual(png);
  });

  it('notices when Google ends the access, but not when Google is only busy', async () => {
    // A new connection has no access token in memory yet, so the first use asks Google for one.
    drive.tokens.access_token = undefined;
    expect((await upload(cookie, '/media', imageForm())).status).toBe(503);
    expect(await storage()).toMatchObject({ state: 'connected' });
    drive.revoked = true;
    expect((await upload(cookie, '/media', imageForm())).status).toBe(503);
    expect(await storage()).toMatchObject({ state: 'lost' });
  });

  it.each([
    [403, 'storageQuotaExceeded', 413, 'full'],
    [404, 'notFound', 409, 'Choose a folder again'],
    [500, 'backendError', 503, 'Try again'],
  ])('explains a %s %s and keeps no half upload', async (status, reason, expected, message) => {
    drive.refuse = { status, reason };
    const response = await upload(cookie, '/media', imageForm());
    expect(response.status).toBe(expected);
    expect(await response.text()).toContain(message);
    expect(await (await api.get('/media')).json()).toEqual([]);
  });

  it('answers "not found" for a file that was removed in Drive', async () => {
    const file = await addPublicImage();
    drive.files.clear();
    expect((await call(file)).status).toBe(404);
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

it('makes a backup that restores, without sessions or the access to Drive', async () => {
  await publishBasics(api);
  await upload(cookie, '/media', imageForm());
  await api.put(`/items/posts/${newId()}`, { version: 0, values: { ...samples.posts, title: "It's a draft" } });
  await api.put(`/items/publications/${newId()}`, { version: 0, values: samples.publications });
  const sql = await (await api.get('/backup')).text();
  expect(sql).not.toContain('token_hash');
  expect(sql).not.toContain('refresh_token');
  expect(sql).toContain('INTO drive_files');
  await env.DB.prepare('DELETE FROM posts').run();
  await env.DB.prepare('DELETE FROM publications').run();
  for (const line of sql.split('\n').filter((entry) => entry.startsWith('INSERT'))) await env.DB.prepare(line).run();
  expect(await (await api.get('/items/posts')).json()).toMatchObject([{ title: "It's a draft" }]);
  expect(await (await api.get('/overview')).json()).toMatchObject({ unreadMessages: 0 });
});
