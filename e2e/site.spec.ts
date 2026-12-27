import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const home = '/home/';
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  return errors;
}

test('the profile stays put while the content scrolls', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(desktop);
  await page.goto(home);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const sidebar = page.locator('.sidebar');
  const before = await sidebar.boundingBox();
  expect(before!.width / desktop.width).toBeGreaterThanOrEqual(0.3);
  expect(before!.width / desktop.width).toBeLessThanOrEqual(0.35);
  await page.mouse.move(1000, 500);
  await page.mouse.wheel(0, 2500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1500);
  expect(await sidebar.boundingBox()).toEqual(before);
  await expect(sidebar.getByRole('link', { name: 'View CV' })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 640], [1024, 768], [820, 1180], [769, 700]] as const) {
  test(`fits ${width}×${height} without sideways scrolling or a clipped profile`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(home);
    const sizes = await page.evaluate(() => {
      const sidebar = document.querySelector('.sidebar')!;
      const nav = document.querySelector('.nav ul')!;
      return { sideways: document.documentElement.scrollWidth - innerWidth, clipped: sidebar.scrollHeight - sidebar.clientHeight, menu: nav.scrollWidth - nav.clientWidth };
    });
    expect(sizes).toEqual({ sideways: 0, clipped: 0, menu: 0 });
  });
}

