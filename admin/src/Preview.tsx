import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { useEffect, useState } from 'preact/hooks';
import type { Post, Project, SiteContent } from '../../shared/content.ts';
import { collections, type CollectionName } from '../../shared/schema.ts';
import type { SiteContext } from '../../site/src/components/context.ts';
import { HomePage, PostPage, ProjectPage } from '../../site/src/components/pages.tsx';
import siteCss from '../../site/src/styles/site.css?url';
import { api, type Media, type Values } from './api.ts';
import { Dialog, Loading, useLoad } from './ui.tsx';

interface Props { name: CollectionName; id: string; values: Values; library: Media[]; siteUrl: string; onClose: () => void }

/** Puts the values from the form, saved or not, into the site exactly where they would appear. */
function withValues(content: SiteContent, { name, id, values, library }: Props): SiteContent {
  const media = { ...content.media, ...Object.fromEntries(library.map((item) => [item.id, item])) };
  if (collections[name].singleton) return { ...content, media, [name]: values };
  const entry = { ...values, id, slug: String(values.slug || 'preview'), publishedAt: '' };
  const list = content[name] as { id: string }[];
  const next = list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? entry : item)) : [entry, ...list];
  return { ...content, media, [name]: next };
}

/** The real site components and styles, so what you see here is what will be published. */
function renderPreview(data: SiteContent, props: Props) {
  const { name, id, siteUrl } = props;
  const content = withValues(data, props);
  const site: SiteContext = { content, base: siteUrl, mediaBase: '/api/admin/media' };
  let page: VNode = <HomePage site={site} />;
  if (name === 'posts') page = <PostPage site={site} post={content.posts.find((item) => item.id === id) as Post} />;
  if (name === 'projects') {
    const project = content.projects.find((item) => item.id === id) as Project;
    if (project.description || project.images.length) page = <ProjectPage site={site} project={project} />;
  }
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="${siteCss}"></head><body>${renderToString(page)}</body></html>`;
}

export function Preview(props: Props) {
  const { name, onClose } = props;
  const [phone, setPhone] = useState(false);
  // Rendered while loading, not during this component's own render, because the two would share hook state.
  const { data: html, error, reload } = useLoad(async () => renderPreview(await api.preview(), props), []);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  useEffect(() => {
    if (!frame) return;
    const show = () => {
      frame.contentDocument?.addEventListener('click', (event) => { if ((event.target as Element).closest('a, button')) event.preventDefault(); });
      if (!['profile', 'settings', 'posts'].includes(name)) frame.contentDocument?.getElementById(name)?.scrollIntoView();
    };
    frame.addEventListener('load', show);
    return () => frame.removeEventListener('load', show);
  }, [frame]);
  return (
    <Dialog wide title="Preview" onClose={onClose}>
      <div class="preview-size" role="group" aria-label="Preview size">
        <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button>
        <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
      </div>
      {html ? <iframe ref={setFrame} class={phone ? 'phone' : ''} title="Page preview" sandbox="allow-same-origin" srcDoc={html} /> : <Loading error={error} retry={reload} />}
    </Dialog>
  );
}
