# Setup guide

This connects the private dashboard. It takes about 30 minutes and needs no code and no payment method.
The public website works without any of it, so nothing breaks while you do this.

You need a Google account, a GitHub account and an email address for Cloudflare.

## 1. Create a Cloudflare account

1. Sign up at <https://dash.cloudflare.com/sign-up> and confirm your email. Stay on the **Free** plan.
2. In the menu, open **Workers & Pages** once. If Cloudflare asks you to choose a `workers.dev` subdomain, pick one. It becomes part of the dashboard address.
3. On that page, under **Account Details**, copy the **Account ID**.

## 2. Let GitHub deploy to Cloudflare

1. Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_kv_storage%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=*&zoneId=all&name=personal-website). It opens Cloudflare's token form with the permissions filled in.
2. Check that it lists exactly these, and add any that is missing:

   | Type | Permission | Level |
   |---|---|---|
   | Account | Workers Scripts | Edit |
   | Account | D1 | Edit |
   | Account | Workers KV Storage | Edit |
   | Account | Account Settings | Read |

3. Under **Account Resources**, choose only your own account. Create the token and copy it. It is shown once.
4. Open <https://github.com/sh-arman/Personal-Website/settings/secrets/actions> and add two repository secrets:
   - `CLOUDFLARE_API_TOKEN`: the token
   - `CLOUDFLARE_ACCOUNT_ID`: the Account ID from step 1

## 3. Deploy the backend

1. Open <https://github.com/sh-arman/Personal-Website/actions/workflows/deploy-backend.yml>, choose **Run workflow**, keep `main`, and run it.
2. When it is green, open the run. Its summary shows your **dashboard address** and your **Google redirect address**. Keep the page open.

The run creates the database, copies the current website content into the database, and adds eight older projects as private drafts. Running it again is safe.

## 4. Set up Google sign-in and Google Drive

1. Open <https://console.cloud.google.com/projectcreate> and create a project, for example `personal-website`. No billing account is needed.
2. With that project selected, open each of these pages and choose **Enable**:
   - <https://console.cloud.google.com/apis/library/drive.googleapis.com>
   - <https://console.cloud.google.com/apis/library/picker.googleapis.com>
3. Open <https://console.cloud.google.com/auth/overview> and choose **Get started**.
   - App name: `Website admin`. Support email: your own.
   - Audience: **External**.
   - Contact information: your own email.
4. Open <https://console.cloud.google.com/auth/scopes>, choose **Add or remove scopes**, tick the one that ends in `/auth/drive.file`, choose **Update** and then **Save**. It covers only files the dashboard makes and what you pick yourself. The rest of your Drive stays closed to it.
5. Open <https://console.cloud.google.com/auth/audience> and choose **Publish app**, so that the status is **In production**. While it says "Testing", Google ends the access to Drive after 7 days.
6. Open <https://console.cloud.google.com/auth/clients> and choose **Create client**.
   - Application type: **Web application**.
   - Under **Authorized redirect URIs**, add the Google redirect address from step 3 exactly as shown. It ends in `/auth/callback`.
   - Leave **Authorized JavaScript origins** empty.
7. Choose **Create** and copy the **Client ID** and the **Client secret**. Google shows the full secret only this once.

"External" and "In production" only mean that the app accepts normal Google accounts. The backend still refuses every account except yours. Google can take from five minutes to a few hours to accept a new redirect address.

## 5. Create the publishing token on GitHub

1. Open <https://github.com/settings/personal-access-tokens/new>.
2. Name it `website publishing` and choose an expiry. Add a reminder to your calendar, because publishing stops when it expires.
3. **Repository access**: Only select repositories, then `sh-arman/Personal-Website`.
4. **Permissions**, repository: set **Contents** to **Read and write**. Add nothing else.
5. Generate the token and copy it.

## 6. Give the backend its secrets, and choose the administrator

In Cloudflare, open **Workers & Pages**, then **personal-website-cms**, then **Settings**, then **Variables and Secrets**. Add these four, each with the type **Secret**, and choose **Deploy**:

| Name | Value |
|---|---|
| `ADMIN_EMAIL` | The one Google address that may sign in |
| `GOOGLE_CLIENT_ID` | From step 4 |
| `GOOGLE_CLIENT_SECRET` | From step 4 |
| `GITHUB_TOKEN` | From step 5 |

To change the administrator later, change `ADMIN_EMAIL` here. The old account loses access at once, even if it is signed in.

## 7. Sign in and connect the website

1. Open the dashboard address and choose **Sign in with Google**.
2. In the menu, choose **Connect the website now**. This turns on the contact form and the `/admin` shortcut on the public site. It is live about two minutes later.

## 8. Connect your Google Drive folder

1. In Google Drive, choose or create the folder for the website's images and PDFs. Its sharing must be **Restricted**, because it also holds files of unpublished drafts.
2. On the dashboard's **Overview** page, choose **Connect Google Drive**. Pick your Google account, allow access, and select the folder.

The dashboard writes a small test file to the folder and removes it again. If that works, the page says that Google Drive is connected.

## 9. Upload your first resume

1. In the dashboard, open **Resume manager**.
2. Drop your PDF on the page, or choose it. The limit is 10 MB.
3. Look at the preview, then choose **Make active**.

Every CV link on the website now opens this file. To replace it later, upload the new PDF and make it active. Older versions stay private until you delete them. Until you do this, the site keeps using your current CV link.

## If something goes wrong

| What you see | What to do |
|---|---|
| Google says `redirect_uri_mismatch` | The address in step 4 must match the one in the run summary exactly. If it does, wait a while. |
| "No usable folder was chosen" | Select a folder, not a file, and one that you own. Check that both pages in step 4 say the API is enabled. |
| "Google will end the access in a few days" | Publish the app (step 4), then connect again. |
| "Google Drive no longer gives access" | Choose **Connect Google Drive** and pick the same folder. |
| "This Google account is not allowed" | `ADMIN_EMAIL` is a different address from the one you used. |
| The backend run fails on `workers.dev` | Open **Workers & Pages** in Cloudflare once and choose a subdomain, then run it again. |
| The backend run says "Authentication error" | A permission from step 2 is missing on the Cloudflare token. |
| "GitHub refused the publishing token" | It expired. Repeat step 5 and replace `GITHUB_TOKEN` in step 6. Your content is saved, so choose **Try again**. |
