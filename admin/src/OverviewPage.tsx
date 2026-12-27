import type { ComponentChildren } from 'preact';
import { collections } from '../../shared/schema.ts';
import { api, formatSize, formatTime, itemUrl, timeAgo, type OverviewRow } from './api.ts';
import { Icon } from './icons.tsx';
import { createLinks, SiteState } from './Shell.tsx';
import { adminName, Loading, Page, Panel, StatusLabel, useLoad } from './ui.tsx';

const historyLabels: Record<string, string> = { committed: 'Sent to the website', unchanged: 'Nothing to change', failed: 'Failed', running: 'Running' };

const Figure = ({ label, value, href }: { label: string; value: string | number; href: string }) => <a href={href}><span>{label}</span><strong>{value}</strong></a>;

const Time = ({ at }: { at: string }) => <time dateTime={at} title={formatTime(at)}>{timeAgo(at)}</time>;

const Rows = ({ rows, empty, children }: { rows: OverviewRow[]; empty: string; children: (row: OverviewRow) => ComponentChildren }) => (rows.length
  ? <ul class="rows-list">{rows.slice(0, 6).map((row) => <li key={row.collection + row.id}><Icon name={row.collection} /><a href={itemUrl(row.collection, row.id)}>{row.title || collections[row.collection].label}</a>{children(row)}</li>)}</ul>
  : <p class="help">{empty}</p>);

const loadAll = async () => {
  const [overview, status, messages] = await Promise.all([api.overview(), api.status(), api.messages()]);
  return { ...overview, status, messages };
};

export function OverviewPage({ siteUrl }: { siteUrl: string }) {
  const { data, error, reload } = useLoad(loadAll, []);
  const hour = new Date().getHours();
  const title = `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${adminName}`;
  if (!data) return <Page title={title}><Loading error={error} retry={reload} /></Page>;
  const { counts, status, messages, storage } = data;
  const total = (key: 'published' | 'drafts' | 'changed') => counts.reduce((sum, row) => sum + row[key], 0);
  /** Opens the list that holds most of what the figure counts. */
  const biggest = (key: 'published' | 'drafts' | 'changed', view: string) => {
    const row = counts.reduce((best, next) => (next[key] > best[key] ? next : best));
    return `#/${row.collection}?status=${view}`;
  };
  return (
    <Page title={title} note="Manage your research, publications, projects and professional profile." actions={
      <><SiteState state={status.state} /><a class="button" href={siteUrl} target="_blank" rel="noopener">View website<Icon name="external" /></a></>
    }>
      <div class="figures">
        <Figure label="Published" value={total('published')} href={biggest('published', 'published')} />
        <Figure label="Drafts" value={total('drafts')} href={biggest('drafts', 'draft')} />
        <Figure label="Pending changes" value={total('changed')} href={biggest('changed', 'changed')} />
        <Figure label="Unread messages" value={data.unreadMessages} href="#/messages" />
        <Figure label="Storage used" value={formatSize(storage.used)} href="#/storage" />
      </div>
      <nav class="quick" aria-label="Quick actions">{createLinks.map(([href, label, icon]) => <a key={href} class="button" href={href}><Icon name={icon} />{label}</a>)}</nav>

      <div class="columns">
        <div>
          <Panel title="Needs attention"><Rows rows={data.waiting} empty="No drafts and no unpublished changes.">{(row) => <><StatusLabel status={row.status} /><Time at={row.updatedAt} /></>}</Rows></Panel>
          <Panel title="Recently updated"><Rows rows={data.recent} empty="Nothing here yet.">{(row) => <><small>{collections[row.collection].label}</small><Time at={row.updatedAt} /></>}</Rows></Panel>
          <Panel title="Recently published"><Rows rows={data.published} empty="Nothing is published yet.">{(row) => <><small>{collections[row.collection].label}</small><Time at={row.publishedAt!} /></>}</Rows></Panel>
        </div>
        <div>
          <Panel title="Contact messages" link={['#/messages', 'View all']}>
            {messages.length ? <ul class="rows-list two">{messages.slice(0, 4).map((message) => (
              <li key={message.id} class={message.isRead ? '' : 'unread'}><a href={`#/messages/${message.id}`}>{message.subject}{!message.isRead && <span class="hidden"> (unread)</span>}</a><Time at={message.createdAt} /><small>{message.name}</small></li>
            ))}</ul> : <p class="help">Messages from your contact form arrive here.</p>}
          </Panel>
          <Panel title="Publishing activity">
            {data.history.length ? <ul class="rows-list two">{data.history.slice(0, 5).map((row) => (
              <li key={row.id}><span class="action">{row.action}</span><Time at={row.createdAt} /><small class={row.status === 'failed' ? 'bad' : ''}>{historyLabels[row.status]}{row.error && `. ${row.error}`}</small></li>
            ))}</ul> : <p class="help">Nothing has been published from here yet.</p>}
          </Panel>
          <Panel title="Storage" link={['#/storage', 'Manage']}>
            <progress aria-label="Storage used" value={storage.used} max={storage.limit} />
            <p class="help">{`${formatSize(storage.used)} of ${formatSize(storage.limit)} used`}</p>
            <a class="text-link" href="/api/admin/backup" download><Icon name="download" />Download a backup</a>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
