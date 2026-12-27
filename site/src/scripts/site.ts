const root = document.documentElement;

function setUpTheme() {
  const button = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
  const label = () => button?.setAttribute('aria-label', root.dataset.theme === 'dark' ? 'Use light theme' : 'Use dark theme');
  label();
  button?.addEventListener('click', () => {
    if (root.dataset.theme === 'dark') delete root.dataset.theme;
    else root.dataset.theme = 'dark';
    try { localStorage.setItem('theme', root.dataset.theme ?? 'light'); } catch { /* storage can be off */ }
    label();
  });
}

function setUpMenu() {
  const nav = document.querySelector<HTMLElement>('.nav');
  const button = document.querySelector<HTMLButtonElement>('[data-menu]');
  if (!nav || !button) return;
  const setOpen = (open: boolean) => {
    nav.toggleAttribute('data-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => setOpen(!nav.hasAttribute('data-open')));
  nav.querySelector('ul')?.addEventListener('click', (event) => { if ((event.target as Element).closest('a')) setOpen(false); });
  document.addEventListener('click', (event) => { if (!nav.contains(event.target as Node)) setOpen(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !nav.hasAttribute('data-open')) return;
    setOpen(false);
    button.focus();
  });
}

/** Smooth only for clicks on this page, so that opening a direct link lands on the exact place at once. */
function setUpSmoothScroll() {
  document.addEventListener('click', (event) => { if ((event.target as Element).closest('a[href^="#"]')) root.dataset.smooth = ''; });
  addEventListener('scrollend', () => { delete root.dataset.smooth; });
}

function setUpProgress() {
  const bar = document.querySelector<HTMLElement>('[data-progress]');
  if (!bar) return;
  let waiting = false;
  const draw = () => {
    waiting = false;
    const length = root.scrollHeight - root.clientHeight;
    bar.style.transform = `scaleX(${length > 0 ? Math.min(1, root.scrollTop / length) : 0})`;
  };
  addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(draw); } }, { passive: true });
  requestAnimationFrame(draw);
}

function setUpActiveSection() {
  // Only the home page holds all the sections. Other pages are marked in the HTML.
  if (!document.querySelector('.nav a[href="#about"]')) return;
  const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.nav a[data-section]')].map((link) => [link.dataset.section, link]));
  const sections = [...document.querySelectorAll<HTMLElement>('main > section[id]')];
  let active: string | undefined;
  const update = (id: string) => {
    // Sections without a menu entry of their own belong to the entry before them.
    const index = sections.findIndex((section) => section.id === id);
    const owner = sections.slice(0, index + 1).reverse().find((section) => links.has(section.id))?.id;
    if (owner === active) return;
    active = owner;
    links.forEach((link, key) => (key === owner ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current')));
  };
  if (!location.hash) update(sections[0]!.id);
  const visible = new Set<string>();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => (entry.isIntersecting ? visible.add(entry.target.id) : visible.delete(entry.target.id)));
    const first = sections.find((section) => visible.has(section.id));
    if (first) update(first.id);
  }, { rootMargin: '-25% 0px -70% 0px' });
  sections.forEach((section) => observer.observe(section));
  // The last section can be too short to reach the reading line.
  addEventListener('scrollend', () => {
    if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) update(sections.at(-1)!.id);
  });
}

function setUpReveal() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const lists = '.entries, .projects, .publications, .project-grid';
  const targets = document.querySelectorAll<HTMLElement>(`main > section > :not(${lists}), main > section > :is(${lists}) > li`);
  const observer = new IntersectionObserver((entries) => {
    let order = 0;
    entries.forEach(({ target, isIntersecting, boundingClientRect }) => {
      if (!target.classList.contains('reveal')) {
        // The first report. Anything already on screen or above stays put, so the first paint never flickers.
        if (boundingClientRect.top < innerHeight) observer.unobserve(target);
        else target.classList.add('reveal');
      } else if (isIntersecting) {
        (target as HTMLElement).style.setProperty('--order', String(Math.min(order++, 6)));
        target.classList.add('seen');
        observer.unobserve(target);
      }
    });
  }, { rootMargin: '0px 0px -6% 0px' });
  targets.forEach((target) => observer.observe(target));
}

