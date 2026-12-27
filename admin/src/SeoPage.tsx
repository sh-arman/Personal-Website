import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import type { SiteContent } from '../../shared/content.ts';
import { checkPages, isDrawn, pagesOf, shareImageOf, withoutAltText, type PageInfo } from '../../shared/seo.ts';
import type { CollectionName } from '../../shared/schema.ts';
import { api, itemUrl, mediaUrl, type Media, type Values } from './api.ts';
import { Icon } from './icons.tsx';
import { withValues } from './Preview.tsx';
import { Loading, Page, Panel, SearchBox, useLoad, usePages } from './ui.tsx';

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

const editUrl = ({ source }: PageInfo) => (source.id ? itemUrl(source.collection, source.id) : `#/${source.collection}`);

export function SeoPage({ siteUrl }: { siteUrl: string }) {
  const { data, error, reload } = useLoad(api.content, []);
  const [open, setOpen] = useState('');
  const [search, setSearch] = useState('');
  const pages = data ? pagesOf(data) : [];
  const { shown: rows, pager } = usePages(pages.filter((page) => `${page.label} ${page.path}`.toLowerCase().includes(search.toLowerCase())), search);
  if (!data) return <Page title="SEO settings"><Loading error={error} retry={reload} /></Page>;
  const findings = checkPages(data, siteUrl);
  const noAlt = withoutAltText(data);
  const { settings } = data;
  const shown = pages.filter((page) => !page.noIndex).length;
  const problems = findings.length + noAlt.length;
  return (
    <Page title="SEO settings" note="How your pages look in search results and when someone shares them." actions={<a class="button primary" href="#/settings">Edit home page and verification</a>}>
      <div class="seo">
        <Panel title="Setup">
          <dl>
            <div><dt>Main address</dt><dd><a href={siteUrl} target="_blank" rel="noopener">{siteUrl}</a><p class="help">Every page names this as its address. It comes from GitHub Pages. To change it, add your own domain in the <a href="https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site" target="_blank" rel="noopener">GitHub Pages settings</a>.</p></dd></div>
            <div><dt>Sitemap</dt><dd><a href={`${siteUrl}sitemap.xml`} target="_blank" rel="noopener">{siteUrl}sitemap.xml</a><p class="help">{shown} of {pages.length} pages. Drafts are never listed.</p></dd></div>
            <div><dt>Google</dt><dd>{settings.googleVerification ? 'Verification code is on the site.' : 'No verification code yet.'} <a href="https://search.google.com/search-console" target="_blank" rel="noopener">Open Search Console</a></dd></div>
            <div><dt>Bing</dt><dd>{settings.bingVerification ? 'Verification code is on the site.' : 'No verification code yet.'} <a href="https://www.bing.com/webmasters" target="_blank" rel="noopener">Open Webmaster Tools</a></dd></div>
          </dl>
        </Panel>
        <Panel title={problems ? `To check (${problems})` : 'Nothing to fix'}>
          {problems ? (
            <ul class="findings">
              {findings.map(({ path, text }) => {
                const page = pages.find((item) => item.path === path);
                return <li key={path + text}><Icon name="alert" /><div><a href={page ? editUrl(page) : '#/news'}>{page?.label ?? 'News'}</a><p>{text}</p></div></li>;
              })}
              {noAlt.map((item) => <li key={item.id}><Icon name="alert" /><div><a href="#/media">{item.filename}</a><p>This picture has no alt text.</p></div></li>)}
            </ul>
          ) : <p class="help">Every public page has its own title and description, pictures have alt text, and links inside your texts work.</p>}
        </Panel>
      </div>
      <div class="toolbar-row"><h2>Public pages</h2><SearchBox placeholder="Search pages" value={search} onInput={setSearch} /></div>
      <div class="table">
        <table>
          <thead><tr><th>Page</th><th class="wide-only">Address</th><th class="wide-only">Search engines</th><th><span class="hidden">Actions</span></th></tr></thead>
          <tbody>{rows.map((page) => (
            <Fragment key={page.path}>
              <tr>
                <td class="main"><button type="button" class="item-title" aria-expanded={open === page.path} onClick={() => setOpen(open === page.path ? '-' : page.path)}><Icon name="chevron" />{page.label}</button><span class="phone-only">/{page.path}</span></td>
                <td class="wide-only path">/{page.path}</td>
                <td class="wide-only"><span class={`status ${page.noIndex ? 'draft' : 'published'}`}>{page.noIndex ? 'Hidden' : 'Listed'}</span></td>
                <td class="row-actions"><a href={editUrl(page)} aria-label={`Edit ${page.label}`}>Edit</a></td>
              </tr>
              {open === page.path && <tr class="detail"><td colSpan={4}><Appearance page={page} content={data} siteUrl={siteUrl} isPublic /></td></tr>}
            </Fragment>
          ))}</tbody>
        </table>
        {pager}
      </div>
    </Page>
  );
}
