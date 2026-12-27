import type { APIRoute } from 'astro';
import { home } from '../content.ts';

/** Crawlers read this only at the root of a host, so it counts once the site has its own domain or is the account's main site. */
export const GET: APIRoute = () => new Response(`User-agent: *\nAllow: /\n\nSitemap: ${home}sitemap.xml\n`);
