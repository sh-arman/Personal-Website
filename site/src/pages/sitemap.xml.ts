import type { APIRoute } from 'astro';
import { home, indexedPages } from '../content.ts';

/** Only pages that search engines should show: not hidden ones, and none that names another address as the main one. */
export const GET: APIRoute = () => {
  const urls = indexedPages.filter((page) => !page.canonical || page.canonical === home + page.path)
    .map((page) => `  <url><loc>${home}${page.path}</loc>${page.updated ? `<lastmod>${page.updated.slice(0, 10)}</lastmod>` : ''}</url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
};
