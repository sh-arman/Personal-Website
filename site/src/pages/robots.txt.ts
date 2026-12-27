import type { APIRoute } from 'astro';
import { site } from '../content.ts';

export const GET: APIRoute = ({ site: origin }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL(`${site.base}sitemap.xml`, origin).href}\n`);
