import type { MediaItem, SiteContent } from '../../shared/content.ts';
import { collectionNames, collections, mediaIdsIn, type CollectionName } from '../../shared/schema.ts';
import { digest, toBase64, toHex } from './crypto.ts';
import type { Env } from './env.ts';
import { ApiError, log, now } from './errors.ts';
import { workingRows, type Values } from './items.ts';
import { mediaByIds } from './media.ts';

const contentPath = 'content/site.json';
interface Entry extends Values { id: string; slug: string; sortOrder: number; publishedAt: string }

function sortEntries(name: CollectionName, entries: Entry[]) {
  const { orderable, dateField } = collections[name];
  // Text dates sort correctly as they are. Something still in progress comes first.
  const dateOf = (entry: Entry) => (entry.current ? '9999' : String(entry[dateField ?? ''] ?? ''));
  return entries.sort((a, b) => (orderable
    ? a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)
    : dateOf(b).localeCompare(dateOf(a)) || b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)));
}

async function publicEntries(env: Env): Promise<Entry[][]> {
  const results = await env.DB.batch<{ id: string; sort_order: number; published_at: string; published_data: string }>(
    collectionNames.map((name) => env.DB.prepare(
      `SELECT id, sort_order, published_at, published_data FROM ${name} WHERE published_data IS NOT NULL AND deleted_at IS NULL`,
    )),
  );
  return results.map(({ results: rows }) => rows.map((row) => ({
    ...JSON.parse(row.published_data), id: row.id, sortOrder: row.sort_order, publishedAt: row.published_at,
  })));
}

/** `public` reads only published copies. `preview` reads working copies and is only ever sent to the administrator. */
export async function buildContent(env: Env, apiOrigin: string, mode: 'public' | 'preview'): Promise<SiteContent> {
  const groups = mode === 'public'
    ? await publicEntries(env)
    : await Promise.all(collectionNames.map((name) => workingRows(env, name) as Promise<Entry[]>));
  const resume = await env.DB.prepare('SELECT 1 FROM resumes WHERE is_active = 1').first();

  const content: Record<string, unknown> = { apiOrigin, hasResume: Boolean(resume) };
  const mediaIds = new Set<string>();
  collectionNames.forEach((name, i) => {
    const collection = collections[name];
    const entries = sortEntries(name, groups[i]!);
    entries.forEach((entry) => mediaIdsIn(collection, entry).forEach((id) => mediaIds.add(id)));
    const visible = entries.map(({ sortOrder: _, ...entry }) => entry);
    if (!collection.singleton) {
      content[name] = visible;
      return;
    }
    const [entry] = visible;
    if (!entry) throw new ApiError(409, 'not_ready', `Publish the ${collection.label} page first.`);
    const { id: _id, slug: _slug, publishedAt: _publishedAt, ...values } = entry;
    content[name] = values;
  });
  content.media = Object.fromEntries((await mediaByIds(env, [...mediaIds])).map((item): [string, MediaItem] => [item.id, item]));
  return content as unknown as SiteContent;
}

