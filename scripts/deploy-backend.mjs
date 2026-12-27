// Creates what is missing on Cloudflare, updates the database and deploys the backend. Safe to run again.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Set USE_R2=true to store new files in R2.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const root = join(import.meta.dirname, '..');
const path = (file) => join(root, file);
const configFile = path('worker/wrangler.deploy.jsonc');
const wrangler = (...args) => execFileSync(path('node_modules/.bin/wrangler'), args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const json = (output) => JSON.parse(output.slice(output.search(/^[[{]/m)));

for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
  if (!process.env[name]) throw new Error(`${name} is missing. See docs/SETUP.md, step 2.`);
}

const { config } = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync(path('worker/wrangler.jsonc'), 'utf8'));
if (process.env.SITE_URL) config.vars.SITE_URL = new URL(`${process.env.SITE_URL.replace(/\/$/, '')}/`).href;
if (process.env.GITHUB_REPOSITORY) config.vars.GITHUB_REPO = process.env.GITHUB_REPOSITORY;
const [database] = config.d1_databases;
const [files] = config.kv_namespaces;
const filesName = `${database.database_name}-files`;

const findDatabase = () => json(wrangler('d1', 'list', '--json')).find(({ name }) => name === database.database_name)?.uuid;
const findFiles = () => json(wrangler('kv', 'namespace', 'list')).find(({ title }) => title === filesName)?.id;
const ensure = (find, create) => {
  const existing = find();
  if (existing) return existing;
  create();
  return find() ?? (() => { throw new Error('Cloudflare did not list the new resource. Run this again in a minute.'); })();
};
database.database_id = ensure(findDatabase, () => wrangler('d1', 'create', database.database_name));
files.id = ensure(findFiles, () => wrangler('kv', 'namespace', 'create', filesName));
if (process.env.USE_R2 === 'true') {
  if (!wrangler('r2', 'bucket', 'list').includes(filesName)) wrangler('r2', 'bucket', 'create', filesName);
  config.r2_buckets = [{ binding: 'FILES_R2', bucket_name: filesName }];
}
writeFileSync(configFile, JSON.stringify(config, null, 2));

const remote = ['--remote', '-c', configFile];
wrangler('d1', 'migrations', 'apply', 'DB', ...remote);
const [{ results }] = json(wrangler('d1', 'execute', 'DB', ...remote, '--json', '--command', 'SELECT count(*) AS profiles FROM profile'));
if (!results[0].profiles) {
  const seed = join(mkdtempSync(join(tmpdir(), 'seed-')), 'seed.sql');
  writeFileSync(seed, execFileSync(process.execPath, [path('scripts/content-to-sql.ts'), '--with-drafts'], { encoding: 'utf8' }));
  wrangler('d1', 'execute', 'DB', ...remote, '--yes', '--file', seed);
  console.log('The empty database was filled with the content of the website.');
}

const url = wrangler('deploy', '-c', configFile).match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0];
if (!url) throw new Error('The deployment did not report an address.');
const present = json(wrangler('secret', 'list', '-c', configFile)).map(({ name }) => name);
const missing = ['ADMIN_EMAIL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GITHUB_TOKEN'].filter((name) => !present.includes(name));
const summary = `## The backend is deployed

- Dashboard: ${url}/admin/
- Google redirect address: \`${url}/auth/callback\`
- ${missing.length ? `Still to set in Cloudflare: ${missing.map((name) => `\`${name}\``).join(', ')} (docs/SETUP.md)` : 'All secrets are set.'}
`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
