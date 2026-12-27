/**
 * Turns content/site.json into SQL that fills an empty database. Used for the first setup, and to rebuild
 * the public content after a loss. Usage: node scripts/content-to-sql.ts [--with-drafts] > file.sql
 */
import { readFileSync } from 'node:fs';
import type { MediaItem, SiteContent } from '../shared/content.ts';
import { collectionNames, collections, emptyItem, encodeValue, slugify, storedFields, toColumn, type CollectionName } from '../shared/schema.ts';

type Entry = Record<string, unknown> & { id: string; slug: string; publishedAt: string };
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const quote = (value: unknown) =>
  value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
const insert = (table: string, row: Record<string, unknown>) =>
  `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(quote).join(', ')});`;

const content: SiteContent = read('../content/site.json');
const drafts: Partial<Record<CollectionName, Entry[]>> = process.argv.includes('--with-drafts') ? read('../worker/seed/drafts.json') : {};
const created = new Date().toISOString();
const lines: string[] = [];

for (const item of Object.values(content.media) as MediaItem[]) {
  lines.push(insert('media', {
    id: item.id, kind: item.kind, filename: item.filename, size: item.size, width: item.width, height: item.height,
    variants: JSON.stringify(item.variants), alt: item.alt, caption: item.caption, is_public: 1, created_at: created, updated_at: created,
  }));
}
const labels = (table: string, names: string[]) => [...new Map(names.map((name) => [slugify(name), name]))]
  .filter(([slug]) => slug).forEach(([slug, name]) => lines.push(insert(table, { id: `${table}-${slug}`, slug, name, created_at: created })));
labels('categories', content.posts.map((post) => post.category));
labels('tags', content.posts.flatMap((post) => post.tags));

const order: CollectionName[] = ['publications', ...collectionNames.filter((name) => name !== 'publications')];
for (const name of order) {
  const collection = collections[name];
  const published = collection.singleton
    ? [{ ...content[name], id: name, slug: name, publishedAt: created } as unknown as Entry]
    : (content[name] as unknown as Entry[]);
  const add = (entry: Entry, position: number, isPublic: boolean) => {
    const { id, publishedAt, ...values } = { ...emptyItem(collection), ...entry };
    const paperExists = content.publications.some((paper) => paper.id === values.publicationId);
    if (name === 'projects' && !paperExists) values.publicationId = null;
    lines.push(insert(name, {
      id, slug: entry.slug,
      ...Object.fromEntries(storedFields(collection).map((field) => [toColumn(field.name), encodeValue(field, values[field.name])])),
      ...(name === 'posts' && slugify(String(values.category)) ? { category_id: `categories-${slugify(String(values.category))}` } : {}),
      sort_order: position, version: 1, published_version: isPublic ? 1 : null,
      published_data: isPublic ? JSON.stringify(values) : null, published_at: isPublic ? publishedAt : null,
      created_at: created, updated_at: created,
    }));
    if (name === 'posts') {
      (values.tags as string[]).forEach((tag, i) => lines.push(insert('post_tags', { post_id: id, tag_id: `tags-${slugify(tag)}`, position: i })));
    }
  };
  published.forEach((entry, i) => add(entry, i, true));
  drafts[name]?.forEach((entry, i) => add(entry, published.length + i, false));
}
if (content.hasResume) {
  lines.push('-- The resume file itself is not in the repository. Upload it again in the Resume Manager.');
}
console.log(lines.join('\n'));