const github = (env: Env, path: string, init: RequestInit = {}) => fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPO}${path}`, {
  ...init,
  headers: {
    Accept: 'application/vnd.github.object+json',
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    'User-Agent': 'personal-website-cms',
    'X-GitHub-Api-Version': '2022-11-28',
  },
  signal: AbortSignal.timeout(15_000),
});

const explain: Record<number, string> = {
  401: 'GitHub refused the publishing token. It may have expired. Create a new one and save it in Cloudflare.',
  403: 'The publishing token is not allowed to change this repository, or GitHub is limiting requests.',
  404: 'The publishing token cannot see the repository or the branch.',
};

/** The id git gives a file with this text, so an unchanged file can be recognised without downloading it. */
async function gitBlobSha(text: string) {
  const bytes = new TextEncoder().encode(text);
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const blob = new Uint8Array(header.length + bytes.length);
  blob.set(header);
  blob.set(bytes, header.length);
  return toHex(await digest('SHA-1', blob));
}

const githubError = (status: number) => new Error(explain[status] ?? `GitHub answered with an error (${status}).`);

/**
 * Commits the full public state. The state is read after the current file id, and GitHub refuses the write if the
 * file changed in between, so two publishes at once can never leave the older one on the site.
 */
async function commitContent(env: Env, readText: () => Promise<string>, message: string) {
  if (!env.GITHUB_TOKEN) {
    await readText();
    throw new Error('The GitHub publishing token is not set yet.');
  }
  for (let attempt = 1; ; attempt++) {
    const current = await github(env, `/contents/${contentPath}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`);
    if (!current.ok && current.status !== 404) throw githubError(current.status);
    const sha = current.ok ? (await current.json<{ sha: string }>()).sha : undefined;
    const text = await readText();
    if (sha === await gitBlobSha(text)) return null;
    const response = await github(env, `/contents/${contentPath}`, {
      method: 'PUT',
      body: JSON.stringify({ message, content: toBase64(text), branch: env.GITHUB_BRANCH, ...(sha ? { sha } : {}) }),
    });
    if (response.ok) return (await response.json<{ commit: { sha: string } }>()).commit.sha;
    if (response.status !== 409 || attempt === 3) throw githubError(response.status);
  }
}

export interface PublishResult { status: 'committed' | 'unchanged' | 'failed'; commitSha: string | null; error: string | null }

/**
 * Sends the public state to GitHub. The database is already saved by now, so a failure here never loses work:
 * it is recorded, the live site keeps its last good version, and the dashboard offers a retry.
 */
export async function syncSite(env: Env, apiOrigin: string, action: string): Promise<PublishResult> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO publish_history (id, action, status, created_at) VALUES (?, ?, 'running', ?)").bind(id, action, now()).run();
  let result: PublishResult;
  let hash: string | null = null;
  try {
    const readText = async () => {
      const content = await buildContent(env, apiOrigin, 'public');
      const text = `${JSON.stringify(content, null, 2)}\n`;
      hash = toHex(await digest('SHA-256', text));
      await env.DB.prepare('UPDATE media SET is_public = (id IN (SELECT value FROM json_each(?)))').bind(JSON.stringify(Object.keys(content.media))).run();
      return text;
    };
    const commitSha = await commitContent(env, readText, `content: ${action}`);
    result = { status: commitSha ? 'committed' : 'unchanged', commitSha, error: null };
  } catch (error) {
    result = { status: 'failed', commitSha: null, error: error instanceof Error ? error.message : 'Publishing failed.' };
    log('publish_failed', { action, message: String(error) });
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE publish_history SET status = ?, content_hash = ?, commit_sha = ?, error = ?, finished_at = ? WHERE id = ?')
      .bind(result.status, hash, result.commitSha, result.error, now(), id),
    env.DB.prepare('DELETE FROM publish_history WHERE id NOT IN (SELECT id FROM publish_history ORDER BY created_at DESC LIMIT 200)'),
  ]);
  return result;
}

/** Where the last publish stands, including the GitHub build that puts it online. */
export async function publishStatus(env: Env) {
  const last = await env.DB.prepare('SELECT status, commit_sha, error, created_at FROM publish_history ORDER BY created_at DESC LIMIT 1')
    .first<{ status: string; commit_sha: string | null; error: string | null; created_at: string }>();
  if (!last) return { state: 'never' as const };
  if (last.status === 'failed') return { state: 'failed' as const, error: last.error, at: last.created_at };
  if (!last.commit_sha || !env.GITHUB_TOKEN) return { state: 'live' as const, at: last.created_at };
  const response = await github(env, `/actions/runs?head_sha=${last.commit_sha}&per_page=10`).catch(() => null);
  const body = response?.ok ? await response.json<{ workflow_runs: { status: string; conclusion: string | null; html_url: string; path: string }[] }>() : null;
  const run = body?.workflow_runs.find((entry) => entry.path.includes('deploy-site'));
  if (!body) return { state: 'unknown' as const, at: last.created_at };
  if (!run || run.status !== 'completed') return { state: 'building' as const, at: last.created_at, url: run?.html_url };
  // A cancelled build was replaced by a newer one, which carries this content too.
  const good = run.conclusion === 'success' || run.conclusion === 'cancelled';
  return { state: good ? 'live' as const : 'build_failed' as const, at: last.created_at, url: run.html_url };
}
