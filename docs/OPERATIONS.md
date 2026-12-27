# Running the website

## Update content

Use the dashboard. **Save draft** keeps a change private. **Publish** puts it online, usually within two minutes. The menu shows whether the last publish is live.

- Images: drop them in the media library or in any image field. They are resized to WebP automatically.
- PDFs: 10 MB for a resume, 19 MB for other files.
- The blog section and its menu entry appear once the first article is published.

## Update the code

Open a pull request. The checks run by themselves, and merging to `main` deploys the website. If `admin/`, `worker/`, `shared/` or `site/src/components/` changed, also run [Deploy backend](https://github.com/sh-arman/Personal-Website/actions/workflows/deploy-backend.yml). It applies new database migrations first.

Add migrations as new numbered files in `worker/migrations/`. Never edit one that has already run.

## Rename the repository or use your own domain

GitHub Pages addresses follow the repository name, and **old addresses stop working**. After a rename or a new domain, run **Deploy website** and then **Deploy backend**. Both pick up the new address. The publishing token keeps working. Update links on LinkedIn, Google Scholar and your CV yourself.

## Go back to an earlier version

- **One item:** choose **Unpublish**, or edit it and publish again. Deleted items can be restored from the trash.
- **The website:** in [Deploy website](https://github.com/sh-arman/Personal-Website/actions/workflows/deploy-site.yml), open the last good run and choose **Re-run all jobs**. For a code change, revert its pull request.
- **The backend:** in Cloudflare, open **personal-website-cms**, then **Deployments**, and roll back to an earlier version. This does not undo migrations.
- **The database:** D1 keeps 7 days of history on the free plan. `npx wrangler d1 time-travel restore personal-website --timestamp=<time>`

## Back up and restore

**Back up:** The **Overview** page has a **Download a backup** link. The file holds every draft, item and message, so keep it private. It does not hold images and PDFs, but those are in your Google Drive folder. Everything public is also in `content/site.json`, with its full history.

**Restore** into an empty database with the migrations applied, then connect Google Drive again:

```
npx wrangler d1 execute personal-website --remote --file backup-2026-01-01.sql
```

D1 refuses single statements over 100 KB, so an extremely long article may need Time Travel instead. Without a backup, `npm run --silent seed:sql > seed.sql` rebuilds everything public from `content/site.json`.

## Settings

| Where | Name | Purpose |
|---|---|---|
| Cloudflare, secret | `ADMIN_EMAIL` | The only account that may sign in |
| Cloudflare, secret | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in and Google Drive. After a new client secret, connect Google Drive again |
| Cloudflare, secret | `GITHUB_TOKEN` | Publishing. Fine-grained, this repository only, Contents: read and write |
| GitHub, secret | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploying the backend |
| `package.json` | `homepage` | The website's address for local work. Deployments ask GitHub Pages for the real one |

## Files in Google Drive

Images and PDFs are in the folder you connected on the **Overview** page. You can rename or move the folder and the files in it. The website still finds them.

- **Delete files in the dashboard, not in Drive.** A file deleted in Drive disappears from the website sooner or later. You can bring it back from Drive's trash for 30 days.
- **Keep the folder's sharing on "Restricted".** It also holds files of unpublished drafts and old resumes.
- **Files you add in Drive yourself do not appear in the dashboard.** Upload them there.
- **Do not remove the app from your Google account's connections.** The dashboard would lose the files it already made, and you would have to upload them again.

Google ends the access if it is not used for six months. The Overview page then asks you to connect again. Choose the same folder.

A public file is copied to Cloudflare the first time somebody opens it, and the copy lasts 60 days. Visitors therefore do not wait for Google, and files in use stay online for a while when Drive is not connected. Private files are never copied.

## Free limits

| Service | Free allowance | What happens at the limit |
|---|---|---|
| Workers | 100,000 requests a day | Images, the CV link and the contact form pause until the next day. The website stays up |
| D1 | 500 MB, 100,000 rows written a day | Saving pauses until the next day |
| Google Drive | 15 GB, shared with Gmail and Google Photos | Uploads stop until you free some space |
| KV (copies of public files) | 1 GB, 1,000 writes and 100,000 reads a day | Images and the CV link pause until the next day |
| GitHub Pages and Actions | Free for public repositories | |

On the free plans, reaching a limit pauses the service. It does not create a bill.

## Privacy

GitHub Pages on a free account needs a public repository, so the code and all published content are visible, **including the history of anything you once published.** Unpublishing removes it from the website but not from the history. Drafts, messages and secrets never enter the repository.

## Email notifications

Contact messages appear only in the dashboard. Sending email needs your own domain or an outside service, so it is not included. A free route, once you own a domain on Cloudflare, is Email Routing with the Worker's `send_email` binding.
