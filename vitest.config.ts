import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', include: ['shared/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'] } },
      {
        plugins: [cloudflareTest(async () => ({
          wrangler: { configPath: './worker/wrangler.jsonc' },
          miniflare: {
            r2Buckets: [],
            bindings: {
              TEST_MIGRATIONS: await readD1Migrations('./worker/migrations'),
              ADMIN_EMAIL: 'admin@example.com',
              GOOGLE_CLIENT_ID: 'client-id',
              GOOGLE_CLIENT_SECRET: 'client-secret',
              GITHUB_TOKEN: 'github-token',
            },
          },
        }))],
        test: { name: 'worker', include: ['worker/test/**/*.test.ts'], setupFiles: ['./worker/test/setup.ts'] },
      },
    ],
  },
});
