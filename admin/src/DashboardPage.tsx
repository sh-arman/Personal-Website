import type { ComponentChildren } from 'preact';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, formatSize, formatTime, timeAgo, type Overview } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { SiteThumbnail } from './Preview.tsx';
import { Loading, More, Page, stateLabels, useLoad } from './ui.tsx';

const quickActions: [string, string, IconName][] = [
  ['#/news/new', 'Add news', 'news'], ['#/publications/new', 'Add publication', 'publications'], ['#/projects/new', 'Add project', 'projects'],
  ['#/posts/new', 'Write article', 'posts'], ['#/media', 'Upload files', 'media'], ['#/resumes', 'Upload resume', 'resumes'],
];
const historyLabels: Record<string, string> = { committed: 'Sent to the website', unchanged: 'Nothing to change', failed: 'Failed', running: 'Running' };
const itemUrl = (name: CollectionName, id: string) => (collections[name].singleton ? `#/${name}` : `#/${name}/${id}`);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function Card({ title, link, class: className = '', children }: { title: string; link?: [string, string]; class?: string; children: ComponentChildren }) {
  return <section class={`card ${className}`}><header><h2>{title}</h2>{link && <a href={link[0]}>{link[1]}</a>}</header>{children}</section>;
}

function Stat({ icon, tone, value, label, note, href }: { icon: IconName; tone: string; value: number; label: string; note: string; href: string }) {
  return <a class={`stat ${tone}`} href={href}><span class="stat-icon"><Icon name={icon} /></span><strong>{value}</strong><span>{label}</span><small>{note}</small></a>;
}

function Years({ dates }: { dates: string[] }) {
  const counts = new Map<number, number>();
  for (const year of dates.map((date) => Number(date.slice(0, 4))).filter(Boolean)) counts.set(year, (counts.get(year) ?? 0) + 1);
  if (!counts.size) return <p class="help">Published papers with a date appear here.</p>;
  const last = Math.max(...counts.keys());
  const first = Math.max(Math.min(...counts.keys()), last - 7);
  const top = Math.max(...counts.values());
  return (
    <ol class="years">{Array.from({ length: last - first + 1 }, (_, i) => first + i).map((year) => {
      const count = counts.get(year) ?? 0;
      return <li key={year} title={`${year}: ${plural(count, 'publication')}`}><b>{count}</b><i style={{ height: `${(count / top) * 100}%` }} /><span>{year}</span></li>;
    })}</ol>
  );
}

function Sections({ counts }: { counts: Overview['counts'] }) {
  const top = Math.max(1, ...counts.map((row) => row.published + row.drafts));
  return (
    <>
      <p class="legend"><span class="published">Published</span><span class="changed">With unpublished changes</span><span class="draft">Draft</span></p>
      <ul class="sections">{counts.map(({ collection: name, published, drafts, changed }) => {
        const { label, singular } = collections[name];
        const parts = [['published', published - changed, 'published'], ['changed', changed, 'with unpublished changes'], ['draft', drafts, plural(drafts, 'draft').replace(/^\d+ /, '')]] as const;
        const text = parts.filter(([, count]) => count).map(([, count, word]) => `${count} ${word}`).join(', ') || 'Nothing yet';
        return (
          <li key={name} title={`${label}: ${text}`}>
            <a href={`#/${name}`}><Icon name={name} />{label}</a>
            <span class="bar" aria-hidden="true">{parts.map(([status, count]) => count > 0 && <i key={status} class={status} style={{ width: `${(count / top) * 100}%` }} />)}</span>
            <span class="total">{published + drafts}<span class="hidden">{`: ${text}`}</span></span>
            <a class="icon-button" href={`#/${name}/new`} aria-label={`Add ${singular}`} title={`Add ${singular}`}><Icon name="add" /></a>
          </li>
        );
      })}</ul>
    </>
  );
}

const loadAll = async () => {
  const [overview, status, messages, resumes, papers] = await Promise.all([api.overview(), api.status(), api.messages(), api.resumes(), api.list('publications')]);
  return { ...overview, status, messages, resume: resumes.find(({ isActive }) => isActive), papers: papers.filter((row) => row.status !== 'draft') };
};

