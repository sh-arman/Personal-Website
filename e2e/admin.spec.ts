import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { SiteContent } from '../shared/content.ts';

const portrait = join(import.meta.dirname, '../site/public/images/shajedul-hasan-arman.webp');
const pdf = (text: string) => ({ name: `${text}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n% ${text}\n%%EOF`) });
const published = async () => (await (await fetch('http://localhost:8799/content')).json()) as SiteContent;
const notice = (page: Page) => page.locator('.notices');
let errors: string[];
let builtSite = '';

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([{ name: '__Host-session', value: 'e2e-session', domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Strict' }]);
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
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await context.close();
});

test('the dashboard counts the imported content and shows the website', async ({ page }) => {
  await page.goto('/admin/');
  const section = (name: string) => page.locator('.sections li', { hasText: name });
  await expect(section('Publications')).toContainText('13 published');
  await expect(section('Projects')).toContainText('8 published');
  await expect(page.locator('.years li').last()).toContainText('2026');
  await expect(page.frameLocator('.thumbnail iframe').locator('#publications')).toBeAttached();
  await page.getByRole('link', { name: /^1 ?Draft/ }).click();
  await expect(page.locator('.item-title')).toHaveCount(1);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download a backup' }).click();
  expect(readFileSync(await (await download).path(), 'utf8')).toContain('INSERT OR REPLACE INTO publications');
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
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Half finished');
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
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

test('an item is published and taken down from the list', async ({ page }) => {
  await page.goto('/admin/#/projects?status=draft');
  const row = page.locator('.items li', { hasText: 'Purnava Folate Egg' });
  await row.getByLabel('More for Purnava Folate Egg').click();
  await row.getByRole('button', { name: 'Publish' }).click();
  await expect(notice(page)).toContainText('Published.');
  await expect(row).toHaveCount(0);
  expect((await published()).projects.some((item) => item.name === 'Purnava Folate Egg')).toBe(true);
  await page.getByRole('button', { name: /^Published/ }).click();
  await row.getByLabel('More for Purnava Folate Egg').click();
  await row.getByRole('button', { name: 'Unpublish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
  await expect(notice(page)).toContainText('Unpublished.');
  expect((await published()).projects.some((item) => item.name === 'Purnava Folate Egg')).toBe(false);
});

test('short entries are added, edited, moved and removed as chips', async ({ page }) => {
  await page.goto('/admin/#/projects/new');
  await page.getByLabel('Name').fill('Chips');
  const input = page.getByLabel('Technologies and tools', { exact: true });
  const chips = page.locator('[data-field=technologies] .chip');
  await input.pressSequentially('Python, Python 3');
  await input.press('Enter');
  await input.pressSequentially('Rust');
  await expect(chips).toHaveText(['Python', 'Python 3']);
  await page.getByRole('button', { name: 'Python 3' }).click();
  await expect(chips).toHaveCount(3);
  await page.getByLabel('Edit Technologies and tools 2').fill('PyTorch');
  await page.getByRole('button', { name: 'Move PyTorch earlier' }).click();
  await page.getByLabel('Edit Technologies and tools 1').press('Enter');
  await expect(chips).toHaveText(['PyTorch', 'Python', 'Rust']);
  await page.getByRole('button', { name: 'Rust' }).click();
  await page.getByRole('button', { name: 'Remove Rust' }).click();
  await input.pressSequentially('Go');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(notice(page)).toContainText('Only you can see this');
  await page.reload();
  await expect(chips).toHaveText(['PyTorch', 'Python', 'Go']);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toContainText('Moved to the trash.');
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
  const frame = page.frameLocator('.preview iframe');
  await expect(frame.getByRole('heading', { name: 'Reading Grad-CAM maps' })).toBeVisible();
  await expect(frame.locator('.hljs-keyword')).toHaveText('import');
  await expect.poll(() => frame.locator('.article figure img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByLabel('Title').first().fill('Reading Grad-CAM maps, live');
  await expect(frame.getByRole('heading', { name: 'Reading Grad-CAM maps, live' })).toBeVisible();
  await page.getByLabel('Title').first().fill('Reading Grad-CAM maps');
  await page.getByRole('button', { name: 'Close preview' }).click();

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

test('a video and a GIF are uploaded with a still picture', async ({ page }) => {
  await page.goto('/admin/#/projects/new');
  await page.getByLabel('Name').fill('Moving picture');
  const field = page.locator('[data-field=thumbnail]');
  await field.locator('input[type=file]').setInputFiles(join(import.meta.dirname, 'clip.webm'));
  await expect(field.getByText('clip.webm')).toBeVisible();
  await expect.poll(() => field.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(64);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('.preview iframe').locator('video[src$="video.webm"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(notice(page)).toContainText('Only you can see this');

  await page.goto('/admin/#/media');
  await page.locator('input[type=file]').setInputFiles(join(import.meta.dirname, 'dot.gif'));
  await page.getByRole('button', { name: /dot\.gif/ }).click();
  await expect(page.getByRole('dialog').locator('img[src$="animation.gif"]')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /clip\.webm/ }).click();
  await expect.poll(() => page.getByRole('dialog').locator('video').evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThan(0);
});

test('a new resume replaces the old one', async ({ page }) => {
  const live = async () => (await fetch('http://localhost:8788/resume.pdf')).text();
  await page.goto('/admin/#/resumes');
  await page.locator('input[type=file]').setInputFiles(pdf('first'));
  await page.getByRole('button', { name: 'Publish resume' }).click();
  await expect(notice(page)).toContainText('Your new resume is on the website.');
  await expect.poll(live).toContain('first');
  expect((await published()).hasResume).toBe(true);

  await page.locator('input[type=file]').setInputFiles(pdf('second'));
  await expect(page.getByText('"first.pdf" is deleted once the new file is online.')).toBeVisible();
  await page.getByRole('button', { name: 'Replace resume' }).click();
  await expect(page.locator('.items li')).toHaveText(/second\.pdf.*On the website/);
  await expect.poll(live).toContain('second');

  await page.locator('input[type=file]').setInputFiles(pdf('third'));
  await page.getByLabel('Keep the current resume').check();
  await page.getByRole('button', { name: 'Replace resume' }).click();
  await expect(page.locator('.items li')).toHaveCount(2);
  await page.locator('li', { hasText: 'second.pdf' }).getByRole('button', { name: 'Use this one' }).click();
  await expect.poll(live).toContain('second');
});

test('storage shows what uses each file and deletes only unused ones', async ({ page }) => {
  await page.goto('/admin/#/media');
  await page.locator('input[type=file]').setInputFiles([pdf('unused-a'), pdf('unused-b')]);
  await expect(page.getByRole('button', { name: /unused-b/ })).toBeVisible();
  await page.goto('/admin/#/storage');
  const row = (name: string) => page.locator('.stored li', { hasText: name });
  await expect(row('second.pdf')).toContainText('the CV link on your website');
  await expect(row('second.pdf').getByRole('checkbox')).toBeDisabled();
  await page.getByRole('button', { name: /^Blog files/ }).click();
  await expect(page.locator('.stored li')).toContainText(['Reading Grad-CAM maps']);
  await page.getByRole('button', { name: /^Unused/ }).click();
  await expect(row('unused-a')).toContainText('Safe to delete');
  await row('unused-a').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Delete selected (1)' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toContainText('1 file deleted.');
  await expect(row('unused-a')).toHaveCount(0);
  await expect(row('unused-b')).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete all unused' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Nothing matches.')).toBeVisible();
  await page.getByRole('button', { name: 'Check for leftover files' }).click();
  await expect(notice(page)).toContainText('No leftover files.');
  await page.getByRole('button', { name: /^All/ }).click();
  await expect(row('second.pdf')).toHaveCount(1);
});

test('the profile can be edited and published', async ({ page }) => {
  await page.goto('/admin/#/profile');
  await page.getByLabel('Professional title').fill('Machine Learning Researcher');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(notice(page)).toContainText('Published.');
  expect((await published()).profile.title).toBe('Machine Learning Researcher');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('.preview iframe').locator('.role')).toHaveText('Machine Learning Researcher');
});

test('search texts are previewed, published and checked', async ({ page }) => {
  await page.goto('/admin/#/publications');
  await page.getByRole('link', { name: /^GallNet/ }).click();
  await expect(page.locator('.result strong')).toContainText('GallNet: An Explainable');
  await page.getByLabel('Search title').fill('GallNet for gallbladder ultrasound');
  await expect(page.locator('.result strong')).toHaveText('GallNet for gallbladder ultrasound');
  await page.getByLabel('Hide from search engines').check();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(notice(page)).toContainText('Published.');
  expect((await published()).publications.find((item) => item.title.startsWith('GallNet'))).toMatchObject({ seoTitle: 'GallNet for gallbladder ultrasound', noIndex: true });

  await page.getByRole('link', { name: 'Search and sharing' }).click();
  const findings = page.locator('.findings li');
  await expect(findings.filter({ hasText: 'GallNet' })).toContainText('Hidden from search engines');
  await page.locator('.items').getByRole('button', { name: 'About', exact: true }).click();
  await expect(page.locator('.result')).toContainText('sh-arman.github.io › home › about');
  await page.getByRole('link', { name: 'Edit home page and verification' }).click();
  await page.getByLabel('Bing Webmaster Tools code').fill('<meta name="msvalidate.01" content="AB12" />');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(async () => (await published()).settings.bingVerification).toContain('AB12');
});

test('a message sent from the built website reaches the dashboard', async ({ page, context }) => {
  // Without the test build, this would open the real website and send its owner a message.
  expect(builtSite, 'the article test must run first').not.toBe('');
  await context.route('https://sh-arman.github.io/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/home/', '');
    return route.fulfill({ path: join(builtSite, 'dist', path || 'index.html') });
  });
  await context.grantPermissions(['local-network-access'], { origin: 'https://sh-arman.github.io' });
  await page.goto('https://sh-arman.github.io/home/');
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
  await expect(page.getByRole('link', { name: 'Contact messages 1 unread' })).toBeVisible();
  await page.getByText('Collaboration').click();
  await expect(page.locator('.message-text')).toHaveText('Hello there, <b>Arman</b>.');
  await expect(page.getByRole('link', { name: 'Contact messages', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No messages yet.')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) test(`the dashboard has no accessibility problems and fits a phone, ${colorScheme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme });
  for (const [path, ready] of [['', 'Quick actions'], ['publications', 'Add publication'], ['posts/new', 'Article'], ['profile', 'Biography'], ['media', 'choose files'], ['resumes', 'On the website'], ['storage', 'stored files'], ['seo', 'Public pages'], ['settings', 'Search result']] as const) {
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
