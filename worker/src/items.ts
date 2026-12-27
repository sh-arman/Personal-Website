import {
  collections, encodeValue, isJsonKind, parseItem, slugify, storedFields, toColumn, type Collection, type CollectionName,
} from '../../shared/schema.ts';
import type { Env } from './env.ts';
import { ApiError, notFound, now } from './errors.ts';

export type Values = Record<string, unknown>;
interface Row extends Values {
  id: string; slug: string; version: number; published_version: number | null; published_data: string | null;
  published_at: string | null; updated_at: string; deleted_at: string | null; sort_order: number;
}
export type ItemStatus = 'draft' | 'published' | 'changed';

// Table and column names below only ever come from shared/schema.ts, never from a request.

const statusOf = (row: Row): ItemStatus =>
  row.published_data === null ? 'draft' : row.published_version === row.version ? 'published' : 'changed';

function decode(collection: Collection, row: Row): Values {
  return Object.fromEntries(collection.fields.map((field) => {
    if (field.kind === 'category') return [field.name, row.category_name ?? ''];
    if (field.kind === 'tags') return [field.name, JSON.parse(String(row.tag_names ?? '[]'))];
    const value = row[toColumn(field.name)];
    if (field.kind === 'boolean') return [field.name, value === 1];
    if (isJsonKind(field.kind)) return [field.name, value === null ? null : JSON.parse(String(value))];
    return [field.name, value ?? null];
  }));
}

const selectFrom = (collection: Collection) => collection.name === 'posts'
  ? `SELECT posts.*, (SELECT name FROM categories WHERE id = posts.category_id) AS category_name,
      (SELECT json_group_array(name) FROM (SELECT tags.name FROM post_tags JOIN tags ON tags.id = post_tags.tag_id
        WHERE post_tags.post_id = posts.id ORDER BY post_tags.position)) AS tag_names FROM posts`
  : `SELECT * FROM ${collection.name}`;

const describe = (collection: Collection, row: Row) => ({
  id: row.id, slug: row.slug, version: row.version, status: statusOf(row), values: decode(collection, row),
  publishedAt: row.published_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
});

async function getRow(env: Env, collection: Collection, id: string) {
  const row = await env.DB.prepare(`${selectFrom(collection)} WHERE ${collection.name}.id = ?`).bind(id).first<Row>();
  if (!row) throw notFound();
  return row;
}

export const getItem = async (env: Env, name: CollectionName, id: string) =>
  describe(collections[name], await getRow(env, collections[name], id));

/** Short rows for the dashboard list. One person writes this content, so the list stays small. */
export async function listItems(env: Env, name: CollectionName, trashed: boolean) {
  const collection = collections[name];
  const extra = [collection.dateField, collection.filterField].filter((field) => field !== undefined && !(name === 'posts' && field === 'category')) as string[];
  const columns = ['id', 'slug', 'version', 'published_version', 'published_at', 'updated_at', 'deleted_at', 'sort_order',
    'published_data IS NOT NULL AS is_public', `${toColumn(collection.titleField)} AS title`,
    ...extra.map((field) => `${toColumn(field)} AS "${field}"`),
    ...(name === 'posts' ? ['(SELECT name FROM categories WHERE id = posts.category_id) AS category'] : []),
    ...(collection.fields.some((field) => field.name === 'featured') ? ['featured'] : [])];
  const order = collection.orderable ? 'sort_order' : `${toColumn(collection.dateField!)} DESC, updated_at DESC`;
  const { results } = await env.DB.prepare(
    `SELECT ${columns.join(', ')} FROM ${name} WHERE deleted_at IS ${trashed ? 'NOT NULL' : 'NULL'} ORDER BY ${order} LIMIT 1000`,
  ).all<Row & { is_public: number; title: string; featured?: number }>();
  return results.map((row) => ({
    id: row.id, title: row.title, updatedAt: row.updated_at, featured: row.featured === 1,
    status: row.is_public ? (row.published_version === row.version ? 'published' : 'changed') : 'draft',
    date: collection.dateField ? row[collection.dateField] : '',
    filter: collection.filterField ? row[collection.filterField] ?? '' : '',
  }));
}

