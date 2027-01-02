import type { News, Profile, Project, Publication, SiteContent } from './content.ts';
import { richTextToPlain, type RichNode } from './richText.ts';
import type { CollectionName } from './schema.ts';

/** What search engines and sharing previews see of one public page. The site, its sitemap and the dashboard all read this. */
export interface PageInfo {
  /** Address below the site's own, for example `projects/dynamicmac/`. Empty for the home page. */
  path: string;
  title: string;
  description: string;
  /** Shorter name, for breadcrumbs, lists and the drawn sharing image. */
  label: string;
  /** Uploaded picture to share. Without one, the site draws an image. */
  image: string | null;
  updated: string;
  canonical: string;
  noIndex: boolean;
  /** What to edit in the dashboard to change this page. */
  source: { collection: CollectionName; id: string };
}

/** Cuts at a word, because search results cut there too. */
export function clip(text: string, max = 160) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '')}…`;
}

/** Papers, projects and articles without a picture of their own share a drawn one, with their title. */
export const isDrawn = (page: PageInfo, media: SiteContent['media']) => !page.path.startsWith('news/') && page.path.split('/').length === 3 && !media[page.image ?? ''];

/** The sharing image: an uploaded picture, or the path of one that comes with the site. */
export function shareImageOf(page: Pick<PageInfo, 'path' | 'image'>, { media, settings }: SiteContent, drawn: boolean) {
  const uploaded = media[page.image ?? ''] ?? (drawn ? undefined : media[settings.shareImage ?? '']);
  return uploaded ? { uploaded } : { path: drawn ? `share/${page.path.replace(/\/$/, '')}.jpg` : 'images/share.jpg' };
}

/** Other forms of the name, without those that differ from an earlier one only in capitals. */
export function otherNames({ fullName, alternateNames }: Pick<Profile, 'fullName' | 'alternateNames'>) {
  const seen = new Set([fullName.toLowerCase()]);
  return alternateNames.filter((name) => !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()));
}

export const listOf = (names: string[]) => new Intl.ListFormat('en').format(names);
export const hasProjectPage = (project: Project) => Boolean(project.description || project.problem || project.implementation || project.images.length);
export const publicationPath = (item: Pick<Publication, 'slug'>) => `publications/${item.slug}/`;
export const venueLine = (item: Publication) => [item.venue, item.date.slice(0, 4)].filter(Boolean).join(', ');

/** The published news, newest first, split into the pages of the archive. */
export function newsPages({ news, settings }: Pick<SiteContent, 'news' | 'settings'>): News[][] {
  const size = settings.newsPageSize || 10;
  return Array.from({ length: Math.ceil(news.length / size) }, (_, i) => news.slice(i * size, (i + 1) * size));
}
export const newsPath = (page: number) => `news/${page > 1 ? `${page}/` : ''}`;

export function pagesOf(content: SiteContent): PageInfo[] {
  const { profile, settings, publications, projects, posts } = content;
  const name = profile.fullName;
  const newest = (...lists: { publishedAt: string }[][]) => lists.flat().map((item) => item.publishedAt).sort().at(-1) ?? '';
  const latest = newest(content.news, publications, projects, content.experience, content.education, content.achievements, posts);
  const base = { image: null, canonical: '', noIndex: false };
  const own = (item: { seoTitle: string; seoDescription: string; canonicalUrl: string; noIndex: boolean }, title: string, description: string) => ({
    title: item.seoTitle || `${title} — ${name}`, description: item.seoDescription || clip(description), canonical: item.canonicalUrl, noIndex: item.noIndex,
  });
  const role = [profile.academicStatus, profile.department].filter(Boolean).join(' in ');

  return [
    { ...base, path: '', label: 'Home', title: settings.siteTitle, description: settings.seoDescription, updated: latest, source: { collection: 'settings', id: 'settings' } },
    {
      ...base, path: 'about/', label: 'About', title: `About ${name}${profile.title && ` — ${profile.title}`}`,
      description: `Biography of ${name}${role && `, ${role}`}${profile.university && ` at the ${profile.university}`}: research, experience, education and achievements.`,
      updated: newest(content.experience, content.education, content.achievements), source: { collection: 'profile', id: 'profile' },
    },
    ...newsPages(content).map((_, i) => {
      const label = i ? `News, page ${i + 1}` : 'News';
      return {
        ...base, path: newsPath(i + 1), label, title: `${label} — ${name}`, description: `${label}: papers, talks, positions and other updates from ${name}.`,
        updated: newest(content.news), source: { collection: 'news' as const, id: '' },
      };
    }),
    ...(publications.length ? [{
      ...base, path: 'publications/', label: 'Publications', title: `Publications — ${name}`,
      description: clip(`Research papers by ${name} on ${listOf(profile.researchInterests.slice(0, 3).map((item) => item.label))}, with abstracts, DOIs and citations.`, 200),
      updated: newest(publications), source: { collection: 'publications' as const, id: '' },
    }] : []),
    ...publications.map((item) => ({
      ...own(item, item.title, item.abstract || `${item.category} by ${listOf(item.authors)}. ${venueLine(item)}.`),
      path: publicationPath(item), label: item.title, image: item.image, updated: item.publishedAt, source: { collection: 'publications' as const, id: item.id },
    })),
    ...(projects.length ? [{
      ...base, path: 'projects/', label: 'Projects', title: `Projects — ${name}`,
      description: clip(`Software and research projects by ${name}: ${listOf(projects.map((item) => item.name))}.`),
      updated: newest(projects), source: { collection: 'projects' as const, id: '' },
    }] : []),
    ...projects.filter(hasProjectPage).map((item) => ({
      ...own(item, item.name, item.summary),
      path: `projects/${item.slug}/`, label: item.name, image: item.thumbnail, updated: item.publishedAt, source: { collection: 'projects' as const, id: item.id },
    })),
    ...(content.experience.length ? [{
      ...base, path: 'experience/', label: 'Experience', title: `Experience — ${name}`,
      description: clip(`Work and academic positions of ${name} at ${listOf([...new Set(content.experience.map((item) => item.organization))]).replace(/\.$/, '')}.`),
      updated: newest(content.experience), source: { collection: 'experience' as const, id: '' },
    }] : []),
    ...(posts.length ? [{
      ...base, path: 'blog/', label: 'Blog', title: `Blog — ${name}`, description: `Articles by ${name}.`, updated: newest(posts), source: { collection: 'posts' as const, id: '' },
    }] : []),
    ...posts.map((item) => ({
      ...own(item, item.title, item.excerpt || richTextToPlain(item.body) || item.title),
      path: `blog/${item.slug}/`, label: item.title, image: item.cover, updated: item.publishedAt, source: { collection: 'posts' as const, id: item.id },
    })),
    ...(content.hasResume || profile.externalCvUrl ? [{
      ...base, path: 'cv/', label: 'CV', title: `CV — ${name}`, description: `Curriculum vitae of ${name}, to read here or download as a PDF.`, updated: latest, source: { collection: 'profile' as const, id: 'profile' },
    }] : []),
  ];
}

export interface Finding { path: string; text: string }

const linksIn = (node: RichNode | null): string[] =>
  !node ? [] : [...(node.marks ?? []).flatMap((mark) => (mark.type === 'link' ? [String(mark.attrs?.href)] : [])), ...(node.content ?? []).flatMap(linksIn)];

/** Plain problems worth fixing, never a score. Two items cannot share an address, because the database refuses it. */
export function checkPages(content: SiteContent, siteUrl: string): Finding[] {
  const pages = pagesOf(content);
  const known = new Set(pages.map((page) => page.path));
  const repeated = (page: PageInfo, key: 'title' | 'description') =>
    pages.find((other) => other !== page && other[key].toLowerCase() === page[key].toLowerCase());
  const findings = pages.flatMap((page) => {
    const found: string[] = [];
    if (!page.title.trim()) found.push('The search title is missing.');
    else if (repeated(page, 'title')) found.push(`The same search title is used by “${repeated(page, 'title')!.label}”.`);
    if (!page.description.trim()) found.push('The search description is missing.');
    else if (repeated(page, 'description')) found.push(`The same search description is used by “${repeated(page, 'description')!.label}”.`);
    else if (page.description.length > 200) found.push('The search description is long. Results usually show about the first 160 characters.');
    if (page.noIndex) found.push('Hidden from search engines by your setting.');
    if (page.canonical && page.canonical !== siteUrl + page.path) found.push(`Search engines are told that the main version is ${page.canonical}`);
    return found.map((text) => ({ path: page.path, text }));
  });

  const texts: [string, RichNode | null][] = [
    ['', content.profile.shortBio], ['', content.profile.longBio], ['', content.profile.contactIntro],
    ...content.news.map((item): [string, RichNode | null] => ['news/', item.description]),
    ...content.projects.map((item): [string, RichNode | null] => [hasProjectPage(item) ? `projects/${item.slug}/` : 'projects/', item.description]),
    ...content.projects.flatMap((item): [string, RichNode | null][] => [item.problem, item.implementation].map((doc) => [`projects/${item.slug}/`, doc])),
    ...content.experience.map((item): [string, RichNode | null] => ['experience/', item.description]),
    ...content.posts.map((item): [string, RichNode | null] => [`blog/${item.slug}/`, item.body]),
  ];
  for (const [path, node] of texts) {
    for (const link of linksIn(node)) {
      if (!link.startsWith(siteUrl)) continue;
      const target = link.slice(siteUrl.length).replace(/[?#].*$/, '');
      if (!known.has(target) && !known.has(`${target}/`)) findings.push({ path, text: `A link leads to a page that does not exist: ${link}` });
    }
  }
  return findings;
}

/** Published pictures that nobody using a screen reader, and no search engine, can understand. */
export const withoutAltText = (content: SiteContent) => Object.values(content.media).filter((item) => item.kind === 'image' && !item.alt.trim());

/** Accepts the code alone or the whole tag that Google and Bing offer to copy. */
export const verificationCode = (value: string) => /content=["']([^"']+)["']/.exec(value)?.[1] ?? value.trim();
