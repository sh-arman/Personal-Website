// Runs the real backend locally on a throwaway database, with a stand-in for GitHub.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = 8788;
const githubPort = 8799;
const state = mkdtempSync(join(tmpdir(), 'cms-e2e-'));
const wrangler = join(import.meta.dirname, '../node_modules/.bin/wrangler');
const config = ['-c', join(import.meta.dirname, '../worker/wrangler.jsonc')];
const run = (...args) => execFileSync(wrangler, [...args, ...config, '--persist-to', state], { stdio: ['ignore', 'ignore', 'inherit'] });

let text = '';
let commits = 0;
const sha = () => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
createServer(async (request, response) => {
  const send = (status, body) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(typeof body === 'string' ? body : JSON.stringify(body));
  if (request.url === '/content') return send(200, text || 'null');
  if (request.url.includes('/actions/runs')) return send(200, { workflow_runs: [{ status: 'completed', conclusion: 'success', path: '.github/workflows/deploy-site.yml', html_url: '' }] });
  if (request.method !== 'PUT') return text ? send(200, { sha: sha() }) : send(404, {});
  let body = '';
  for await (const chunk of request) body += chunk;
  text = Buffer.from(JSON.parse(body).content, 'base64').toString();
  return send(200, { commit: { sha: `commit${++commits}` } });
}).listen(githubPort);

const time = Math.floor(Date.now() / 1000);
const session = createHash('sha256').update('e2e-session').digest('hex');
const seed = execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/content-to-sql.ts'), '--with-drafts'], { encoding: 'utf8' });
const seedFile = join(state, 'seed.sql');
writeFileSync(seedFile, `${seed}\nINSERT INTO sessions VALUES ('${session}', 'admin@example.com', ${time}, ${time}, ${time + 7200});\n`);
run('d1', 'migrations', 'apply', 'DB', '--local');
run('d1', 'execute', 'DB', '--local', '--file', seedFile);

const server = spawn(wrangler, ['dev', ...config, '--persist-to', state, '--port', String(port), '--show-interactive-dev-session=false',
  '--var', 'ADMIN_EMAIL:admin@example.com', 'GOOGLE_CLIENT_ID:client-id', 'GOOGLE_CLIENT_SECRET:client-secret', 'GITHUB_TOKEN:token',
  `GITHUB_API_URL:http://localhost:${githubPort}`], { stdio: 'inherit' });
const stop = () => { server.kill('SIGTERM'); process.exit(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
