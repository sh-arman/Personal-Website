import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

/*
 * Runs the real deploy script and the real Wrangler against a stand-in for Cloudflare. The stand-in follows the rule
 * that matters here: an upload replaces all bindings, except the types that Wrangler lists in `keep_bindings`.
 */
interface Binding { type: string; name: string; text?: string; [key: string]: unknown }
const root = join(import.meta.dirname, '..');
const name = 'admin';
const accountName = new URL((JSON.parse(readFileSync(join(root, 'content/site.json'), 'utf8')) as { apiOrigin: string }).apiOrigin).hostname.split('.')[1]!;
let bindings: Binding[] | null;
let database: DatabaseSync;
let calls: string[];
let loginWorks: boolean;
let subdomain: string;

const formOf = async (request: IncomingMessage, body: Buffer) =>
  new Response(new Uint8Array(body), { headers: { 'Content-Type': request.headers['content-type']! } }).formData();

const server = createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const body = Buffer.concat(chunks);
  const { pathname } = new URL(request.url!, 'http://localhost');
  const send = (result: unknown, status = 200) => response.writeHead(status, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ success: status < 400, errors: status < 400 ? [] : [{ code: 10007, message: 'not found' }], messages: [], result, result_info: { page: 1, per_page: 100, count: 1, total_count: 1 } }));
  calls.push(`${request.method} ${pathname}`);

  if (pathname === '/api/health') return send({ ok: true });
  if (pathname === '/auth/login') return response.writeHead(302, { Location: loginWorks ? 'https://accounts.google.com/o' : '/admin/?login=setup' }).end();

  const path = pathname.replace('/accounts/account', '');
  const script = `/workers/scripts/${name}`;
  if (path === '/d1/database') return send([{ name: 'personal-website', uuid: 'database-1' }]);
  if (path.startsWith('/d1/database/database-1')) {
    if (request.method === 'GET') return send({ name: 'personal-website', uuid: 'database-1' });
    const { sql, params = [] } = JSON.parse(body.toString()) as { sql: string; params?: string[] };
    try {
      const single = database.prepare(sql.trim());
      const reads = /^(SELECT|PRAGMA)/i.test(sql.trim());
      const results = reads ? single.all(...params) : (database.exec(sql), []);
      return send([{ results, success: true, meta: { duration: 1 } }]);
    } catch (error) { return send(String(error), 400); }
  }
  if (path === '/storage/kv/namespaces') return send([{ id: 'files-1', title: 'personal-website-files' }]);
  if (path === '/workers/subdomain') return send({ subdomain });
  if (path === `${script}/assets-upload-session`) return send({ jwt: 'done', buckets: [] });
  if (path === `${script}/subdomain`) return send({ enabled: true, previews_enabled: false });
  if (path === `/workers/workers/${name}`) return send({ id: name, subdomain: { enabled: true, previews_enabled: false } });
  if (path === `${script}/settings`) return bindings ? send({ bindings }) : send(null, 404);
  if (path === `${script}/secrets`) return send(bindings?.filter(({ type }) => type === 'secret_text').map(({ type, name: secret }) => ({ type, name: secret })));
  if (path === script && request.method === 'PUT' || path === `${script}/versions` && request.method === 'POST') {
    const metadata = JSON.parse(String((await formOf(request, body)).get('metadata'))) as { bindings: Binding[]; keep_bindings?: string[] };
    const kept = bindings?.filter((old) => metadata.keep_bindings?.includes(old.type) && !metadata.bindings.some((added) => added.name === old.name)) ?? [];
    bindings = [...metadata.bindings, ...kept];
    return send({ id: 'version-1', startup_time_ms: 1, resources: { script: { etag: 'etag' }, script_runtime: {} }, metadata: {}, number: 1 });
  }
  if (path === `/workers/services/${name}`) return bindings ? send({ id: name, default_environment: { environment: 'production', script: { last_deployed_from: 'wrangler', tag: '' } } }) : send(null, 404);
  if (path.endsWith('/deployments')) return send({ deployments: [], id: 'deployment-1' });
  return send(request.method === 'GET' ? [] : {});
});

const deploy = async (env: Record<string, string> = {}) => {
  const address = `http://localhost:${(server.address() as AddressInfo).port}`;
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/proxy|^GITHUB_|^CLOUDFLARE|^VITEST|^NODE_OPTIONS/i.test(key)));
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [join(root, 'scripts/deploy-backend.mjs')], {
      env: { ...clean, CI: '1', CLOUDFLARE_API_TOKEN: 'token', CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_API_BASE_URL: address, BACKEND_URL: address, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: tmpdir(), ...env },
    });
    return { ok: true, output: stdout + stderr };
  } catch (error) {
    const { stdout, stderr } = error as { stdout: string; stderr: string };
    return { ok: false, output: stdout + stderr };
  }
};
const settings = () => Object.fromEntries((bindings ?? []).map(({ type, name: key, text }) => [key, text === undefined ? type : `${type}: ${text}`]));
const add = (type: string, values: Record<string, string>) => bindings!.push(...Object.entries(values).map(([key, text]) => (type === 'secret_text' ? { type, name: key } : { type, name: key, text })));

