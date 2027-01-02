import { expect, test } from 'vitest';
import raw from '../content/site.json';
import type { Post, SiteContent } from './content.ts';
import { checkPages, clip, isDrawn, otherNames, pagesOf, shareImageOf, verificationCode } from './seo.ts';

const siteUrl = 'https://example.com/home/';
const load = () => structuredClone(raw) as unknown as SiteContent;
const post = (values: Partial<Post>) => ({ slug: 'one', title: 'One', excerpt: 'About one.', body: null, cover: null, canonicalUrl: '', noIndex: false, publishedAt: '2026-01-01', ...values }) as Post;

test('the published content has nothing to fix, and every page has its own title and description', () => {
  const pages = pagesOf(load());
  for (const key of ['path', 'title', 'description'] as const) expect(new Set(pages.map((page) => page[key])).size).toBe(pages.length);
  expect(checkPages(load(), siteUrl)).toEqual([]);
});

test('search fields replace the automatic texts', () => {
  const content = load();
  content.posts = [post({}), post({ slug: 'two', title: 'Two', seoTitle: 'Better', seoDescription: 'Mine', canonicalUrl: 'https://other.example/', noIndex: true })];
  const [one, two] = pagesOf(content).filter((page) => page.path.startsWith('blog/') && page.path !== 'blog/');
  expect(one).toMatchObject({ title: 'One — Shajedul Hasan Arman', description: 'About one.', canonical: '', noIndex: false });
  expect(two).toMatchObject({ title: 'Better', description: 'Mine', canonical: 'https://other.example/', noIndex: true });
});

test('repeated texts, hidden pages and dead links are reported', () => {
  const content = load();
  const body = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'gone', marks: [{ type: 'link', attrs: { href: `${siteUrl}projects/gone/` } }] },
    { type: 'text', text: 'fine', marks: [{ type: 'link', attrs: { href: `${siteUrl}about/#education` } }] },
  ] }] } as Post['body'];
  content.posts = [post({ body }), post({ slug: 'two', noIndex: true })];
  const texts = checkPages(content, siteUrl).map(({ text }) => text).join('\n');
  expect(texts).toContain('same search title is used by “One”');
  expect(texts).toContain('Hidden from search engines');
  expect(texts).toContain('projects/gone/');
  expect(texts).not.toContain('about/#education');
});

test('a sharing image is the uploaded one, the drawn one or the one for the whole site', () => {
  const content = load();
  const of = (path: string) => { const page = pagesOf(content).find((item) => item.path === path)!; return shareImageOf(page, content, isDrawn(page, content.media)); };
  expect(of('')).toEqual({ path: 'images/share.jpg' });
  expect(of('projects/dynamicmac/')).toEqual({ path: 'share/projects/dynamicmac.jpg' });
  content.projects[0]!.thumbnail = 'picture';
  content.media = { picture: { id: 'picture' } as SiteContent['media'][string] };
  expect(of('projects/dynamicmac/').uploaded?.id).toBe('picture');
});

test('other names are listed once, and a name ending in a period does not end the sentence twice', () => {
  expect(otherNames({ fullName: 'Ada Byron', alternateNames: ['A. Byron', 'ada byron', 'a. byron', 'Ada'] })).toEqual(['A. Byron', 'Ada']);
  const content = load();
  content.experience = [{ ...content.experience[0]!, organization: 'Nextgen Innovation Ltd.' }];
  expect(pagesOf(content).find((page) => page.path === 'experience/')!.description).toMatch(/at Nextgen Innovation Ltd\.$/);
});

test('texts are cut at a word, and a pasted verification tag gives its code', () => {
  expect(clip('one two, three', 9)).toBe('one two…');
  expect(verificationCode('<meta name="msvalidate.01" content="AB12" />')).toBe('AB12');
  expect(verificationCode(' AB12 ')).toBe('AB12');
});

test('every page of the news archive is listed, and shares the picture of the site', () => {
  const content = load();
  content.settings.newsPageSize = Math.ceil(content.news.length / 2);
  const news = pagesOf(content).filter((page) => page.path.startsWith('news/'));
  expect(news.map((page) => page.path)).toEqual(['news/', 'news/2/']);
  expect(new Set(news.map((page) => page.title)).size).toBe(2);
  expect(news.some((page) => isDrawn(page, content.media))).toBe(false);
  content.news = [];
  expect(pagesOf(content).some((page) => page.path.startsWith('news/'))).toBe(false);
});
