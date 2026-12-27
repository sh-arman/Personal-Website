import { render } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { collectionNames, collections, isCollectionName } from '../../shared/schema.ts';
import './admin.css';
import { api, type PublishState } from './api.ts';
import { EditPage, ListPage, MediaPage, MessagesPage, OverviewPage, ResumesPage } from './pages.tsx';
import { useRoute } from './router.ts';
import { ConfirmHost, Dialog, notify, notifyError, notifyPublished, Notices } from './ui.tsx';

const menu: [string, string][] = [
  ['', 'Overview'],
  ...collectionNames.filter((name) => name !== 'settings').map((name): [string, string] => [name, collections[name].label]),
  ['media', 'Media library'], ['resumes', 'Resume manager'], ['messages', 'Contact messages'], ['settings', 'Website settings'],
];
const loginNotes: Record<string, string> = {
  refused: 'This Google account is not allowed to open the dashboard.',
  failed: 'The login did not finish. Please try again.',
  setup: 'Google login is not set up yet. Follow the setup guide in the repository.',
};
const driveNotes: Record<string, string> = {
  connected: 'Google Drive is connected. New files go to the folder you chose.',
  temporary: 'Google Drive is connected, but Google will end the access in a few days. Set the app to "In production" (setup guide, step 4), then connect again.',
  folder: 'No usable folder was chosen. Pick a folder in your Drive that you can add files to.',
  shared: 'That folder is open to anyone with the link, so your private files would be too. Set it to "Restricted" in Google Drive, then connect again.',
  failed: 'Google Drive was not connected. Please try again.',
};
const driveResult = new URLSearchParams(location.search).get('drive') ?? '';
const stateLabels: Record<PublishState['state'], string> = {
  never: '', live: 'Website is up to date', building: 'Website is updating…', unknown: 'Sent to the website', failed: 'Website was not updated', build_failed: 'The website build failed',
};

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
  const bad = status.state === 'failed' || status.state === 'build_failed';
  return (
    <div class={`publish-state ${bad ? 'bad' : ''}`} role="status">
      <span>{stateLabels[status.state]}</span>
      {status.error && <span>{status.error}</span>}
      {status.state === 'build_failed' && status.url && <a href={status.url} target="_blank" rel="noopener">See what failed</a>}
      {(status.state === 'failed' || status.state === 'never') && <button type="button" class="link" disabled={busy} onClick={retry}>{status.state === 'never' ? 'Connect the website now' : 'Try again'}</button>}
    </div>
  );
}

function Login() {
  const note = loginNotes[new URLSearchParams(location.search).get('login') ?? ''];
  return <main class="login"><h1>Website admin</h1>{note && <p class="bad" role="alert">{note}</p>}<a class="button primary" href="/auth/login">Sign in with Google</a></main>;
}

function App() {
  const [session, setSession] = useState<{ email: string; siteUrl: string } | null | undefined>();
  const [ended, setEnded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const route = useRoute();
  useEffect(() => {
    api.session().then((found) => { setSession(found); history.replaceState(null, '', location.pathname + location.hash); }, () => setSession(null));
    const end = () => setEnded(true);
    addEventListener('signed-out', end);
    return () => removeEventListener('signed-out', end);
  }, []);
  useEffect(() => { if (session && driveNotes[driveResult]) notify(driveNotes[driveResult], driveResult !== 'connected'); }, [session]);
  useEffect(() => setMenuOpen(false), [route]);
  if (session === undefined) return <p class="empty">Loading…</p>;
  if (session === null) return <Login />;

  const [section = '', id] = route;
  const page = () => {
    if (section === '') return <OverviewPage />;
    if (section === 'media') return <MediaPage />;
    if (section === 'resumes') return <ResumesPage />;
    if (section === 'messages') return <MessagesPage />;
    if (!isCollectionName(section)) return <p class="empty">This page does not exist.</p>;
    if (collections[section].singleton) return <EditPage key={section} name={section} id={section} siteUrl={session.siteUrl} />;
    return id ? <EditPage key={route.join()} name={section} id={id} siteUrl={session.siteUrl} /> : <ListPage name={section} />;
  };
  const logout = async () => { await api.logout(); location.href = '/admin/'; };
  return (
    <div class="shell">
      <aside data-open={menuOpen || undefined}>
        <div class="brand"><a href="#/">Website admin</a><button type="button" class="menu-button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>Menu</button></div>
        <nav aria-label="Dashboard"><ul>{menu.map(([path, label]) => <li key={path}><a href={`#/${path}`} aria-current={section === path ? 'page' : undefined}>{label}</a></li>)}</ul></nav>
        <PublishStatus />
        <div class="account"><a href={session.siteUrl} target="_blank" rel="noopener">View website</a><button type="button" class="link" onClick={logout}>Log out</button><span>{session.email}</span></div>
      </aside>
      <main>{page()}</main>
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
