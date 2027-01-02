import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import preact from '@astrojs/preact';
import type { AstroIntegration } from 'astro';
import { defineConfig } from 'astro/config';
import { homepage } from '../package.json';

// GitHub Actions passes the address that GitHub Pages reports, so a renamed repository or an own domain just works.
const url = new URL(process.env.SITE_URL || homepage);

/** The site used to live under /home/. GitHub Pages has no server redirects, so each old page address gets a small page that forwards. */
const oldAddresses: AstroIntegration = {
  name: 'old-addresses',
  hooks: {
    'astro:build:done': ({ dir, pages }) => {
      if (url.pathname !== '/') return;
      for (const { pathname } of pages.filter((page) => !page.pathname.startsWith('404'))) {
        const target = url.href + pathname;
        const folder = new URL(`home/${pathname}`, dir);
        mkdirSync(folder, { recursive: true });
        writeFileSync(new URL('index.html', folder), `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>This page has moved</title><link rel="canonical" href="${target}"><script>location.replace('/${pathname}' + location.search + location.hash)</script><meta http-equiv="refresh" content="0; url=/${pathname}"><p>This page has moved to <a href="/${pathname}">${target}</a>.</p></html>\n`);
      }
    },
  },
};

export default defineConfig({
  site: url.origin,
  base: url.pathname,
  trailingSlash: 'always',
  outDir: process.env.SITE_OUT ?? '../dist',
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  integrations: [preact(), oldAddresses],
  vite: { resolve: { alias: { '#content': fileURLToPath(new URL(process.env.SITE_CONTENT ?? '../content/site.json', import.meta.url)) } } },
});
