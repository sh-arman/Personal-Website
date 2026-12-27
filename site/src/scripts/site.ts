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
  draw();
}

function setUpActiveSection() {
  const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.nav a[href^="#"]')].map((link) => [link.dataset.section, link]));
  const sections = [...document.querySelectorAll<HTMLElement>('main > section[id]')];
  if (!links.size) return;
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
  const targets = document.querySelectorAll<HTMLElement>('main > section > :not(.entries, .projects, details), .entries > li, .projects > li');
  const observer = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach((entry, order) => {
      const target = entry.target as HTMLElement;
      target.style.setProperty('--order', String(Math.min(order, 6)));
      target.classList.add('seen');
      observer.unobserve(target);
    });
  }, { rootMargin: '0px 0px -6% 0px' });
  targets.forEach((target) => {
    // Anything already on screen stays put, so the first paint never flickers.
    if (target.getBoundingClientRect().top < innerHeight) return;
    target.classList.add('reveal');
    observer.observe(target);
  });
}

function setUpFilters() {
  const form = document.querySelector<HTMLFormElement>('[data-filters]');
  if (!form) return;
  const entries = [...document.querySelectorAll<HTMLElement>('#publications .entry')];
  form.addEventListener('input', () => {
    const { year, category } = Object.fromEntries(new FormData(form));
    entries.forEach((entry) => { entry.hidden = Boolean((year && entry.dataset.year !== year) || (category && entry.dataset.category !== category)); });
    const count = entries.filter((entry) => !entry.hidden).length;
    form.querySelector('[data-count]')!.textContent = `${count} ${count === 1 ? 'publication' : 'publications'}`;
  });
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
setUpReveal();
setUpFilters();
setUpContact();
