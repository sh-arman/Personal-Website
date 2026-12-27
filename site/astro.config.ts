import { fileURLToPath } from 'node:url';
import preact from '@astrojs/preact';
import { defineConfig } from 'astro/config';
import { homepage } from '../package.json';

// GitHub Actions passes the address that GitHub Pages reports, so a renamed repository or an own domain just works.
const url = new URL(process.env.SITE_URL || homepage);

export default defineConfig({
  site: url.origin,
  base: url.pathname,
  trailingSlash: 'always',
  outDir: process.env.SITE_OUT ?? '../dist',
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  integrations: [preact()],
  vite: { resolve: { alias: { '#content': fileURLToPath(new URL(process.env.SITE_CONTENT ?? '../content/site.json', import.meta.url)) } } },
});
