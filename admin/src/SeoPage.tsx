import { useState } from 'preact/hooks';
import type { SiteContent } from '../../shared/content.ts';
import { checkPages, isDrawn, pagesOf, shareImageOf, withoutAltText, type PageInfo } from '../../shared/seo.ts';
import type { CollectionName } from '../../shared/schema.ts';
import { api, mediaUrl, type Media, type Values } from './api.ts';
import { Icon } from './icons.tsx';
import { withValues } from './Preview.tsx';
import { Loading, Page, useLoad } from './ui.tsx';

/** A likeness of a search result and of a shared link. The services decide the final look. */
function Appearance({ page, content, siteUrl, isPublic }: { page: PageInfo; content: SiteContent; siteUrl: string; isPublic: boolean }) {
  const { host, pathname } = new URL(siteUrl + page.path);
  const image = shareImageOf(page, content, isDrawn(page, content.media));
  const src = image.uploaded ? mediaUrl(image.uploaded.id, 'share.jpg') : isPublic && !page.noIndex ? siteUrl + image.path : `${siteUrl}images/share.jpg`;
  return (
    <div class="appearance">
      <figure>
        <figcaption>Search result</figcaption>
        <div class="result">
          <span>{host}{pathname.replace(/\/$/, '').replaceAll('/', ' › ')}</span>
          <strong>{page.title}</strong>
          <p>{page.description || 'No description. Search engines will pick a piece of the page.'}</p>
        </div>
      </figure>
      <figure>
        <figcaption>Shared link</figcaption>
        <div class="shared"><img src={src} alt="Sharing image" loading="lazy" /><div><strong>{page.title}</strong><span>{host}</span></div></div>
        {!image.uploaded && !isPublic && <p class="help">After publishing, the website draws an image with this title.</p>}
      </figure>
    </div>
  );
}

/** Under the search fields of a form. Follows what is typed. */
export function SearchPreview({ name, id, values, library, siteUrl }: { name: CollectionName; id: string; values: Values; library: Media[]; siteUrl: string }) {
  const { data } = useLoad(api.preview, []);
  const live = useLoad(api.content, []);
  if (!data) return null;
  const find = (content: SiteContent) => pagesOf(content).find((page) => page.source.collection === name && page.source.id === id);
  const content = withValues(data, { name, id, values, library });
  const page = find(content);
  if (!page) return <p class="help">This project has no page of its own yet. Add a detailed description or more images to give it one.</p>;
  return <Appearance page={page} content={content} siteUrl={siteUrl} isPublic={Boolean(live.data && find(live.data)?.path === page.path)} />;
}

const editUrl = ({ source }: PageInfo) => `#/${source.collection}${source.id && !['settings', 'profile'].includes(source.id) ? `/${source.id}` : ''}`;

export function SeoPage({ siteUrl }: { siteUrl: string }) {
  const { data, error, reload } = useLoad(api.content, []);
  const [open, setOpen] = useState('');
  if (!data) return <Page title="Search and sharing"><Loading error={error} retry={reload} /></Page>;
  const pages = pagesOf(data);
  const findings = checkPages(data, siteUrl);
  const noAlt = withoutAltText(data);
  const { settings } = data;
  const shown = pages.filter((page) => !page.noIndex).length;
  const problems = findings.length + noAlt.length;
  return (
    <Page title="Search and sharing" actions={<a class="button primary" href="#/settings">Edit home page and verification</a>}>
      <div class="seo">
        <section>
          <h2>Setup</h2>
          <dl>
            <div><dt>Main address</dt><dd><a href={siteUrl} target="_blank" rel="noopener">{siteUrl}</a><p class="help">Every page names this as its address. It comes from GitHub Pages. To change it, add your own domain in the <a href="https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site" target="_blank" rel="noopener">GitHub Pages settings</a>.</p></dd></div>
            <div><dt>Sitemap</dt><dd><a href={`${siteUrl}sitemap.xml`} target="_blank" rel="noopener">{siteUrl}sitemap.xml</a><p class="help">{shown} of {pages.length} pages. Drafts are never listed.</p></dd></div>
            <div><dt>Google</dt><dd>{settings.googleVerification ? 'Verification code is on the site.' : 'No verification code yet.'} <a href="https://search.google.com/search-console" target="_blank" rel="noopener">Open Search Console</a></dd></div>
            <div><dt>Bing</dt><dd>{settings.bingVerification ? 'Verification code is on the site.' : 'No verification code yet.'} <a href="https://www.bing.com/webmasters" target="_blank" rel="noopener">Open Webmaster Tools</a></dd></div>
          </dl>
        </section>
        <section>
          <h2>{problems ? `To check (${problems})` : 'Nothing to fix'}</h2>
          {problems ? (
            <ul class="findings">
              {findings.map(({ path, text }) => {
                const page = pages.find((item) => item.path === path);
                return <li key={path + text}><Icon name="alert" /><div><a href={page ? editUrl(page) : '#/news'}>{page?.label ?? 'News'}</a><p>{text}</p></div></li>;
              })}
              {noAlt.map((item) => <li key={item.id}><Icon name="alert" /><div><a href="#/media">{item.filename}</a><p>This picture has no alt text.</p></div></li>)}
            </ul>
          ) : <p class="help">Every public page has its own title and description, pictures have alt text, and links inside your texts work.</p>}
        </section>
        <section>
          <h2>Public pages</h2>
          <ul class="items">
            {pages.map((page) => (
              <li key={page.path}>
                <div class="item-main">
                  <button type="button" class="link item-title" aria-expanded={open === page.path} onClick={() => setOpen(open === page.path ? '-' : page.path)}>{page.label}</button>
                  <span class="item-meta">/{page.path}{page.noIndex && ' · hidden from search engines'}</span>
                  {open === page.path && <Appearance page={page} content={data} siteUrl={siteUrl} isPublic />}
                </div>
                <a class="button" href={editUrl(page)} aria-label={`Edit ${page.label}`}>Edit</a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Page>
  );
}