/** News moves to later pages as entries are added, so an old direct link looks for its entry on the other pages. */
async function setUpNewsLinks() {
  const status = document.querySelector<HTMLElement>('[data-news-status]');
  const id = location.hash.slice(1);
  if (!status || !id.startsWith('news-') || document.getElementById(id)) return;
  const summary = status.textContent;
  status.textContent = 'Looking for this entry…';
  try {
    const last = Number([...document.querySelectorAll('.pagination li a')].at(-1)?.textContent ?? 1);
    const first = new URL(location.pathname.replace(/\d+\/$/, ''), location.origin);
    for (let page = 1; page <= last; page++) {
      const url = new URL(page > 1 ? `${page}/` : '', first);
      if (url.pathname === location.pathname) continue;
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      if (new DOMParser().parseFromString(await response.text(), 'text/html').getElementById(id)) {
        location.replace(`${url.pathname}#${id}`);
        return;
      }
    }
    status.textContent = `That entry is no longer on the site. ${summary}`;
  } catch {
    status.textContent = `That entry could not be loaded. Check your connection and reload the page. ${summary}`;
  }
}

/** Search and filters for the lists that are already on the page. The choice is kept in the address, so it can be shared. */
function setUpFilters() {
  const form = document.querySelector<HTMLFormElement>('[data-filters]');
  if (!form) return;
  const items = [...document.querySelectorAll<HTMLElement>('main [data-item]')].map((element) => ({ element, text: element.textContent!.toLowerCase() }));
  const groups = [...document.querySelectorAll<HTMLElement>('main > section[id^="year-"]')];
  const count = form.querySelector<HTMLElement>('[data-count]')!;
  const clear = form.querySelector<HTMLButtonElement>('[type=reset]')!;
  const read = () => Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]).filter(([, value]) => value));
  const apply = () => {
    const { q = '', type, year } = read();
    const words = q.toLowerCase().split(/\s+/);
    let shown = 0;
    items.forEach(({ element, text }) => {
      const match = (!type || element.dataset.type === type) && (!year || element.dataset.year === year) && words.every((word: string) => text.includes(word));
      element.hidden = !match;
      shown += Number(match);
    });
    groups.forEach((group) => { group.hidden = !group.querySelector('[data-item]:not([hidden])'); });
    clear.hidden = !(q || type || year);
    count.textContent = clear.hidden ? `${items.length} ${form.dataset.noun}` : shown ? `${shown} of ${items.length} ${form.dataset.noun}` : `No ${form.dataset.noun} match.`;
  };
  const change = () => {
    apply();
    const query = new URLSearchParams(read()).toString();
    history.replaceState(null, '', query ? `?${query}` : location.pathname);
  };
  new URLSearchParams(location.search).forEach((value, key) => {
    const field = form.elements.namedItem(key);
    if (field && 'value' in field) (field as HTMLInputElement | RadioNodeList).value = value;
  });
  form.addEventListener('input', change);
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => setTimeout(() => { change(); form.querySelector('input')!.focus(); }));
  apply();
}

function setUpContact() {
  const form = document.querySelector<HTMLFormElement>('[data-contact]');
  if (!form) return;
  const status = form.querySelector<HTMLElement>('[data-status]')!;
  const button = form.querySelector('button')!;
  const openedAt = Date.now();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const show = (text: string, state: string) => { status.textContent = text; status.dataset.state = state; };
    button.disabled = true;
    show('Sending…', 'busy');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), elapsed: Date.now() - openedAt }),
      });
      if (response.ok) {
        form.reset();
        show('Thank you. Your message was sent.', 'done');
      } else {
        const body = await response.json().catch(() => null);
        show(body?.error?.message ?? 'Your message was not sent. Please try again later.', 'error');
      }
    } catch {
      show('Your message was not sent. Check your connection and try again.', 'error');
    } finally {
      button.disabled = false;
    }
  });
}

setUpTheme();
setUpMenu();
setUpSmoothScroll();
setUpProgress();
setUpActiveSection();
setUpFilters();
setUpReveal();
void setUpNewsLinks();
setUpContact();
