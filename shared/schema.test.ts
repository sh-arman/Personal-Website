import { describe, expect, it } from 'vitest';
import { collectionNames, collections, isPartialDate, mediaIdsIn, parseItem, slugify, storedFields, toColumn } from './schema.ts';

const paper = { title: 'A paper', date: '2025', category: 'Journal article' };

it('makes readable slugs', () => {
  expect(slugify('  Crème brûlée: A Study (2025)! ')).toBe('creme-brulee-a-study-2025');
  expect(slugify('你好')).toBe('');
  expect(slugify('a'.repeat(79) + ' bcd')).toHaveLength(79);
});

it.each([['2025', true], ['2025-02', true], ['2024-02-29', true], ['2025-02-29', false], ['2025-13', false], ['25', false], ['', false]])('date %s is valid: %s', (date, valid) => {
  expect(isPartialDate(date)).toBe(valid);
});

describe('parseItem', () => {
  it('keeps known fields only and trims text', () => {
    const { values, valid } = parseItem(collections.publications, { ...paper, title: '  A paper ', isAdmin: true, publishedAt: 'now' });
    expect(valid).toBe(true);
    expect(values.title).toBe('A paper');
    expect(values).not.toHaveProperty('isAdmin');
    expect(values).not.toHaveProperty('publishedAt');
  });
  it('lets a draft be incomplete but not a published item', () => {
    expect(parseItem(collections.publications, { title: 'A paper' }).valid).toBe(true);
    expect(parseItem(collections.publications, { title: 'A paper' }, true).errors).toEqual({ date: 'This is needed.', category: 'This is needed.' });
    expect(parseItem(collections.publications, {}).errors).toHaveProperty('title');
  });
  it('refuses unsafe links, unknown options, wrong types and long text', () => {
    const { errors } = parseItem(collections.publications, { ...paper, title: 'x'.repeat(401), paperUrl: 'javascript:alert(1)', category: 'Novel', authors: 'Me', pdf: '../x', links: [{ label: 'Code' }] });
    expect(Object.keys(errors).sort()).toEqual(['authors', 'category', 'links', 'paperUrl', 'pdf', 'title']);
  });
  it('compares dates of different precision', () => {
    const errors = (startDate: string, endDate: string) => parseItem(collections.education, { degree: 'PhD', startDate, endDate }).errors;
    expect(errors('2024-08', '2024')).toEqual({});
    expect(errors('2024-08', '2024-05')).toHaveProperty('endDate');
  });
  it('merges tags that differ only in case', () => {
    expect(parseItem(collections.posts, { title: 'x', tags: ['AI', 'ai', '  ', 'C++'] }).values.tags).toEqual(['ai', 'C++']);
  });
});

it('finds every media file an item uses', () => {
  const id = (n: number) => `${n}`.repeat(8) + '-1111-1111-1111-111111111111';
  const body = { type: 'doc', content: [{ type: 'figure', attrs: { mediaId: id(2), caption: '' } }, { type: 'gallery', attrs: { mediaIds: [id(3), id(1)] } }] };
  expect(mediaIdsIn(collections.posts, { cover: id(1), body }).sort()).toEqual([id(1), id(2), id(3)]);
});

it('every collection has a distinct column for each field', () => {
  for (const name of collectionNames) {
    const columns = storedFields(collections[name]).map((field) => toColumn(field.name));
    expect(new Set(columns).size).toBe(columns.length);
  }
});
