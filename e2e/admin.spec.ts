import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { SiteContent } from '../shared/content.ts';

const portrait = join(import.meta.dirname, '../site/public/images/portrait.webp');
const pdf = (text: string) => ({ name: `${text}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n% ${text}\n%%EOF`) });
const published = async () => (await (await fetch('http://localhost:8799/content')).json()) as SiteContent;
const notice = (page: Page) => page.locator('.notices');
const session = { name: '__Host-session', value: 'e2e-session', domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Strict' } as const;
let errors: string[];
let builtSite = '';

/** Starts the connection and returns the address Google would send the browser back to. */
async function chooseDriveFolder(context: BrowserContext) {
  const start = await context.request.get('http://localhost:8788/auth/drive', { maxRedirects: 0 });
  const google = new URL(start.headers().location!);
  expect(google.origin).toBe('https://accounts.google.com');
  return `http://localhost:8788/auth/callback?${new URLSearchParams({ state: google.searchParams.get('state')!, code: 'code', picked_file_ids: 'my-website-folder' })}`;
}

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  await context.addCookies([session]);
  await context.request.get(await chooseDriveFolder(context), { maxRedirects: 0 });
  await context.close();
});
test.beforeEach(async ({ context, page }) => {
  await context.addCookies([session]);
  await context.route('https://sh-arman.github.io/**', (route) => route.fulfill({ path: portrait }));
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The preview has no scripts and forbids them. Newer browsers report the test tool's own script there.
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().startsWith("Blocked script execution in 'about:srcdoc'")) errors.push(message.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

test('a visitor sees only the login page', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('http://localhost:8788/admin/');
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.goto('http://localhost:8788/admin/?login=refused');
  await expect(page.getByRole('alert')).toContainText('not allowed');
  await context.close();
});

test('the overview counts the imported content', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.getByRole('row', { name: /Publications/ })).toContainText('13');
  await expect(page.getByRole('row', { name: /Projects/ })).toContainText('8');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download a backup' }).click();
  expect(readFileSync(await (await download).path(), 'utf8')).toContain('INSERT OR REPLACE INTO publications');
});