async function pickSlug(env: Env, collection: Collection, id: string, asked: string, title: string) {
  const taken = async (slug: string) =>
    Boolean(await env.DB.prepare(`SELECT 1 FROM ${collection.name} WHERE slug = ? AND id <> ?`).bind(slug, id).first());
  if (asked) {
    if (await taken(asked)) throw new ApiError(422, 'invalid', 'Check the marked fields.', { slug: 'Another item already uses this address.' });
    return asked;
  }
  const base = slugify(title) || id.slice(0, 8);
  return (await taken(base)) ? `${base}-${id.slice(0, 6)}` : base;
}

function relationStatements(env: Env, id: string, values: Values) {
  const db = env.DB;
  const tags = values.tags as string[];
  const upsert = (table: 'tags' | 'categories', name: string) =>
    db.prepare(`INSERT INTO ${table} (id, slug, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (slug) DO NOTHING`)
      .bind(crypto.randomUUID(), slugify(name), name, now());
  return {
    before: slugify(String(values.category)) ? [upsert('categories', String(values.category))] : [],
    after: [
      db.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(id),
      ...tags.flatMap((tag, position) => [
        upsert('tags', tag),
        db.prepare('INSERT INTO post_tags (post_id, tag_id, position) SELECT ?, id, ? FROM tags WHERE slug = ?').bind(id, position, slugify(tag)),
      ]),
      db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)'),
      db.prepare('DELETE FROM categories WHERE id NOT IN (SELECT category_id FROM posts WHERE category_id IS NOT NULL)'),
    ],
  };
}

/** Saves the working copy. `version` 0 creates; any other value must match what the editor loaded. */
export async function saveItem(env: Env, name: CollectionName, id: string, version: number, input: Values) {
  const collection = collections[name];
  const { values, errors, valid } = parseItem(collection, input);
  if (!valid) throw new ApiError(422, 'invalid', 'Check the marked fields.', errors);
  const slug = collection.singleton ? name : await pickSlug(env, collection, id, String(values.slug ?? ''), String(values[collection.titleField]));

  const fields = storedFields(collection);
  const columns = ['slug', ...fields.map((field) => toColumn(field.name)), 'updated_at'];
  const params: unknown[] = [slug, ...fields.map((field) => encodeValue(field, values[field.name])), now()];
  const relations = name === 'posts' ? relationStatements(env, id, values) : { before: [], after: [] };
  const categorySlug = name === 'posts' ? [slugify(String(values.category))] : [];
  const categoryQuery = '(SELECT id FROM categories WHERE slug = ?)';

  const write = version === 0
    ? env.DB.prepare(
      `INSERT INTO ${name} (${[...columns, ...(name === 'posts' ? ['category_id'] : []), 'id', 'created_at', 'sort_order'].join(', ')})
       VALUES (${[...columns.map(() => '?'), ...(name === 'posts' ? [categoryQuery] : []), '?', '?'].join(', ')},
         (SELECT COALESCE(MIN(sort_order), 1) - 1 FROM ${name}))`,
    ).bind(...params, ...categorySlug, id, now())
    : env.DB.prepare(
      `UPDATE ${name} SET ${[...columns.map((column) => `${column} = ?`), ...(name === 'posts' ? [`category_id = ${categoryQuery}`] : [])].join(', ')},
       version = version + 1 WHERE id = ? AND version = ? AND deleted_at IS NULL`,
    ).bind(...params, ...categorySlug, id, version);

  try {
    if (version > 0) {
      // Checked before the batch too, so a stale editor cannot change the tags of a newer version.
      const row = await getRow(env, collection, id);
      if (row.version !== version || row.deleted_at) throw staleItem();
    }
    const results = await env.DB.batch([...relations.before, write, ...relations.after]);
    if (!results[relations.before.length]!.meta.changes) throw staleItem();
  } catch (error) {
    const message = String(error);
    if (message.includes('FOREIGN KEY')) throw new ApiError(422, 'invalid', 'A chosen file or publication no longer exists. Pick it again.');
    if (message.includes('UNIQUE') || message.includes('PRIMARY KEY')) throw staleItem();
    throw error;
  }
  return getItem(env, name, id);
}

