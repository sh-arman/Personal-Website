import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const home = '/';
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
  await expect(sidebar.getByRole('link', { name: 'CV', exact: true })).toBeVisible();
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

test('the phone menu opens, moves to a page and closes', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(home);
  const menu = page.getByRole('button', { name: 'Menu' });
  const link = page.getByRole('navigation').getByRole('link', { name: 'Contact' });
  await expect(link).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(link).toBeHidden();
  await menu.click();
  await link.click();
  await expect(link).toBeHidden();
  await expect(page).toHaveURL(/#contact$/);
  await expect(page.getByRole('heading', { name: 'Contact' })).toBeInViewport();
  await menu.click();
  await page.getByRole('navigation').getByRole('link', { name: 'Publications' }).click();
  await expect(page).toHaveURL(/\/publications\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Publications' })).toBeInViewport();
});

test('navigation marks the section on the home page, and works with direct links and Back', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto(`${home}#experience`);
  const link = (name: string) => page.getByRole('navigation').getByRole('link', { name });
  await expect(link('Experience')).toHaveAttribute('aria-current', 'true');
  const distance = (id: string) => page.locator(id).evaluate((section) => Math.abs(section.getBoundingClientRect().top));
  expect(await distance('#experience')).toBeLessThan(100);
  await link('Home').click();
  await expect(link('Home')).toHaveAttribute('aria-current', 'true');
  await expect(link('Experience')).not.toHaveAttribute('aria-current');
  // Chrome records the old place a moment after the scroll ends. Going Back sooner lands slightly higher.
  await page.waitForTimeout(1200);
  await page.goBack();
  await expect(page).toHaveURL(/#experience$/);
  await expect(link('Experience')).toHaveAttribute('aria-current', 'true');
  await link('Contact').click();
  await expect(link('Contact')).toHaveAttribute('aria-current', 'true');
});

for (const name of ['News', 'Publications', 'Projects', 'Experience']) {
  test(`${name} is a page of its own, marked in the navigation and kept on reload`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize(desktop);
    await page.goto(home);
    await page.getByRole('link', { name: `View All ${name}` }).click();
    const check = async () => {
      await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}/$`));
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current]')).toHaveText([name]);
      await expect(page.locator('.sidebar .name')).toHaveText('Shajedul Hasan Arman');
      await expect(page.locator('.sidebar')).toHaveCSS('position', 'fixed');
    };
    await check();
    await page.reload();
    await check();
    expect(errors).toEqual([]);
  });
}

test('the home page shows a selection only', async ({ page }) => {
  await page.goto(home);
  await expect(page.locator('#publications .publication')).toHaveCount(4);
  await expect(page.locator('#projects .project')).toHaveCount(3);
  await expect(page.locator('#experience .entry')).toHaveCount(3);
});

test('publications can be searched and filtered, and the choice is in the address', async ({ page }) => {
  await page.goto(`${home}publications/`);
  const shown = page.locator('.publication:visible');
  const years = page.locator('main section > h2:visible');
  await expect(shown).toHaveCount(13);
  await expect(years).toHaveText(['2026', '2025', '2024']);
  await page.getByText('Preprint', { exact: true }).click();
  await expect(shown).toHaveCount(1);
  await expect(page.locator('[data-count]')).toHaveText('1 of 13 publications');
  await page.getByText('All', { exact: true }).click();
  await page.getByLabel('Year').selectOption('2025');
  await expect(years).toHaveText(['2025']);
  await page.getByRole('searchbox').fill('tahira alam');
  await expect(page.locator('[data-count]')).toHaveText('No publications match.');
  await page.getByLabel('Year').selectOption('');
  await expect(shown).toHaveCount(3);
  await expect(page).toHaveURL(/\?q=tahira\+alam$/);
  await page.reload();
  await expect(shown).toHaveCount(3);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(shown).toHaveCount(13);
  await expect(page).toHaveURL(/\/publications\/$/);
});

test('projects show whole pictures of one shape, filter by category and open their own page', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto(`${home}projects/`);
  const cards = page.locator('.project-card:visible');
  await expect(cards).toHaveCount(8);
  const shapes = await page.locator('.frame:visible').evaluateAll((frames) => frames.map((frame) => (frame.clientWidth / frame.clientHeight).toFixed(1)));
  expect(new Set(shapes)).toEqual(new Set(['1.6']));
  await page.getByText('Independent product', { exact: true }).click();
  await expect(cards).toHaveCount(1);
  // The picture belongs to the title's link.
  await cards.locator('.frame').click({ force: true });
  await expect(page).toHaveURL(/\/projects\/dynamicmac\/$/);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
});

test('experience separates academic and industry positions and marks the current one', async ({ page }) => {
  await page.goto(`${home}experience/`);
  await expect(page.locator('#academic .entry')).toHaveCount(3);
  await expect(page.locator('#industry .entry')).toHaveCount(2);
  await expect(page.locator('.tag')).toHaveCount(1);
  await expect(page.locator('#academic .entry').first()).toContainText('Current');
  await expect(page.locator('#industry').getByRole('link', { name: 'Panacea Live' })).toHaveAttribute('href', 'https://panacea.live/');
});

test('publications show the venue, the year and their links', async ({ page }) => {
  await page.goto(`${home}publications/`);
  const papers = page.locator('.publication');
  await expect(papers).toHaveCount(13);
  const journal = papers.filter({ hasText: 'Perovskite Solar Cell' });
  await expect(journal.locator('.venue')).toHaveText('Materials Advances, Royal Society of Chemistry, 2026');
  await expect(journal.getByRole('link', { name: 'DOI' })).toHaveAttribute('href', 'https://doi.org/10.1039/D5MA01427A');
  await expect(papers.filter({ hasText: 'GallNet' }).locator('.venue')).toHaveText('Research Square, 2025 (Under review)');
});

test('publications show their authors, a citation and a figure from the paper', async ({ page }) => {
  await page.goto(`${home}publications/`);
  const papers = page.locator('.publication');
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
  await page.locator('.sidebar').getByRole('link', { name: 'CV', exact: true }).click();
  await expect(page).toHaveURL(/\/cv\/$/);
  await expect(page.locator('iframe')).toHaveAttribute('src', /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/preview$/);
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', /export=download/);
});

test('projects, work and degrees show their media, links and logos', async ({ page }) => {
  await page.goto(`${home}projects/`);
  const project = page.locator('#project-dynamicmac');
  for (const name of ['Website', 'Code', 'Download']) await expect(project.getByRole('link', { name, exact: true })).toBeVisible();
  await page.goto(`${home}projects/dynamicmac/`);
  await expect(page.locator('video').first()).toHaveAttribute('poster', /dynamicmac\.webp$/);
  await page.goto(`${home}experience/`);
  await expect(page.getByRole('link', { name: 'Nextgen Innovation Ltd.' })).toHaveAttribute('href', 'https://nextgenitltd.com/');
  await page.goto(home);
  const degree = page.locator('#education .entry').filter({ hasText: 'University of Asia Pacific' });
  await expect(degree.locator('.when')).toHaveText(/2017.*2021/);
  await expect(page.locator('#education img.logo')).toHaveCount(2);
  await expect(page.locator('.sidebar a[href^="mailto:"]')).toHaveCount(2);
});

test('the UCF seal shows beside the affiliation and the degree, from one file', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => { if (request.url().includes('ucf-seal')) requests.push(request.url()); });
  await page.goto(home);
  const seals = page.getByAltText('University of Central Florida seal', { exact: true });
  await expect(seals).toHaveCount(2);
  for (const seal of await seals.all()) {
    await seal.scrollIntoViewIfNeeded();
    await expect.poll(() => seal.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(192);
    const { width, height } = (await seal.boundingBox())!;
    expect(width).toBe(height);
  }
  expect(requests).toHaveLength(1);
});

for (const [name, size] of [['desktop', desktop], ['phone', phone]] as const) {
  test(`home page news scrolls in its own list and hands over at the end, on a ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(home);
    const list = page.getByRole('region', { name: 'Recent news' });
    await expect(list.locator('.entry')).toHaveCount(10);
    await expect(page.getByText('Older news')).toHaveCount(0);
    await page.locator('#news').scrollIntoViewIfNeeded();
    await list.focus();
    await page.keyboard.press('End');
    const left = () => list.evaluate((box) => box.scrollHeight - box.clientHeight - box.scrollTop);
    await expect.poll(left).toBeLessThan(2);
    await expect(list.locator('.entry').last()).toBeInViewport({ ratio: 1 });
    // Let the scroll gesture end, because the wheel stays with the list until then.
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => scrollY);
    await list.hover();
    await page.mouse.wheel(0, 400);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  });
}

