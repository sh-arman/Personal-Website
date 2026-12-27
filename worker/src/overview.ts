import { collectionNames, collections, toColumn } from '../../shared/schema.ts';
import type { Env } from './env.ts';
import { storageName, usedBytes } from './files.ts';

const listed = collectionNames.filter((name) => !collections[name].singleton);

const recentLimit = 8;
const status = `CASE WHEN published_data IS NULL THEN 'draft' WHEN published_version = version THEN 'published' ELSE 'changed' END AS status`;
interface Entry { id: string; title: string; status: string; updatedAt: string; publishedAt: string | null }

export async function overview(env: Env) {
  const [counts, recent, history, messages, storage] = await Promise.all([
    env.DB.batch<{ published: number; drafts: number; changed: number }>(listed.map((name) => env.DB.prepare(
      `SELECT COUNT(published_data) AS published, COUNT(*) - COUNT(published_data) AS drafts,
         COALESCE(SUM(published_version <> version), 0) AS changed FROM ${name} WHERE deleted_at IS NULL`,
    ))),
    env.DB.batch<Entry>(collectionNames.map((name) => {
      const rows = (condition: string, order: string) => `SELECT * FROM (SELECT id, ${toColumn(collections[name].titleField)} AS title, ${status}, updated_at AS updatedAt, published_at AS publishedAt
        FROM ${name} WHERE deleted_at IS NULL${condition} ORDER BY ${order} DESC LIMIT ${recentLimit})`;
      return env.DB.prepare([rows('', 'updated_at'), rows(' AND published_version IS NOT version', 'updated_at'), rows(' AND published_at IS NOT NULL', 'published_at')].join(' UNION '));
    })),
    env.DB.prepare('SELECT id, action, status, commit_sha AS commitSha, error, created_at AS createdAt FROM publish_history ORDER BY created_at DESC LIMIT 8').all(),
    env.DB.prepare('SELECT COUNT(*) AS unread FROM contact_messages WHERE is_read = 0').first<{ unread: number }>(),
    usedBytes(env),
  ]);
  const entries = recent.flatMap(({ results }, i) => results.map((row) => ({ collection: collectionNames[i]!, ...row })));
  const newest = (rows: typeof entries, key: 'updatedAt' | 'publishedAt') => rows.sort((a, b) => b[key]!.localeCompare(a[key]!)).slice(0, recentLimit);
  return {
    counts: listed.map((name, i) => ({ collection: name, ...counts[i]!.results[0]! })),
    recent: newest([...entries], 'updatedAt'),
    waiting: newest(entries.filter((row) => row.status !== 'published'), 'updatedAt'),
    published: newest(entries.filter((row) => row.publishedAt), 'publishedAt'),
    history: history.results,
    unreadMessages: messages?.unread ?? 0,
    storage: { ...storage, name: storageName(env) },
  };
}

const backupTables = ['media', 'categories', 'tags', ...['publications', ...collectionNames.filter((name) => name !== 'publications')], 'post_tags', 'resumes', 'contact_messages', 'publish_history'];

/** The whole database as SQL, except sign-in sessions. Load it into an empty, migrated database to restore. */
export async function backupSql(env: Env) {
  const quote = (value: unknown) => (value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
  const results = await env.DB.batch<Record<string, unknown>>(backupTables.map((table) => env.DB.prepare(`SELECT * FROM ${table}`)));
  const lines = results.flatMap(({ results: rows }, i) => rows.map(({ year: _generated, ...row }) =>
    `INSERT OR REPLACE INTO ${backupTables[i]} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(quote).join(', ')});`));
  return `-- Contains private messages and drafts. Do not add this file to the repository.\n${lines.join('\n')}\n`;
}
