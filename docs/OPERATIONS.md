# Running the website

## Update content

Use the dashboard. **Save draft** keeps a change private. **Publish** puts it online, usually within two minutes. The menu shows whether the last publish is live.

- Images: drop them in the media library or in any image field. They are resized to WebP automatically.
- Pictures that come with the site (paper figures, the DynamicMac video, university logos) are listed in `site/src/figures.ts`. A file you choose in the dashboard replaces them.
- PDFs: 10 MB for a resume, 19 MB for other files.
- Resume: uploading a new PDF replaces the current one. The old file is deleted only after the new one is saved, read back and online. Tick **Keep the current resume** to keep it as an older version.
- Storage: the **Storage** page lists every file, what uses it, and what is safe to delete. A file that any item uses, even one in the trash, cannot be deleted. **Check for leftover files** finds files without a record.
- The blog section and its menu entry appear once the first article is published.

## Update the code

Open a pull request. The checks run by themselves, and merging to `main` deploys the website. If `admin/`, `worker/`, `shared/` or `site/src/components/` changed, also run [Deploy backend](https://github.com/sh-arman/sh-arman.github.io/actions/workflows/deploy-backend.yml). It applies new database migrations first.

**What a backend deployment leaves alone:** secrets and variables you added in Cloudflare, custom domains, the database and the stored files. It checks this itself: it stops before changing anything if the database or file store is not the one in use, compares the settings before and after, and tests the database connection and the Google sign-in address at the end. The run's summary lists what was kept. It never deletes a database, a file store or a secret.

**What it sets every time**, from `worker/wrangler.jsonc`: `SITE_URL`, `GITHUB_REPO`, `GITHUB_BRANCH`, `GITHUB_API_URL`, the rate limits, the workers.dev address, preview addresses (off) and logging. Change those in the file, not in Cloudflare.

Add migrations as new numbered files in `worker/migrations/`. Never edit one that has already run.

## Rename the repository or use your own domain

GitHub Pages addresses follow the repository name, and **old addresses stop working**. After a rename or a new domain, run **Deploy website** and then **Deploy backend**. Both pick up the new address. The publishing token keeps working. Update links on LinkedIn, Google Scholar and your CV yourself.

The site lived under `/website/`, then `/Personal-Website/`, then `/home/` until January 2027. The build adds a small forwarding page for each old address (`oldAddresses` in `site/astro.config.ts`). Do not create a repository with one of those names and GitHub Pages: it would replace them.

## Change the dashboard's address

The address is `https://<Worker name>.<account subdomain>.workers.dev/admin/`. The website stores it in `content/site.json` (`apiOrigin`) for the contact form, files and the `/admin/` shortcut.

1. In Google, add the new address, ending in `/auth/callback`, to the client's redirect addresses. Keep the old one for now.
2. In Cloudflare, rename the Worker or change the account subdomain. The database, files and secrets belong to the Worker and the account, not to the address. The next deployment checks that they are all still there.
3. If the Worker was renamed, change `name` in `worker/wrangler.jsonc` to match, and `apiOrigin` in `content/site.json`. Merge, then run **Deploy backend**. The deployment stops if the two do not match the Cloudflare account.
4. Sign in at the new address and publish anything once. Then remove the old redirect address in Google.

## Go back to an earlier version

- **One item:** choose **Unpublish**, or edit it and publish again. Deleted items can be restored from the trash.
- **The website:** in [Deploy website](https://github.com/sh-arman/sh-arman.github.io/actions/workflows/deploy-site.yml), open the last good run and choose **Re-run all jobs**. For a code change, revert its pull request.
- **The backend:** in Cloudflare, open **admin**, then **Deployments**, and roll back to an earlier version. This does not undo migrations.
- **The database:** D1 keeps 7 days of history on the free plan. `npx wrangler d1 time-travel restore personal-website --timestamp=<time>`

## Back up and restore

**Back up:** The **Overview** page has a **Download a backup** link. The file holds every draft, item and message, so keep it private. It does not hold images and PDFs, so keep your originals. Everything public is also in `content/site.json`, with its full history.

**Restore** into an empty database with the migrations applied:

```
npx wrangler d1 execute personal-website --remote --file backup-2026-01-01.sql
```

D1 refuses single statements over 100 KB, so an extremely long article may need Time Travel instead. Without a backup, `npm run --silent seed:sql > seed.sql` rebuilds everything public from `content/site.json`.

## Settings

| Where | Name | Purpose |
|---|---|---|
| Cloudflare, secret | `ADMIN_EMAIL` | The only account that may sign in |
| Cloudflare, secret | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| Cloudflare, secret | `GITHUB_TOKEN` | Publishing. Fine-grained, this repository only, Contents: read and write |
| GitHub, secret | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploying the backend |
| GitHub, variable | `USE_R2` | Set to `true` to store new files in R2 |
| `package.json` | `homepage` | The website's address for local work. Deployments ask GitHub Pages for the real one |

## Switch file storage to R2

R2's free allowance is larger (10 GB), but **Cloudflare asks for a payment method to enable it, and use above the allowance is charged.** The backend stops uploads at 9 GB to stay inside it.

1. In Cloudflare, open **R2** and complete its sign-up.
2. Add **Workers R2 Storage: Edit** to the Cloudflare token from the setup guide.
3. In GitHub, add the repository variable `USE_R2` with the value `true`, then run **Deploy backend**.

New files go to R2. Existing files stay in KV and keep working. Leave the variable on from then on.

## Free limits

| Service | Free allowance | What happens at the limit |
|---|---|---|
| Workers | 100,000 requests a day | Images, the CV link and the contact form pause until the next day. The website stays up |
| D1 | 500 MB, 100,000 rows written a day | Saving pauses until the next day |
| KV | 1 GB, 1,000 writes and 100,000 reads a day | Uploads or images pause until the next day |
| GitHub Pages and Actions | Free for public repositories | |

On the free plans, reaching a limit pauses the service. It does not create a bill.

## Privacy

GitHub Pages on a free account needs a public repository, so the code and all published content are visible, **including the history of anything you once published.** Unpublishing removes it from the website but not from the history. Drafts, messages and secrets never enter the repository.

## Email notifications

Contact messages appear only in the dashboard. Sending email needs your own domain or an outside service, so it is not included. A free route, once you own a domain on Cloudflare, is Email Routing with the Worker's `send_email` binding.