beforeAll(() => new Promise<void>((resolve) => { server.listen(0, resolve); }));
afterAll(() => { server.close(); });
beforeEach(() => {
  calls = [];
  loginWorks = true;
  subdomain = accountName;
  database = new DatabaseSync(':memory:');
  const folder = join(root, 'worker/migrations');
  for (const file of ['0001_initial.sql', '0002_publication_authors.sql', '0003_links_and_second_email.sql']) database.exec(readFileSync(join(folder, file), 'utf8'));
  database.exec(`CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);
    INSERT INTO d1_migrations (name) VALUES ('0001_initial.sql'), ('0002_publication_authors.sql'), ('0003_links_and_second_email.sql');
    INSERT INTO profile (id, slug, full_name, created_at, updated_at) VALUES ('profile', 'profile', 'Test Person', '', '');`);
  bindings = [{ type: 'd1', name: 'DB', id: 'database-1' }, { type: 'kv_namespace', name: 'FILES_KV', namespace_id: 'files-1' }];
});

it('keeps settings, secrets and data over two deployments', async () => {
  add('secret_text', { ADMIN_EMAIL: '', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' });
  add('plain_text', { GITHUB_TOKEN: 'saved-as-text', NOTE: 'added by hand' });
  const first = await deploy();
  expect(first.output).toContain('Saved as Text, change to Secret in Cloudflare: `GITHUB_TOKEN`');
  expect(first.ok).toBe(true);
  const kept = settings();
  expect(kept).toMatchObject({ ADMIN_EMAIL: 'secret_text', GOOGLE_CLIENT_SECRET: 'secret_text', GITHUB_TOKEN: 'plain_text: saved-as-text', NOTE: 'plain_text: added by hand', DB: 'd1', FILES_KV: 'kv_namespace' });
  // Hidden before Wrangler has a chance to print it.
  expect(first.output.indexOf('::add-mask::saved-as-text')).toBe(0);

  const second = await deploy();
  expect(second.output).toContain('All sign-in values are set.');
  expect(settings()).toEqual(kept);
  expect(database.prepare('SELECT full_name FROM profile').all()).toMatchObject([{ full_name: 'Test Person' }]);
  expect(calls.filter((call) => call.startsWith('DELETE'))).toEqual([]);
}, 90_000);

it('fails when a deployment loses a setting', async () => {
  add('plain_text', { GOOGLE_CLIENT_ID: 'saved-as-text' });
  const file = join(root, 'worker/wrangler.jsonc');
  const config = readFileSync(file, 'utf8');
  const copy = join(mkdtempSync(join(tmpdir(), 'config-')), 'wrangler.jsonc');
  writeFileSync(copy, config.replace('"keep_vars": true', '"keep_vars": false').replaceAll('"./', `"${root}/worker/`).replace('"src/index.ts"', `"${root}/worker/src/index.ts"`));
  const { ok, output } = await deploy({ WRANGLER_CONFIG: copy });
  expect(output).toContain('changed settings that it must leave alone: GOOGLE_CLIENT_ID');
  expect(ok).toBe(false);
}, 60_000);

it.each([
  ['another database', () => { bindings![0]!.id = 'database-2'; }, 'connected to another database'],
  ['another file store', () => { bindings![1]!.namespace_id = 'files-2'; }, 'connected to another file store'],
  ['R2 turned off by mistake', () => { bindings!.push({ type: 'r2_bucket', name: 'FILES_R2', bucket_name: 'files' }); }, 'USE_R2 is not "true"'],
])('stops before changing anything: %s', async (_, change, message) => {
  change();
  const { ok, output } = await deploy();
  expect(output).toContain(message);
  expect(ok).toBe(false);
  expect(calls.filter((call) => !call.startsWith('GET'))).toEqual([]);
}, 60_000);

it('stops before changing anything in an account with another address', async () => {
  bindings = null;
  subdomain = 'old-account';
  const { ok, output } = await deploy();
  expect(output).toContain('would put it at https://admin.old-account.workers.dev');
  expect(ok).toBe(false);
  expect(calls.filter((call) => !call.startsWith('GET'))).toEqual([]);
}, 60_000);

it('sets up the backend in an account that has none', async () => {
  bindings = null;
  const { ok, output } = await deploy();
  expect(output).toContain('Still to set in Cloudflare: `ADMIN_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_TOKEN`');
  expect(ok).toBe(true);
}, 90_000);

it('fails when sign-in does not work afterwards', async () => {
  add('secret_text', { ADMIN_EMAIL: '', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GITHUB_TOKEN: '' });
  loginWorks = false;
  expect((await deploy()).output).toContain('Google sign-in does not work');
}, 90_000);
