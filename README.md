# Personal website of Shajedul Hasan Arman

An academic website with a private dashboard for editing it.

- **Website:** <https://sh-arman.github.io/Personal-Website/>
- **Dashboard:** `/admin/` on the backend's address, once it is [set up](docs/SETUP.md)

| Guide | For |
|---|---|
| [Setup](docs/SETUP.md) | Connecting Cloudflare, Google sign-in, Google Drive and publishing, step by step |
| [Operations](docs/OPERATIONS.md) | Updating, backups, rollback, settings, limits |
| [Architecture](docs/ARCHITECTURE.md) | How it works, and why |

## Stack

Astro and Preact (static site), Cloudflare Workers with Hono (API), D1 (database), Google Drive (images and PDFs), Tiptap (editor), GitHub Actions and GitHub Pages (hosting). Everything runs on free plans.

## Work on it locally

Needs Node 22.23 or newer.

```
npm ci
npm run dev:site       # website, at the address it prints
npm run dev:backend    # dashboard and API, at http://localhost:8787/admin/
```

For the dashboard, copy `worker/.dev.vars.example` to `worker/.dev.vars`, fill it in, and add `http://localhost:8787/auth/callback` to your Google client. To start with the current content:

```
npm run --silent seed:sql -- --with-drafts > seed.sql.local
npx wrangler d1 execute DB --local -c worker/wrangler.jsonc --file seed.sql.local
```

## Checks

```
npm run typecheck && npm run lint
npm run build && npm run check:site     # production build, broken links
npm test                                # validation, API, sign-in and permissions
npm run test:e2e                        # website and dashboard in a real browser
```

Merging to `main` runs all of these and deploys the website only if they pass.