const staleItem = () => new ApiError(409, 'stale', 'This item was changed somewhere else. Reload it before saving.');

/** Copies the working copy to the public copy, after the full set of checks. */
export async function publishItem(env: Env, name: CollectionName, id: string) {
  const collection = collections[name];
  const row = await getRow(env, collection, id);
  if (row.deleted_at) throw new ApiError(409, 'in_trash', 'Restore this item before publishing it.');
  const { values, errors, valid } = parseItem(collection, { ...decode(collection, row), slug: row.slug }, true);
  if (!valid) throw new ApiError(422, 'invalid', 'Fill in the marked fields to publish.', errors);
  const { meta } = await env.DB.prepare(
    `UPDATE ${name} SET published_data = ?, published_version = version, published_at = ? WHERE id = ? AND version = ?`,
  ).bind(JSON.stringify({ ...values, slug: row.slug }), now(), id, row.version).run();
  if (!meta.changes) throw staleItem();
}

const clearPublic = 'published_data = NULL, published_version = NULL, published_at = NULL';

export async function unpublishItem(env: Env, name: CollectionName, id: string) {
  if (collections[name].singleton) throw new ApiError(400, 'not_allowed', 'This page is always public.');
  await getRow(env, collections[name], id);
  await env.DB.prepare(`UPDATE ${name} SET ${clearPublic} WHERE id = ?`).bind(id).run();
}

/** Moves an item to the trash and reports whether it was public. */
export async function trashItem(env: Env, name: CollectionName, id: string) {
  if (collections[name].singleton) throw new ApiError(400, 'not_allowed', 'This item cannot be deleted.');
  const row = await getRow(env, collections[name], id);
  await env.DB.prepare(`UPDATE ${name} SET ${clearPublic}, deleted_at = ? WHERE id = ? AND deleted_at IS NULL`).bind(now(), id).run();
  return row.published_data !== null;
}

export async function restoreItem(env: Env, name: CollectionName, id: string) {
  const { meta } = await env.DB.prepare(`UPDATE ${name} SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL`).bind(id).run();
  if (!meta.changes) throw notFound();
}

export async function purgeItem(env: Env, name: CollectionName, id: string) {
  const { meta } = await env.DB.prepare(`DELETE FROM ${name} WHERE id = ? AND deleted_at IS NOT NULL`).bind(id).run();
  if (!meta.changes) throw notFound();
}

export async function reorderItems(env: Env, name: CollectionName, ids: unknown) {
  if (!collections[name].orderable) throw new ApiError(400, 'not_allowed', 'This list is sorted by date.');
  if (!Array.isArray(ids) || ids.length > 1000 || ids.some((id) => typeof id !== 'string')) throw new ApiError(400, 'invalid', 'The new order is not valid.');
  await env.DB.prepare(
    `UPDATE ${name} SET sort_order = (SELECT key FROM json_each(?1) WHERE value = ${name}.id) WHERE id IN (SELECT value FROM json_each(?1))`,
  ).bind(JSON.stringify(ids)).run();
}

export const workingRows = async (env: Env, name: CollectionName) => {
  const { results } = await env.DB.prepare(`${selectFrom(collections[name])} WHERE deleted_at IS NULL`).all<Row>();
  return results.map((row) => ({ id: row.id, slug: row.slug, sortOrder: row.sort_order, publishedAt: row.updated_at, ...decode(collections[name], row) }));
};