test('View All News opens the archive, page by page', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(home);
  await page.getByRole('link', { name: 'View All News' }).click();
  await expect(page).toHaveURL(/\/news\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'News' })).toBeVisible();
  await expect(page.locator('main .entry')).toHaveCount(10);
  const pages = page.getByRole('navigation', { name: 'News pages' });
  await expect(pages.getByRole('link', { name: 'Previous' })).toHaveCount(0);
  const dates = await page.locator('main .entry time').evaluateAll((times) => times.map((time) => time.getAttribute('datetime')!));
  expect(dates).toEqual([...dates].sort().reverse());
  await pages.getByRole('link', { name: 'Next' }).click();
  await expect(page).toHaveURL(/\/news\/2\/$/);
  await expect(page.locator('main .entry')).toHaveCount(1);
  await expect(pages.getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  await expect(pages.getByRole('link', { name: 'Next' })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/news\/$/);
  expect(errors).toEqual([]);
});

test('a direct link to a news entry works, also after it moved to another page', async ({ page }) => {
  await page.goto(`${home}news/2/`);
  const id = (await page.locator('main .entry').getAttribute('id'))!;
  await page.goto(`${home}news/#${id}`);
  await expect(page).toHaveURL(new RegExp(`/news/2/#${id}$`));
  await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
  await page.goto(`${home}news/#news-does-not-exist`);
  await page.reload();
  await expect(page.locator('[data-news-status]')).toContainText('no longer on the site');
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
      for (const path of ['', 'news/']) {
        await page.goto(home + path);
        expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
      }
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
  expect(front.canonical).toBe('https://sh-arman.github.io/');
  expect(front.types).toEqual(['ProfilePage', 'Person', 'WebSite']);
  expect(front.graph[1]).toMatchObject({ name: 'Shajedul Hasan Arman', affiliation: { name: 'University of Central Florida' } });
  expect(front.graph[1].alternateName).toContain('Arman Hasan');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shajedul Hasan Arman');
  await expect(page.locator('#about').getByRole('heading')).toHaveCount(0);
  await expect(page.locator('#about p').first()).not.toBeEmpty();

  await page.goto(`${home}publications/`);
  await page.getByRole('link', { name: /^GallNet/ }).click();
  await expect(page).toHaveURL(/\/publications\/gallnet-[\w-]+\/$/);
  await expect(page.locator('meta[name=citation_author]')).toHaveCount(8);
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Publications' }).click();
  await expect(page.locator('.publication')).toHaveCount(13);

  expect((await read('publications/3d-u-net-brain-tumor-segmentation-brats/')).types).toEqual(['ScholarlyArticle', 'BreadcrumbList']);
  expect((await read('projects/dynamicmac/')).types).toEqual(['SoftwareSourceCode', 'BreadcrumbList']);
  expect((await read('about/')).types).toEqual(['AboutPage', 'Person', 'BreadcrumbList']);
});

for (const path of ['about/', 'experience/', 'projects/dynamicmac/', 'publications/', 'publications/3d-u-net-brain-tumor-segmentation-brats/', 'projects/']) {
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
  expect((await page.goto('/nothing-here/'))!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('old addresses under /home/ lead to the same page', async ({ page }) => {
  for (const path of ['', 'cv/', 'news/2/', 'projects/dynamicmac/', 'about/?from=cv#education']) {
    await page.goto(`/home/${path}`);
    await expect(page).toHaveURL(`http://localhost:4400/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});