test('Google Drive is connected, and the dashboard says so when it is not', async ({ context, page }) => {
  await page.goto(await chooseDriveFolder(context));
  await expect(notice(page)).toContainText('Google Drive is connected.');
  await expect(page.getByRole('link', { name: 'your Google Drive folder' })).toHaveAttribute('href', 'https://drive.google.com/drive/folders/my-website-folder');

  await page.route('**/api/admin/storage', (route) => route.fulfill({ json: { state: 'lost', folderUrl: null, used: 0 } }));
  for (const path of ['', 'media', 'resumes']) {
    await page.goto(`/admin/#/${path}`);
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('no longer gives access');
    await expect(page.getByRole('link', { name: 'Connect Google Drive' })).toHaveAttribute('href', '/auth/drive');
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('news goes from draft to published to trash', async ({ page }) => {
  await page.goto('/admin/#/news/new');
  await page.getByLabel('Title').fill('A new paper');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(notice(page)).toContainText('Fill in the marked fields');
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(notice(page)).toContainText('Only you can see this');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(notice(page)).toContainText('Published.');
  expect((await published()).news[0]!.title).toBe('A new paper');

  await page.getByLabel('Title').fill('A new paper, edited');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('.page-head .status')).toHaveText('Unpublished changes');
  expect((await published()).news[0]!.title).toBe('A new paper');

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toContainText('Moved to the trash.');
  expect((await published()).news.some((item) => item.title.startsWith('A new paper'))).toBe(false);
  await page.getByRole('button', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The trash is empty.')).toBeVisible();
});

test('leaving with unsaved changes asks first', async ({ page }) => {
  await page.goto('/admin/#/projects/new');
  await page.getByLabel('Name').fill('Half finished');
  await page.getByRole('link', { name: 'Overview' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Half finished');
  await page.getByRole('link', { name: 'Overview' }).click();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
});

test('lists can be searched, filtered and reordered', async ({ page }) => {
  await page.goto('/admin/#/publications');
  const titles = page.locator('.item-title');
  await expect(titles).toHaveCount(13);
  await page.getByLabel('Search').fill('gallnet');
  await expect(titles).toHaveCount(1);
  await page.getByLabel('Search').fill('');
  await page.getByLabel('Category').selectOption('Conference paper');
  await expect(titles).toHaveCount(6);
  await page.getByLabel('Category').selectOption('');
  const second = await titles.nth(1).textContent();
  await page.getByRole('button', { name: 'Change order' }).click();
  await page.getByRole('button', { name: `Move ${second} up` }).click();
  await page.getByRole('button', { name: 'Save order' }).click();
  await expect(notice(page)).toContainText('Order saved.');
  expect((await published()).publications[0]!.title).toBe(second);
});

test('an article with code and images is written, previewed, published and built', async ({ page }) => {
  await page.goto('/admin/#/posts/new');
  await page.getByLabel('Title').first().fill('Reading Grad-CAM maps');
  const body = page.getByRole('textbox', { name: 'Article' });
  await body.click();
  await page.getByLabel('Text style').selectOption('Heading');
  await page.keyboard.type('Why it helps');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Plain text and ');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('bold text');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Code block' }).click();
  await page.getByLabel('Code language').selectOption('python');
  await page.keyboard.type('import torch');
  await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'Insert image' }).click();
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles(portrait);
  await expect(body.locator('figure img')).toBeVisible();
  await body.getByLabel('Image caption').fill('An example');
  await body.getByLabel('Image caption').pressSequentially(' map');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByPlaceholder('Year')).toHaveValue(/^20\d\d$/);
  await page.getByLabel('Category').fill('Tutorials');
  await page.getByLabel('Tags').fill('XAI, PyTorch');

  await page.getByRole('button', { name: 'Preview' }).click();
  const frame = page.frameLocator('dialog iframe');
  await expect(frame.getByRole('heading', { name: 'Reading Grad-CAM maps' })).toBeVisible();
  await expect(frame.locator('.hljs-keyword')).toHaveText('import');
  await expect.poll(() => frame.locator('.article figure img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.locator('.editor .error')).toHaveCount(0);
  await expect(notice(page)).toContainText('Published.');
  const content = await published();
  expect(content.posts[0]).toMatchObject({ slug: 'reading-grad-cam-maps', category: 'Tutorials', tags: ['XAI', 'PyTorch'] });
  const [media] = Object.values(content.media);
  expect((await fetch(`${content.apiOrigin}/media/${media!.id}/${media!.variants[0]!.name}`)).status).toBe(200);

  const folder = builtSite = mkdtempSync(join(tmpdir(), 'site-e2e-'));
  writeFileSync(join(folder, 'site.json'), JSON.stringify(content));
  const root = join(import.meta.dirname, '..');
  const env = { ...process.env, SITE_CONTENT: join(folder, 'site.json'), SITE_OUT: join(folder, 'dist') };
  execFileSync('npx', ['astro', 'build', '--root', 'site'], { cwd: root, env, stdio: 'pipe' });
  execFileSync('node', ['scripts/check-site.mjs', join(folder, 'dist')], { cwd: root, stdio: 'pipe' });
  const html = readFileSync(join(folder, 'dist/blog/reading-grad-cam-maps/index.html'), 'utf8');
  for (const part of ['<strong>bold text</strong>', 'hljs-keyword', 'An example map', 'BlogPosting', 'min read']) expect(html).toContain(part);
  expect(readFileSync(join(folder, 'dist/index.html'), 'utf8')).toContain('data-contact');
});

test('images and PDFs can be uploaded, described and deleted', async ({ page }) => {
  await page.goto('/admin/#/media');
  await expect(page.locator('.tile')).toHaveCount(1);
  await page.locator('input[type=file]').setInputFiles([{ name: 'portrait.webp', mimeType: 'image/webp', buffer: readFileSync(portrait) }, pdf('supplement')]);
  await expect(page.locator('.tile')).toHaveCount(3);
  await page.getByRole('button', { name: /supplement/ }).click();
  await expect(page.getByText('Not used anywhere.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete this file?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.tile')).toHaveCount(2);
  await page.locator('.tile').last().click();
  await expect(page.getByText('Used in: Reading Grad-CAM maps')).toBeVisible();
  await page.getByLabel('Description').fill('A portrait');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(notice(page)).toContainText('Saved.');
  expect(Object.values((await published()).media)[0]!.alt).toBe('A portrait');
});

test('a resume is uploaded, activated and replaced', async ({ page }) => {
  await page.goto('/admin/#/resumes');
  for (const name of ['first', 'second']) {
    await page.locator('input[type=file]').setInputFiles(pdf(name));
    await page.getByRole('dialog').getByRole('button', { name: 'Make active' }).click();
    await expect(notice(page)).toContainText('The CV link now opens this resume.');
    await expect.poll(async () => (await fetch('http://localhost:8788/resume.pdf')).text()).toContain(name);
  }
  expect((await published()).hasResume).toBe(true);
  await page.locator('li', { hasText: 'first.pdf' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.items li')).toHaveCount(1);
});

test('the profile can be edited and published', async ({ page }) => {
  await page.goto('/admin/#/profile');
  await page.getByLabel('Professional title').fill('Machine Learning Researcher');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(notice(page)).toContainText('Published.');
  expect((await published()).profile.title).toBe('Machine Learning Researcher');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.frameLocator('dialog iframe').locator('.role')).toHaveText('Machine Learning Researcher');
});

test('a message sent from the built website reaches the dashboard', async ({ page, context }) => {
  await context.route('https://sh-arman.github.io/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/Personal-Website/', '');
    return route.fulfill({ path: join(builtSite, 'dist', path || 'index.html') });
  });
  await context.grantPermissions(['local-network-access'], { origin: 'https://sh-arman.github.io' });
  await page.goto('https://sh-arman.github.io/Personal-Website/');
  const form = page.locator('form[data-contact]');
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(form.getByLabel('Name')).toBeFocused();
  await form.getByLabel('Name').fill('Visitor');
  await form.getByLabel('Email').fill('visitor@example.com');
  await form.getByLabel('Subject').fill('Collaboration');
  await form.getByLabel('Message').fill('Hello there, <b>Arman</b>.');
  await page.waitForTimeout(2600);
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(form.getByRole('status')).toContainText('Thank you');
  await page.goto('http://localhost:8788/admin/#/messages');
  await page.getByText('Collaboration').click();
  await expect(page.getByText('Hello there, <b>Arman</b>.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No messages yet.')).toBeVisible();
});

test('the dashboard has no accessibility problems and fits a phone', async ({ page }) => {
  for (const [path, ready] of [['', 'Recently edited'], ['publications', 'Add publication'], ['posts/new', 'Article'], ['profile', 'Biography'], ['media', 'choose files'], ['resumes', 'Active']] as const) {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/admin/#/${path}`);
      await expect(page.getByText(ready).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
      expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [path, id, nodes[0]?.html])).toEqual([]);
    }
  }
});

test('logging out ends the session', async ({ page }) => {
  await page.goto('/admin/');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
  errors = errors.filter((error) => !error.includes('401'));
});
