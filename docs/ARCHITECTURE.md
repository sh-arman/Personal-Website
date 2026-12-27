# Architecture

```
 Visitor ──► GitHub Pages (static HTML) ──► Worker: images, resume.pdf, contact form
                    ▲
                    │ GitHub Actions builds content/site.json
                    │
 You ──► Worker /admin ──► D1 (drafts and public copies), KV or R2 (files)
                    └────► GitHub: commits content/site.json when you publish
```

| Folder | What it holds |
|---|---|
| `site/` | Public website: Astro, with Preact components rendered to plain HTML at build time |
| `admin/` | Dashboard: Preact and Tiptap, served by the Worker |
| `worker/` | API, Google sign-in, publishing, database migrations: Cloudflare Worker with Hono |
| `shared/` | Field definitions, validation and rich text, used by all three |
| `content/site.json` | Everything public. The dashboard writes it; the site is built from it |
| `legacy/` | The previous version of the website, kept as it was. It is not deployed |

To add a field, add it to `shared/schema.ts`, add a migration for its column, and show it in `site/src/components/`. The form, validation and publishing follow from the schema. For search engines and shared links, see [SEO.md](SEO.md).

## Decisions

**1. Context.** A small HTTP API for one administrator, plus three public routes. Traffic is a few requests a minute. Visitors read static files from GitHub Pages, so the site stays up when the backend is down.

**2. Data.** Each content type has its own table. The columns are the working copy. `published_data` is the exact public copy and changes only on publish, so a draft cannot leak through a half-finished edit. The database itself guarantees unique slugs, valid states and a single active resume. Deleted items go to the trash.

**3. Failures.** Saving and publishing are separate steps. If GitHub is unreachable or the token has expired, the content is already saved, the live site keeps its last version, and the dashboard offers to try again. If a build fails, GitHub Pages keeps serving the last good one.

**4. Authorization.** Every `/api/admin` route passes through one check: a live session whose email equals `ADMIN_EMAIL`. Writes must also come from the dashboard's own origin. The dashboard page itself contains no private data. A private file answers exactly like a missing one.

**5. Repeats and overlaps.** Each publish sends the complete public state, so repeating one changes nothing. An edit carries the version it started from, so a second browser tab cannot silently overwrite the first. GitHub refuses a write based on an old file, and the backend then reads again and retries.

**6. Observability.** Logs are structured and carry a request id, which also appears in error messages. `/api/health` checks the database. Each publish is recorded with its result.

## Security

- Google OpenID Connect with PKCE, state and nonce. Signature, issuer, audience and expiry are checked, and the email must be verified.
- Session cookies are `HttpOnly`, `Secure`, `SameSite=Strict`. They end after 12 hours, or after 2 hours without use. Only a hash is stored.
- The dashboard has a strict content security policy: no inline scripts and no outside scripts.
- Uploads are recognised by their content, not their name. Only JPEG, PNG, WebP and PDF are accepted. Images are re-encoded in the browser, which also removes location data.
- Rich text is stored as a checked document tree, never as HTML.
- The contact form accepts messages only from the public site, with a hidden trap field, a limit per visitor and a daily limit.

## Where this differs from the original plan

**Files are in Workers KV, not R2, by default.** Cloudflare asks for a payment method before it enables R2, and KV does not. KV's free plan holds 1 GB, which is thousands of web-sized images, and the backend stops uploads at 900 MB. R2 is one setting away: see [OPERATIONS.md](OPERATIONS.md#switch-file-storage-to-r2).

**The dashboard lives on the Worker's address.** The session cookie then belongs to the same address as the API, which allows the strictest cookie setting. `/admin/` on the public site forwards there.
