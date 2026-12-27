import { fileURLToPath } from 'node:url';
import preact from '@astrojs/preact';
import { defineConfig } from 'astro/config';

// Set both of these if you move to your own domain.
export default defineConfig({
  site: process.env.SITE_ORIGIN ?? 'https://sh-arman.github.io',
  base: process.env.SITE_BASE ?? '/website',
  trailingSlash: 'always',
  outDir: process.env.SITE_OUT ?? '../dist',
  devToolbar: { enabled: false },
  integrations: [preact()],
  vite: { resolve: { alias: { '#content': fileURLToPath(new URL(process.env.SITE_CONTENT ?? '../content/site.json', import.meta.url)) } } },
});