for (const width of [320, 390, 600, 768]) {
  test(`is one normal column at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(home);
    await expect(page.locator('.sidebar')).toHaveCSS('position', 'static');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
}

test('the phone menu opens, moves to a section and closes', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(home);
  const menu = page.getByRole('button', { name: 'Menu' });
  const link = page.getByRole('navigation').getByRole('link', { name: 'Publications' });
  await expect(link).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(link).toBeHidden();
  await menu.click();
  await link.click();
  await expect(link).toBeHidden();
  await expect(page).toHaveURL(/#publications$/);
  await expect(page.getByRole('heading', { name: 'Publications' })).toBeInViewport();
});

test('navigation marks the current section and works with direct links and Back', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto(`${home}#experience`);
  const link = (name: string) => page.getByRole('navigation').getByRole('link', { name });
  await expect(link('Experience')).toHaveAttribute('aria-current', 'true');
  const distance = (id: string) => page.locator(id).evaluate((section) => Math.abs(section.getBoundingClientRect().top));
  expect(await distance('#experience')).toBeLessThan(100);
  await link('News').click();
  await expect(link('News')).toHaveAttribute('aria-current', 'true');
  await expect(link('Experience')).not.toHaveAttribute('aria-current');
  await expect.poll(() => distance('#news')).toBeLessThan(100);
  // Chrome records the old place a moment after the scroll ends. Going Back sooner lands slightly higher.
  await page.waitForTimeout(1200);
  await page.goBack();
  await expect(page).toHaveURL(/#experience$/);
  await expect(link('Experience')).toHaveAttribute('aria-current', 'true');
  await link('Contact').click();
  await expect(link('Contact')).toHaveAttribute('aria-current', 'true');
});

test('publications show the venue, the year and their links, without a filter', async ({ page }) => {
  await page.goto(home);
  const papers = page.locator('#publications .publication');
  await expect(papers).toHaveCount(13);
  await expect(page.locator('#publications select')).toHaveCount(0);
  const journal = papers.filter({ hasText: 'Perovskite Solar Cell' });
  await expect(journal.locator('.venue')).toHaveText('Materials Advances, Royal Society of Chemistry, 2026');
  await expect(journal.getByRole('link', { name: 'DOI' })).toHaveAttribute('href', 'https://doi.org/10.1039/D5MA01427A');
  await expect(papers.filter({ hasText: 'GallNet' }).locator('.venue')).toHaveText('Research Square, 2025 (Under review)');
});

test('publications show their authors, a citation and a figure from the paper', async ({ page }) => {
  await page.goto(home);
  const papers = page.locator('#publications .publication');
  await expect(papers.locator('.authors')).toHaveCount(13);
  await expect(papers.locator('.authors strong')).toHaveCount(13);
  await papers.first().getByText('Cite').click();
  await expect(papers.first().locator('pre')).toContainText('author = {');
  const figures = papers.locator('img');
  await expect(figures).toHaveCount(9);
  for (const figure of await figures.all()) {
    await figure.scrollIntoViewIfNeeded();
    await expect.poll(() => figure.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300);
  }
});

test('the CV opens in a page of its own, with a download', async ({ page }) => {
  await page.route('https://drive.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'CV' }));
  await page.goto(home);
  await page.locator('.sidebar').getByRole('link', { name: 'View CV' }).click();
  await expect(page).toHaveURL(/\/home\/cv\/$/);
  await expect(page.locator('iframe')).toHaveAttribute('src', /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/preview$/);
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', /export=download/);
});

test('projects, work and degrees show their media, links and logos', async ({ page }) => {
  await page.goto(home);
  const project = page.locator('#project-dynamicmac');
  await expect(project.locator('video')).toHaveAttribute('poster', /dynamicmac\.webp$/);
  for (const name of ['Website', 'Code', 'Download']) await expect(project.getByRole('link', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Panacea Live' })).toHaveAttribute('href', 'https://panacea.live/');
  await expect(page.getByRole('link', { name: 'Nextgen Innovation Ltd.' })).toHaveAttribute('href', 'https://nextgenitltd.com/');
  const degree = page.locator('#education .entry').filter({ hasText: 'University of Asia Pacific' });
  await expect(degree.locator('.when')).toHaveText(/2017.*2021/);
  await expect(page.locator('#education img.logo')).toHaveCount(2);
  await expect(page.locator('.sidebar a[href^="mailto:"]')).toHaveCount(2);
});

test('starts light, and remembers dark once chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(home);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.reload();
  await expect(page.locator('body')).not.toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Use light theme' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('content appears as it is reached, and at once with reduced motion', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto(home);
  expect(await page.locator('.reveal').count()).toBeGreaterThan(10);
  await page.locator('#contact').scrollIntoViewIfNeeded();
  await expect(page.locator('#contact .prose')).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.reveal')).toHaveCount(0);
});

test('everything can be read without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: phone });
  const page = await context.newPage();
  await page.goto(`http://localhost:4400${home}`);
  await expect(page.locator('#contact .prose')).toHaveCSS('opacity', '1');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Publications' })).toBeVisible();
  await context.close();
});

for (const theme of ['light', 'dark']) {
  test(`has no accessibility problems in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [desktop, phone]) {
      await page.setViewportSize(size);
      await page.goto(home);
      expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
    }
  });
}

test('each page tells search engines what it is, and links to the pages around it', async ({ page }) => {
  const read = async (path: string) => {
    await page.goto(home + path);
    return page.evaluate(() => {
      const json = JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!);
      return {
        title: document.title, canonical: document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href,
        types: json['@graph'].map((item: { '@type': string }) => item['@type']) as string[], graph: json['@graph'],
      };
    });
  };
  const front = await read('');
  expect(front.canonical).toBe('https://sh-arman.github.io/home/');
  expect(front.types).toEqual(['ProfilePage', 'Person', 'WebSite']);
  expect(front.graph[1]).toMatchObject({ name: 'Shajedul Hasan Arman', affiliation: { name: 'University of Central Florida' } });
  expect(front.graph[1].alternateName).toContain('Arman Hasan');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About Shajedul Hasan Arman');

  await page.locator('#publications').getByRole('link', { name: /^GallNet/ }).click();
  await expect(page).toHaveURL(/\/publications\/gallnet-[\w-]+\/$/);
  await expect(page.locator('meta[name=citation_author]')).toHaveCount(8);
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Publications' }).click();
  await expect(page.locator('.publication')).toHaveCount(13);

  expect((await read('publications/3d-u-net-brain-tumor-segmentation-brats/')).types).toEqual(['ScholarlyArticle', 'BreadcrumbList']);
  expect((await read('projects/dynamicmac/')).types).toEqual(['SoftwareSourceCode', 'BreadcrumbList']);
  expect((await read('about/')).types).toEqual(['AboutPage', 'Person', 'BreadcrumbList']);
});

for (const path of ['about/', 'publications/', 'publications/3d-u-net-brain-tumor-segmentation-brats/', 'projects/']) {
  test(`/${path} has no accessibility problems and fits a phone`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [desktop, phone]) {
      await page.setViewportSize(size);
      await page.goto(home + path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
    }
  });
}

test('an unknown address shows the site\'s own page', async ({ page }) => {
  expect((await page.goto('/home/nothing-here/'))!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
