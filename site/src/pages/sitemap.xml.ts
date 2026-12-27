import type { APIRoute } from 'astro';
import { hasProjectPage } from '../components/entries.tsx';
import { cvLinks } from '../components/Sidebar.tsx';
import { content, site } from '../content.ts';

const collections = [content.news, content.publications, content.projects, content.experience, content.education, content.achievements, content.posts];

export const GET: APIRoute = ({ site: origin }) => {
  const newest = collections.flat().map((item) => item.publishedAt).sort().at(-1) ?? '';
  const pages = [
    ['', newest],
    ...(cvLinks(content) ? [['cv/', newest]] : []),
    ...(content.posts.length ? [['blog/', newest]] : []),
    ...content.posts.map((post) => [`blog/${post.slug}/`, post.publishedAt]),
    ...content.projects.filter(hasProjectPage).map((project) => [`projects/${project.slug}/`, project.publishedAt]),
  ];
  const urls = pages.map(([path, date]) =>
    `  <url><loc>${new URL(site.base + path, origin).href}</loc>${date ? `<lastmod>${date.slice(0, 10)}</lastmod>` : ''}</url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
};
