// Runs the real backend locally on a throwaway database, with a stand-in for GitHub and Google Drive.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = 8788;
const standInPort = 8799;
const state = mkdtempSync(join(tmpdir(), 'cms-e2e-'));
const wrangler = join(import.meta.dirname, '../node_modules/.bin/wrangler');
const config = ['-c', join(import.meta.dirname, '../worker/wrangler.jsonc')];
const run = (...args) => execFileSync(wrangler, [...args, ...config, '--persist-to', state], { stdio: ['ignore', 'ignore', 'inherit'] });

let text = '';
let commits = 0;
const driveFiles = new Map();
const sha = () => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
createServer(async (request, response) => {
  const send = (status, body) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(typeof body === 'string' ? body : JSON.stringify(body));
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  if (request.url === '/token') return send(200, { access_token: 'drive', refresh_token: 'drive', expires_in: 3600 });
  if (request.url.includes('/drive/v3/files')) {
    const id = request.url.match(/files\/([\w-]+)/)?.[1];
    if (request.method === 'DELETE') return response.writeHead(driveFiles.delete(id) ? 204 : 404).end();
    if (request.method === 'GET') return driveFiles.has(id) ? response.end(driveFiles.get(id)) : send(404, {});
    const newId = id ?? randomUUID();
    driveFiles.set(newId, body);
    if (request.url.startsWith('/upload') && !id) response.setHeader('Location', `http://localhost:${standInPort}/upload/drive/v3/files/${newId}`);
    return send(200, { id: newId });
  }
  if (request.url === '/content') return send(200, text || 'null');
  if (request.url.includes('/actions/runs')) return send(200, { workflow_runs: [{ status: 'completed', conclusion: 'success', path: '.github/workflows/deploy-site.yml', html_url: '' }] });
  if (request.method !== 'PUT') return text ? send(200, { sha: sha() }) : send(404, {});
  text = Buffer.from(JSON.parse(body).content, 'base64').toString();
  return send(200, { commit: { sha: `commit${++commits}` } });
}).listen(standInPort);

const time = Math.floor(Date.now() / 1000);
const session = createHash('sha256').update('e2e-session').digest('hex');
const seed = execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/content-to-sql.ts'), '--with-drafts'], { encoding: 'utf8' });
const seedFile = join(state, 'seed.sql');
writeFileSync(seedFile, `${seed}\nINSERT INTO sessions VALUES ('${session}', 'admin@example.com', ${time}, ${time}, ${time + 7200});\n`);
run('d1', 'migrations', 'apply', 'DB', '--local');
run('d1', 'execute', 'DB', '--local', '--file', seedFile);

const server = spawn(wrangler, ['dev', ...config, '--persist-to', state, '--port', String(port), '--show-interactive-dev-session=false',
  '--var', 'ADMIN_EMAIL:admin@example.com', 'GOOGLE_CLIENT_ID:client-id', 'GOOGLE_CLIENT_SECRET:client-secret', 'GITHUB_TOKEN:token',
  `GITHUB_API_URL:http://localhost:${standInPort}`, `GOOGLE_API_URL:http://localhost:${standInPort}`, `GOOGLE_TOKEN_URL:http://localhost:${standInPort}/token`], { stdio: 'inherit' });
const stop = () => { server.kill('SIGTERM'); process.exit(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
