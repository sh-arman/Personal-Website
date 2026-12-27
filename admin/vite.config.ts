import { copyFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/admin/',
  build: { outDir: '../worker/public/admin', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 900 },
  plugins: [{
    name: 'copy-asset-rules',
    closeBundle: () => ['_headers', '_redirects'].forEach((file) =>
      copyFileSync(new URL(file, import.meta.url), new URL(`../worker/public/${file}`, import.meta.url))),
  }],
});