export function DashboardPage({ siteUrl }: { siteUrl: string }) {
  const { data, error, reload } = useLoad(loadAll, []);
  if (!data) return <Page title="Dashboard"><Loading error={error} retry={reload} /></Page>;
  const { counts, status, messages, resume, storage } = data;
  const total = (key: 'published' | 'drafts' | 'changed') => counts.reduce((sum, row) => sum + row[key], 0);
  const [published, drafts, changed] = [total('published'), total('drafts'), total('changed')];
  /** The list with the most of what the tile counts. */
  const biggest = (key: 'drafts' | 'changed', view: string) => {
    const row = counts.reduce((best, next) => (next[key] > best[key] ? next : best));
    return row[key] ? `#/${row.collection}?status=${view}` : '#/publications';
  };
  const bad = status.state === 'failed' || status.state === 'build_failed';
  return (
    <Page title="Dashboard" actions={
      <More label="New" text="New" icon="add">{quickActions.slice(0, 4).map(([href, label, icon]) => <a key={href} href={href}><Icon name={icon} />{label}</a>)}</More>
    }>
      <div class="dashboard">
        <section class="site-card">
          <div>
            <p class={`site-state ${bad ? 'failed' : status.state}`}>{stateLabels[status.state]}</p>
            <h2>{changed ? `${plural(changed, 'edit is', 'edits are')} waiting to be published` : 'Everything you published is on your website'}</h2>
            <p>{status.at ? `Last sent ${timeAgo(status.at).toLowerCase()}.` : 'Nothing has been sent to the website yet.'}{drafts > 0 && ` ${plural(drafts, 'draft')} only you can see.`}</p>
            <div class="actions">
              <a class="button" href={siteUrl} target="_blank" rel="noopener"><Icon name="external" />Open website</a>
              {changed > 0 && <a class="button ghost" href={biggest('changed', 'changed')}>Review edits</a>}
            </div>
          </div>
          <SiteThumbnail siteUrl={siteUrl} />
        </section>

        <div class="stats">
          <Stat icon="check" tone="good" value={published} label="Published" note={`In ${plural(counts.filter((row) => row.published).length, 'section')}`} href="#/publications?status=published" />
          <Stat icon="publish" tone="warn" value={changed} label="Unpublished edits" note={changed ? 'Not online yet' : 'All online'} href={biggest('changed', 'changed')} />
          <Stat icon="posts" tone="plain" value={drafts} label="Drafts" note={drafts ? 'Only you can see them' : 'None waiting'} href={biggest('drafts', 'draft')} />
          <Stat icon="messages" tone="info" value={data.unreadMessages} label="Unread messages" note={`${messages.length} in total`} href="#/messages" />
        </div>

        <Card title="Quick actions" class="wide">
          <div class="quick">{quickActions.map(([href, label, icon]) => <a key={href} href={href}><Icon name={icon} />{label}</a>)}</div>
        </Card>

        <Card title="Content" class="half"><Sections counts={counts} /></Card>
        <Card title="Publications by year" link={['#/publications', 'All publications']} class="half"><Years dates={data.papers.map((row) => row.date)} /></Card>

        <Card title="Recently edited">
          <ul class="feed">{data.recent.slice(0, 6).map((row) => (
            <li key={row.collection + row.id}><Icon name={row.collection} /><div><a href={itemUrl(row.collection, row.id)}>{row.title}</a><small title={formatTime(row.updatedAt)}>{`${collections[row.collection].label} · ${timeAgo(row.updatedAt)}`}</small></div></li>
          ))}</ul>
        </Card>
        <Card title="Publishing history">
          {data.history.length ? <ul class="feed">{data.history.slice(0, 6).map((row) => (
            <li key={row.id} class={row.status === 'failed' ? 'failed' : ''}><Icon name={row.status === 'failed' ? 'alert' : 'publish'} /><div><span class="feed-title">{row.action}</span><small title={formatTime(row.createdAt)}>{`${historyLabels[row.status]} · ${timeAgo(row.createdAt)}`}</small>{row.error && <small class="bad">{row.error}</small>}</div></li>
          ))}</ul> : <p class="help">Nothing has been published from here yet.</p>}
        </Card>
        <div class="stack">
          <Card title="Messages" link={['#/messages', 'Open inbox']}>
            {messages.length ? <ul class="feed">{messages.slice(0, 2).map((message) => (
              <li key={message.id}><Icon name="mail" /><div><a href={`#/messages/${message.id}`}>{message.subject}</a><small>{`${message.name} · ${timeAgo(message.createdAt)}`}</small></div></li>
            ))}</ul> : <p class="help">Messages from your contact form arrive here.</p>}
          </Card>
          <Card title="Resume" link={['#/resumes', 'Manage']}>
            {resume ? <ul class="feed"><li><Icon name="pdf" /><div><a href="/resume.pdf" target="_blank">{resume.filename}</a><small>{`On the website · uploaded ${timeAgo(resume.createdAt).toLowerCase()}`}</small></div></li></ul>
              : <p class="help">No resume here yet. The website uses the external CV link from your profile.</p>}
          </Card>
          <Card title="Storage" link={['#/storage', 'Manage']}>
            <progress class="storage" aria-label="Storage used" value={storage.used} max={storage.limit} />
            <p class="help">{`${formatSize(storage.used)} of ${formatSize(storage.limit)} used`}</p>
            <a class="button" href="/api/admin/backup" download><Icon name="download" />Download a backup</a>
          </Card>
        </div>
      </div>
    </Page>
  );
}
