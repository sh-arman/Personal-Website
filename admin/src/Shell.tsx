import { useCallback, useEffect, useState } from 'preact/hooks';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, type PublishState } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { savedTheme, setTheme, type Theme } from './theme.ts';
import { adminName, IconButton, More, notifyError, notifyPublished, stateLabels } from './ui.tsx';

const content: CollectionName[] = ['profile', 'news', 'publications', 'projects', 'experience', 'education', 'achievements', 'posts'];
export const menu: { heading?: string; links: [path: string, label: string, icon: IconName][] }[] = [
  { links: [['', 'Overview', 'overview'], ['messages', 'Contact messages', 'messages']] },
  { heading: 'Content', links: content.map((name) => [name, collections[name].label, name]) },
  { heading: 'Files', links: [['media', 'Media library', 'media'], ['resumes', 'Resume manager', 'resumes'], ['storage', 'Storage', 'storage']] },
  { heading: 'Settings', links: [['settings', 'Website settings', 'settings'], ['seo', 'SEO settings', 'search']] },
];
export const createLinks: [href: string, label: string, icon: IconName][] = [
  ['#/publications/new', 'New publication', 'publications'], ['#/projects/new', 'New project', 'projects'], ['#/experience/new', 'New experience', 'experience'],
  ['#/news/new', 'Add news', 'news'], ['#/posts/new', 'Write article', 'posts'], ['#/resumes', 'Upload resume', 'resumes'],
];
const initials = adminName.split(' ').map(([letter]) => letter).join('');

export const Brand = () => <span class="brand"><span class="mark" aria-hidden="true">{initials}</span><span class="label">{adminName}</span></span>;

function PublishStatus() {
  const [status, setStatus] = useState<PublishState | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(() => { api.status().then(setStatus, () => {}); }, []);
  useEffect(() => {
    check();
    addEventListener('publish', check);
    return () => removeEventListener('publish', check);
  }, []);
  useEffect(() => {
    if (status?.state !== 'building' || Date.now() - Date.parse(status.at!) > 600_000) return;
    const timer = setTimeout(check, 12_000);
    return () => clearTimeout(timer);
  }, [status]);
  const retry = async () => {
    setBusy(true);
    try { notifyPublished(await api.sync(), 'The website matches your published content.'); } catch (error) { notifyError(error); }
    setBusy(false);
  };
  if (!status) return null;
  return (
    <div class="publish-state" role="status" data-tip={stateLabels[status.state]}>
      <SiteState state={status.state} />
      <div class="label">
        {status.error && <p>{status.error}</p>}
        {status.state === 'build_failed' && status.url && <a href={status.url} target="_blank" rel="noopener">See what failed</a>}
        {(status.state === 'failed' || status.state === 'never') && <button type="button" class="link" disabled={busy} onClick={retry}>{status.state === 'never' ? 'Connect the website now' : 'Try again'}</button>}
      </div>
    </div>
  );
}

export const SiteState = ({ state }: { state: PublishState['state'] }) => <span class={`site-state ${state}`}><span class="label">{stateLabels[state]}</span></span>;

export function Sidebar({ section, unread, collapsed, email, onLogout }: { section: string; unread: number; collapsed: boolean; email: string; onLogout: () => void }) {
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null);
  const showTip = (event: Event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-tip]');
    const box = target?.getBoundingClientRect();
    setTip(collapsed && target && box ? { text: target.dataset.tip!, top: box.top + box.height / 2 } : null);
  };
  return (
    <aside id="sidebar" onMouseOver={showTip} onFocusIn={showTip} onMouseLeave={() => setTip(null)} onFocusOut={() => setTip(null)}>
      <a class="home" href="#/" data-tip={adminName}><Brand /></a>
      <nav aria-label="Main">{menu.map(({ heading, links }) => (
        <div key={heading}>
          {heading && <h2><span class="label">{heading}</span></h2>}
          <ul>{links.map(([path, label, icon]) => (
            <li key={path}><a href={`#/${path}`} data-tip={label} aria-current={section === path ? 'page' : undefined}><Icon name={icon} /><span class="label">{label}</span>{path === 'messages' && unread > 0 && <span class="count">{unread}<span class="hidden"> unread</span></span>}</a></li>
          ))}</ul>
        </div>
      ))}</nav>
      <div class="sidebar-end">
        <PublishStatus />
        <p class="label email" title={email}>{email}</p>
        <button type="button" data-tip="Log out" onClick={onLogout}><Icon name="logout" /><span class="label">Log out</span></button>
      </div>
      {tip && collapsed && <span class="tip" style={{ top: `${tip.top}px` }} aria-hidden="true">{tip.text}</span>}
    </aside>
  );
}

interface TopbarProps { route: string[]; collapsed: boolean; email: string; siteUrl: string; onCollapse: () => void; onMenu: () => void; onSearch: () => void; onLogout: () => void }
export function Topbar({ route: [section = '', id], collapsed, email, siteUrl, onCollapse, onMenu, onSearch, onLogout }: TopbarProps) {
  const [theme, change] = useState<Theme>(savedTheme);
  const group = menu.find(({ links }) => links.some(([path]) => path === section));
  const label = group?.links.find(([path]) => path === section)?.[1] ?? 'Not found';
  const last = section !== 'messages' && id && (id === 'new' ? 'New' : 'Edit');
  const other = theme === 'light' ? 'dark' : 'light';
  return (
    <header class="topbar">
      <button type="button" class="icon-button menu-button" aria-label="Open menu" aria-controls="sidebar" onClick={onMenu}><Icon name="menu" /></button>
      <button type="button" class="icon-button collapse-button" aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} title={collapsed ? 'Expand menu' : 'Collapse menu'} aria-expanded={!collapsed} aria-controls="sidebar" onClick={onCollapse}><Icon name="sidebar" /></button>
      <nav class="crumbs" aria-label="Breadcrumb"><ol>
        {group?.heading && <li>{group.heading}</li>}
        <li>{last ? <a href={`#/${section}`}>{label}</a> : <span aria-current="page">{label}</span>}</li>
        {last && <li><span aria-current="page">{last}</span></li>}
      </ol></nav>
      <button type="button" class="search-button" onClick={onSearch}><Icon name="search" /><span>Search</span><kbd aria-hidden="true">{navigator.userAgent.includes('Mac') ? '⌘K' : 'Ctrl K'}</kbd></button>
      <More label="Create" class="button" trigger={<><Icon name="add" /><span>Create</span></>}>{createLinks.map(([href, text, icon]) => <a key={href} href={href}><Icon name={icon} />{text}</a>)}</More>
      <IconButton icon={other === 'dark' ? 'moon' : 'sun'} label={`Use the ${other} theme`} onClick={() => { setTheme(other); change(other); }} />
      <More label="Account" class="icon-button" trigger={<span class="mark">{initials}</span>}>
        <p><strong>{adminName}</strong><span>{email}</span></p>
        <a href="#/profile"><Icon name="profile" />Edit profile</a>
        <a href={siteUrl} target="_blank" rel="noopener"><Icon name="external" />View website</a>
        <button type="button" onClick={onLogout}><Icon name="logout" />Log out</button>
      </More>
    </header>
  );
}
