import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { collections, isCollectionName, type CollectionName } from '../../shared/schema.ts';
import './admin.css';
import { api } from './api.ts';
import { ListPage } from './ListPage.tsx';
import { MediaPage } from './MediaPage.tsx';
import { OverviewPage } from './OverviewPage.tsx';
import { MessagesPage, ResumesPage } from './pages.tsx';
import { useRoute } from './router.ts';
import { SearchDialog } from './SearchDialog.tsx';
import { Brand, Sidebar, Topbar } from './Shell.tsx';
import { StoragePage } from './StoragePage.tsx';
import { savedTheme, setTheme } from './theme.ts';
import { ConfirmHost, Dialog, Loading, Notices, useLoad } from './ui.tsx';

setTheme(savedTheme());
const loginNotes: Record<string, string> = {
  refused: 'This Google account is not allowed to open the dashboard.',
  failed: 'The login did not finish. Please try again.',
  setup: 'Google login is not set up yet. Add the sign-in values in Cloudflare as described in step 6 of the setup guide.',
};
const loginNote = loginNotes[new URLSearchParams(location.search).get('login') ?? ''];
// Reloading the page should not repeat an old error.
if (loginNote) history.replaceState(null, '', location.pathname + location.hash);

const failedLoad = 'This page could not be loaded. Reload it.';
/** These two hold most of the code, so they load only when opened. */
function EditPage(props: { name: CollectionName; id: string; siteUrl: string }) {
  const { data, error, reload } = useLoad(() => import('./EditPage.tsx'), []);
  return data ? <data.EditPage {...props} /> : <Loading error={error && failedLoad} retry={reload} />;
}
function SeoPage(props: { siteUrl: string }) {
  const { data, error, reload } = useLoad(() => import('./SeoPage.tsx'), []);
  return data ? <data.SeoPage {...props} /> : <Loading error={error && failedLoad} retry={reload} />;
}

function Login() {
  return <main class="login"><div><h1><Brand /></h1><p>Edit and publish your website.</p>{loginNote && <p class="bad" role="alert">{loginNote}</p>}<a class="button primary" href="/auth/login">Sign in with Google</a></div></main>;
}

function App() {
  const [session, setSession] = useState<{ email: string; siteUrl: string } | null | undefined>();
  const [ended, setEnded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('menu') === 'collapsed');
  const [searching, setSearching] = useState(false);
  const [unread, setUnread] = useState(0);
  const route = useRoute();
  useEffect(() => {
    api.session().then((found) => { setSession(found); history.replaceState(null, '', location.pathname + location.hash); }, () => setSession(null));
    const end = () => setEnded(true);
    addEventListener('signed-out', end);
    return () => removeEventListener('signed-out', end);
  }, []);
  useEffect(() => setMenuOpen(false), [route]);
  useEffect(() => localStorage.setItem('menu', collapsed ? 'collapsed' : 'open'), [collapsed]);
  useEffect(() => {
    if (!session) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k' && !document.querySelector('dialog[open]')) { event.preventDefault(); setSearching(true); }
      if (event.key === 'Escape') setMenuOpen(false);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [session]);
  // The phone menu covers the page, so the keyboard should start in it.
  useEffect(() => { if (menuOpen) document.querySelector<HTMLElement>('#sidebar nav a')?.focus(); }, [menuOpen]);
  useEffect(() => {
    if (!session) return;
    const count = () => { api.overview().then(({ unreadMessages }) => setUnread(unreadMessages), () => {}); };
    count();
    addEventListener('messages', count);
    return () => removeEventListener('messages', count);
  }, [session]);
  if (session === undefined) return <p class="empty">Loading…</p>;
  if (session === null) return <Login />;

  const [section = '', id] = route;
  const page = () => {
    if (section === '') return <OverviewPage siteUrl={session.siteUrl} />;
    if (section === 'media') return <MediaPage />;
    if (section === 'storage') return <StoragePage />;
    if (section === 'resumes') return <ResumesPage />;
    if (section === 'seo') return <SeoPage siteUrl={session.siteUrl} />;
    if (section === 'messages') return <MessagesPage id={id} />;
    if (!isCollectionName(section)) return <p class="empty">This page does not exist.</p>;
    if (collections[section].singleton) return <EditPage key={section} name={section} id={section} siteUrl={session.siteUrl} />;
    return id ? <EditPage key={route.join()} name={section} id={id} siteUrl={session.siteUrl} /> : <ListPage key={location.hash} name={section} />;
  };
  const logout = async () => { await api.logout(); location.href = '/admin/'; };
  return (
    <div class="shell" data-collapsed={collapsed || undefined} data-open={menuOpen || undefined}>
      <Sidebar section={section} unread={unread} collapsed={collapsed && !menuOpen} email={session.email} onLogout={logout} />
      <div class="backdrop" onClick={() => setMenuOpen(false)} />
      <div class="content" inert={menuOpen}>
        <Topbar route={route} collapsed={collapsed} email={session.email} siteUrl={session.siteUrl} onCollapse={() => setCollapsed(!collapsed)} onMenu={() => setMenuOpen(true)} onSearch={() => setSearching(true)} onLogout={logout} />
        <main>{page()}</main>
      </div>
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
      <Notices />
      <ConfirmHost />
      {ended && (
        <Dialog title="Your session has ended" onClose={() => setEnded(false)} footer={<a class="button primary" href="/auth/login" target="_blank" onClick={() => setEnded(false)}>Sign in again</a>}>
          <p>Sign in again in a new tab, then come back here. What you typed is still on this page.</p>
        </Dialog>
      )}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
