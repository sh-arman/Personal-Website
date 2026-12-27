// Creates what is missing on Cloudflare, updates the database and deploys the backend. Safe to run again: it never
// deletes a database, a file store or a secret, and it fails when a deployment changed a setting it does not own.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Set USE_R2=true to store new files in R2.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import ts from 'typescript';

const root = join(import.meta.dirname, '..');
const path = (file) => join(root, file);
const configFile = path('worker/wrangler.deploy.jsonc');
const sourceConfig = process.env.WRANGLER_CONFIG ?? path('worker/wrangler.jsonc');
const wrangler = (...args) => execFileSync(path('node_modules/.bin/wrangler'), args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const json = (output) => JSON.parse(output.slice(output.search(/^[[{]/m)));

for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
  if (!process.env[name]) throw new Error(`${name} is missing. See docs/SETUP.md, step 2.`);
}

const { config } = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync(sourceConfig, 'utf8'));
if (process.env.SITE_URL) config.vars.SITE_URL = new URL(`${process.env.SITE_URL.replace(/\/$/, '')}/`).href;
if (process.env.GITHUB_REPOSITORY) config.vars.GITHUB_REPO = process.env.GITHUB_REPOSITORY;
const [database] = config.d1_databases;
const [files] = config.kv_namespaces;
const filesName = `${database.database_name}-files`;

// 1. What is there now
const secretNames = ['ADMIN_EMAIL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GITHUB_TOKEN'];
const apiUrl = process.env.CLOUDFLARE_API_BASE_URL ?? 'https://api.cloudflare.com/client/v4';
async function cloudflare(page) {
  const response = await fetch(`${apiUrl}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}${page}`, {
    // This script waits for Wrangler between requests. A connection kept open would be closed by then.
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, Connection: 'close' },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cloudflare did not answer ${page} (${response.status}). Check the token and its permissions.`);
  return (await response.json()).result;
}
const readBindings = async () => (await cloudflare(`/workers/scripts/${config.name}/settings`))?.bindings ?? [];
// The website names the backend's address. An account with another address is the wrong one.
const { apiOrigin } = JSON.parse(readFileSync(path('content/site.json'), 'utf8'));
if (apiOrigin?.endsWith('.workers.dev')) {
  const { subdomain } = await cloudflare('/workers/subdomain') ?? {};
  const address = `https://${config.name}.${subdomain ?? '(none)'}.workers.dev`;
  if (address !== apiOrigin) throw new Error(`The website expects the backend at ${apiOrigin}, but this Cloudflare account would put it at ${address}. Check the secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, and the subdomain under Workers & Pages. Nothing was changed.`);
}
const before = await readBindings();
// Wrangler prints values that were saved as Text. GitHub hides them from the public log from here on.
const asText = before.filter(({ type, name }) => type === 'plain_text' && secretNames.includes(name));
for (const { text } of asText) if (text) console.log(`::add-mask::${text}`);

// 2. Checks, before anything changes
const useR2 = process.env.USE_R2 === 'true';
if (!useR2 && before.some(({ type }) => type === 'r2_bucket')) {
  throw new Error('The backend uses R2, but the repository variable USE_R2 is not "true". Deploying now would hide the files stored there.');
}
wrangler('deploy', '--dry-run', '-c', sourceConfig, '--outdir', mkdtempSync(join(tmpdir(), 'check-')));

const ensure = (find, create) => {
  const existing = find();
  if (existing) return existing;
  create();
  return find() ?? (() => { throw new Error('Cloudflare did not list the new resource. Run this again in a minute.'); })();
};
const findDatabase = () => json(wrangler('d1', 'list', '--json')).find(({ name }) => name === database.database_name)?.uuid;
const findFiles = () => json(wrangler('kv', 'namespace', 'list')).find(({ title }) => title === filesName)?.id;
const connected = (type) => before.find((binding) => binding.type === type);
database.database_id = ensure(findDatabase, () => {
  if (connected('d1')) throw new Error(`The database "${database.database_name}" is missing. Nothing was changed.`);
  wrangler('d1', 'create', database.database_name);
});
files.id = ensure(findFiles, () => {
  if (connected('kv_namespace')) throw new Error(`The file store "${filesName}" is missing. Nothing was changed.`);
  wrangler('kv', 'namespace', 'create', filesName);
});
const databaseNow = connected('d1');
const filesNow = connected('kv_namespace');
if (databaseNow && (databaseNow.database_id ?? databaseNow.id) !== database.database_id) throw new Error('The backend is connected to another database. Nothing was changed.');
if (filesNow && filesNow.namespace_id !== files.id) throw new Error('The backend is connected to another file store. Nothing was changed.');
if (useR2) {
  if (!wrangler('r2', 'bucket', 'list').includes(filesName)) wrangler('r2', 'bucket', 'create', filesName);
  config.r2_buckets = [{ binding: 'FILES_R2', bucket_name: filesName }];
}
writeFileSync(configFile, JSON.stringify(config, null, 2));

// 3. The database: only migrations that have not run yet, and the first content when it is empty
const remote = ['--remote', '-c', configFile];
const query = (sql) => json(wrangler('d1', 'execute', 'DB', ...remote, '--json', '--command', sql))[0].results[0];
const tables = ['profile', 'settings', 'news', 'publications', 'projects', 'experience', 'education', 'achievements', 'posts', 'media', 'resumes', 'contact_messages'];
const countRows = () => query(`SELECT ${tables.map((table) => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(', ')}`);
const rowsBefore = databaseNow && countRows();
wrangler('d1', 'migrations', 'apply', 'DB', ...remote);
if (!query('SELECT COUNT(*) AS profiles FROM profile').profiles) {
  const seed = join(mkdtempSync(join(tmpdir(), 'seed-')), 'seed.sql');
  writeFileSync(seed, execFileSync(process.execPath, [path('scripts/content-to-sql.ts'), '--with-drafts'], { encoding: 'utf8' }));
  wrangler('d1', 'execute', 'DB', ...remote, '--yes', '--file', seed);
  console.log('The empty database was filled with the content of the website.');
}

// 4. The code
const deployed = wrangler('deploy', '-c', configFile).match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0];
const url = process.env.BACKEND_URL ?? deployed;
if (!url) throw new Error('The deployment did not report an address.');

// 5. Everything that was there must still be there
const after = await readBindings();
const has = (name, type) => after.find((binding) => binding.name === name && binding.type === type);
const lost = before.filter(({ name, type, text }) => {
  const now = has(name, type);
  return !now || (type === 'plain_text' && !(name in config.vars) && now.text !== text);
}).map(({ name }) => name);
if (lost.length) throw new Error(`This deployment changed settings that it must leave alone: ${lost.join(', ')}. Roll back in Cloudflare under Deployments, then report this.`);
const rowsAfter = countRows();

/** A new deployment needs a few seconds to be everywhere. */
async function check(what, page, works) {
  for (let attempt = 1; attempt <= 10; attempt++) {
    if (await fetch(`${url}${page}`, { redirect: 'manual' }).then(works, () => false)) return;
    await wait(3000);
  }
  throw new Error(`The backend was deployed, but ${what} does not work. Roll back in Cloudflare under Deployments.`);
}
await check('the database connection', '/api/health', ({ ok }) => ok);
const missing = secretNames.filter((name) => !after.some((binding) => binding.name === name));
if (!missing.some((name) => name !== 'GITHUB_TOKEN')) await check('Google sign-in', '/auth/login', ({ headers }) => headers.get('Location')?.startsWith('https://accounts.google.com/'));
const list = (names) => names.map((name) => `\`${name}\``).join(', ');
const total = (rows) => Object.values(rows).reduce((sum, count) => sum + count, 0);
const lines = [
  '## The backend is deployed', '',
  `- Dashboard: ${url}/admin/`,
  `- Google redirect address: \`${url}/auth/callback\``,
  `- ${missing.length ? `Still to set in Cloudflare: ${list(missing)} (docs/SETUP.md, step 6)` : 'All sign-in values are set.'}`,
  ...(asText.length ? [`- Saved as Text, change to Secret in Cloudflare: ${list(asText.map(({ name }) => name))}`] : []),
  ...(before.length ? [`- Settings kept: ${list(before.map(({ name }) => name).sort())}`] : []),
  ...(rowsBefore ? [`- Database: the same one, ${total(rowsBefore)} rows before and ${total(rowsAfter)} after`] : []),
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
