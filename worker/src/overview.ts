import { collectionNames, collections, toColumn } from '../../shared/schema.ts';
import type { Env } from './env.ts';
import { storageName, usedBytes } from './files.ts';

const listed = collectionNames.filter((name) => !collections[name].singleton);

const recentLimit = 8;

export async function overview(env: Env) {
  const [counts, recent, history, messages, storage] = await Promise.all([
    env.DB.batch<{ published: number; drafts: number; changed: number }>(listed.map((name) => env.DB.prepare(
      `SELECT COUNT(published_data) AS published, COUNT(*) - COUNT(published_data) AS drafts,
         COALESCE(SUM(published_version <> version), 0) AS changed FROM ${name} WHERE deleted_at IS NULL`,
    ))),
    env.DB.batch<{ id: string; title: string; updatedAt: string }>(collectionNames.map((name) => env.DB.prepare(
      `SELECT id, ${toColumn(collections[name].titleField)} AS title, updated_at AS updatedAt FROM ${name} WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ${recentLimit}`,
    ))),
    env.DB.prepare('SELECT id, action, status, commit_sha AS commitSha, error, created_at AS createdAt FROM publish_history ORDER BY created_at DESC LIMIT 8').all(),
    env.DB.prepare('SELECT COUNT(*) AS unread FROM contact_messages WHERE is_read = 0').first<{ unread: number }>(),
    usedBytes(env),
  ]);
  return {
    counts: listed.map((name, i) => ({ collection: name, ...counts[i]!.results[0]! })),
    recent: recent.flatMap(({ results }, i) => results.map((row) => ({ collection: collectionNames[i]!, ...row })))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, recentLimit),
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
