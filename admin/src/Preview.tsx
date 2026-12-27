import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Post, Project, Publication, SiteContent } from '../../shared/content.ts';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { hasProjectPage } from '../../shared/seo.ts';
import type { SiteContext } from '../../site/src/components/context.ts';
import { ExperiencePage, HomePage, PostPage, ProjectPage, ProjectsPage, PublicationPage } from '../../site/src/components/pages.tsx';
import siteCss from '../../site/src/styles/site.css?url';
import { api, type Media, type Values } from './api.ts';
import { IconButton, Loading, useLoad } from './ui.tsx';

interface Props { name: CollectionName; id: string; values: Values; library: Media[]; siteUrl: string; onClose: () => void }

/** Puts the values from the form, saved or not, into the site exactly where they would appear. */
export function withValues(content: SiteContent, { name, id, values, library }: Pick<Props, 'name' | 'id' | 'values' | 'library'>): SiteContent {
  const media = { ...content.media, ...Object.fromEntries(library.map((item) => [item.id, item])) };
  if (collections[name].singleton) return { ...content, media, [name]: values };
  const entry = { ...values, id, slug: String(values.slug || 'preview'), publishedAt: '' };
  const list = content[name] as { id: string }[];
  const next = list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? entry : item)) : [entry, ...list];
  return { ...content, media, [name]: next };
}

/** The real site components and styles, so what you see here is what will be published. */
function renderBody(data: SiteContent, props: Props) {
  const { name, id, siteUrl } = props;
  const content = withValues(data, props);
  const site: SiteContext = { content, base: siteUrl, mediaBase: '/api/admin/media' };
  let page: VNode = <HomePage site={site} />;
  if (name === 'posts') page = <PostPage site={site} post={content.posts.find((item) => item.id === id) as Post} />;
  if (name === 'publications') page = <PublicationPage site={site} item={content.publications.find((item) => item.id === id) as Publication} />;
  if (name === 'experience') page = <ExperiencePage site={site} />;
  if (name === 'projects') {
    const project = content.projects.find((item) => item.id === id) as Project;
    page = hasProjectPage(project) ? <ProjectPage site={site} project={project} /> : <ProjectsPage site={site} />;
  }
  return renderToString(page);
}

const emptyPage = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="${siteCss}"></head><body></body></html>`;
const widths = { desktop: 1180, phone: 390 };

/** A small picture of the home page, drawn from the latest content. */
export function SiteThumbnail({ siteUrl }: { siteUrl: string }) {
  const { data: body } = useLoad(async () => renderToString(<HomePage site={{ content: await api.preview(), base: siteUrl, mediaBase: '/api/admin/media' }} />), []);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <figure class="thumbnail">
      <div ref={box} inert>{body && <iframe title="Home page" sandbox="allow-same-origin" srcDoc={emptyPage.replace('<body>', `<body>${body}`)} style={{ transform: `scale(${width / widths.desktop})` }} />}</div>
      <figcaption>Your home page, with drafts</figcaption>
    </figure>
  );
}

/** Sits beside the form and follows what is typed. */
export function Preview(props: Props) {
  const { name, id, values, library, onClose } = props;
  const [size, setSize] = useState<keyof typeof widths>(innerWidth < 720 ? 'phone' : 'desktop');
  const { data, error, reload } = useLoad(api.preview, []);
  const [page, setPage] = useState<Document | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const shown = useRef(false);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  // Drawn from a timer, not during this component's own render, because the two would share hook state.
  useEffect(() => {
    if (!data || !page) return;
    const timer = setTimeout(() => {
      page.body.innerHTML = renderBody(data, props);
      // Not scrollIntoView, which would also scroll the form.
      const section = ['profile', 'settings', 'posts'].includes(name) ? null : page.getElementById(name);
      if (!shown.current && section) page.defaultView!.scrollTo(0, section.getBoundingClientRect().top - 60);
      shown.current = true;
    }, shown.current ? 250 : 0);
    return () => clearTimeout(timer);
  }, [data, page, id, values, library]);

  const scale = Math.min(1, room.width / widths[size] || 1);
  return (
    <section class="preview" aria-label="Preview">
      <header>
        <h2>Preview</h2>
        <div role="group" aria-label="Preview size">
          <IconButton icon="desktop" label="Desktop" pressed={size === 'desktop'} onClick={() => setSize('desktop')} />
          <IconButton icon="phone" label="Phone" pressed={size === 'phone'} onClick={() => setSize('phone')} />
        </div>
        <IconButton icon="remove" label="Close preview" onClick={onClose} />
      </header>
      <div ref={stage} class="stage">
        {!data && <Loading error={error} retry={reload} />}
        <iframe title="Page preview" sandbox="allow-same-origin" srcDoc={emptyPage} hidden={!data} style={{ width: `${widths[size]}px`, height: `${room.height / scale}px`, transform: `scale(${scale})` }}
          onLoad={(event) => {
            const loaded = event.currentTarget.contentDocument!;
            loaded.addEventListener('click', (click) => { if ((click.target as Element).closest('a, button')) click.preventDefault(); });
            setPage(loaded);
          }} />
      </div>
    </section>
  );
}
