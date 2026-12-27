import { useEffect, useState } from 'preact/hooks';
import { motion, stills } from '../../shared/content.ts';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, formatSize, formatTime, mediaUrl, timeAgo, type Media, type Status } from './api.ts';
import { Icon } from './icons.tsx';
import { acceptedTypes, MediaTile, useUploads } from './MediaPicker.tsx';
import { go } from './router.ts';
import { confirmAction, Dialog, Drop, Empty, Loading, notify, notifyError, notifyPublished, Page, useLoad } from './ui.tsx';

const historyLabels: Record<string, string> = { committed: 'Sent to the website', unchanged: 'Nothing to change', failed: 'Failed', running: 'Running' };
const itemUrl = (name: CollectionName, id: string) => (collections[name].singleton ? `#/${name}` : `#/${name}/${id}`);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function OverviewPage() {
  const { data, error, reload } = useLoad(api.overview, []);
  if (!data) return <Page title="Overview"><Loading error={error} retry={reload} /></Page>;
  const total = (key: 'drafts' | 'changed') => data.counts.reduce((sum, row) => sum + row[key], 0);
  const changed = total('changed');
  const drafts = total('drafts');
  const count = (name: CollectionName, status: Status, value: number) => <td class="number">{value ? <a href={`#/${name}?status=${status}`}>{value}</a> : <span class="zero">0</span>}</td>;
  return (
    <Page title="Overview" actions={<><a class="button" href="#/resumes"><Icon name="upload" />Upload resume</a><a class="button primary" href="#/posts/new"><Icon name="posts" />Write article</a></>}>
      <p class="summary">
        {changed ? <><strong>{plural(changed, 'published item has', 'published items have')} changes</strong> that visitors cannot see yet. </> : 'The website shows your latest published content. '}
        {drafts > 0 && `${plural(drafts, 'draft is', 'drafts are')} waiting. `}
        <a href="#/messages">{data.unreadMessages ? plural(data.unreadMessages, 'unread message') : 'No unread messages'}</a>
      </p>
      <div class="columns">
        <section>
          <h2>Content</h2>
          <table class="sections">
            <thead><tr><th>Section</th><th class="number">Published</th><th class="number">Changed</th><th class="number">Drafts</th><th><span class="hidden">Add</span></th></tr></thead>
            <tbody>{data.counts.map(({ collection: name, ...row }) => (
              <tr key={name}>
                <td><a href={`#/${name}`}><Icon name={name} />{collections[name].label}</a></td>
                {count(name, 'published', row.published - row.changed)}{count(name, 'changed', row.changed)}{count(name, 'draft', row.drafts)}
                <td class="number"><a class="icon-button" href={`#/${name}/new`} aria-label={`Add ${collections[name].singular}`} title={`Add ${collections[name].singular}`}><Icon name="add" /></a></td>
              </tr>
            ))}</tbody>
          </table>
          <h2>Storage and backup</h2>
          <progress class="storage" aria-label="Storage used" value={data.storage.used} max={data.storage.limit} />
          <p class="help">{`${formatSize(data.storage.used)} of ${formatSize(data.storage.limit)} of free file storage used (${data.storage.name}).`}</p>
          <p><a class="button" href="/api/admin/backup" download><Icon name="download" />Download a backup</a></p>
        </section>
        <section>
          <h2>Recently edited</h2>
          <ul class="plain-list">{data.recent.map((row) => (
            <li key={row.collection + row.id}><Icon name={row.collection} /><div><a href={itemUrl(row.collection, row.id)}>{row.title}</a><span title={formatTime(row.updatedAt)}>{`${collections[row.collection].label} · ${timeAgo(row.updatedAt)}`}</span></div></li>
          ))}</ul>
          <h2>Publishing history</h2>
          <ul class="plain-list">{data.history.map((row) => (
            <li key={row.id}><Icon name={row.status === 'failed' ? 'alert' : 'publish'} /><div>{row.action}<span title={formatTime(row.createdAt)}>{`${historyLabels[row.status]} · ${timeAgo(row.createdAt)}`}</span>{row.error && <span class="bad">{row.error}</span>}</div></li>
          ))}</ul>
          {!data.history.length && <p class="help">Nothing has been published from here yet.</p>}
        </section>
      </div>
    </Page>
  );
}

function MediaDetails({ media, onClose, onChange }: { media: Media; onClose: () => void; onChange: () => void }) {
  const [alt, setAlt] = useState(media.alt);
  const [caption, setCaption] = useState(media.caption);
  const [busy, setBusy] = useState(false);
  const usage = useLoad(() => api.mediaUsage(media.id), [media.id]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); onChange(); onClose(); } catch (error) { notifyError(error); }
    setBusy(false);
  };
  const remove = async () => {
    if (!await confirmAction({ title: 'Delete this file?', text: `"${media.filename}" cannot be brought back after this.`, action: 'Delete', danger: true })) return;
    await run(async () => { await api.deleteMedia(media.id); notify('File deleted.'); });
  };
  const used = usage.data ?? [];
  const largest = stills(media).at(-1);
  const moving = motion(media);
  return (
    <Dialog wide title={media.filename} onClose={onClose} footer={
      <><button type="button" class="danger" disabled={busy || !usage.data || used.length > 0} onClick={remove}>Delete</button>
        {media.kind === 'image' && <button type="button" class="primary" disabled={busy} onClick={() => run(async () => notifyPublished(await api.describeMedia(media.id, alt, caption), 'Saved.'))}>Save</button>}</>
    }>
      {moving?.name.startsWith('video') ? <video class="full" controls muted playsInline poster={mediaUrl(media.id, largest!.name)} src={mediaUrl(media.id, moving.name)} />
        : media.kind === 'image' ? <img class="full" src={mediaUrl(media.id, (moving ?? largest!).name)} alt={media.alt} /> : <iframe title={media.filename} src={mediaUrl(media.id, 'file.pdf')} />}
      {media.kind === 'image' && <>
        <label class="field">Description for people who cannot see it<input value={alt} maxLength={500} onInput={(event) => setAlt(event.currentTarget.value)} /></label>
        <label class="field">Caption<input value={caption} maxLength={500} onInput={(event) => setCaption(event.currentTarget.value)} /></label>
      </>}
      <p class="help">{[formatSize(media.size), media.width && `${media.width} × ${media.height}`, media.isPublic ? 'Public' : 'Private', formatTime(media.createdAt)].filter(Boolean).join(' · ')}</p>
      {usage.data && (used.length
        ? <p class="help">Used in: {used.map((row, i) => <>{i > 0 && ', '}{row.trashed ? `${row.title} (in the trash)` : <a href={itemUrl(row.collection, row.id)}>{row.title}</a>}</>)}. Remove it there before deleting it.</p>
        : <p class="help">Not used anywhere.</p>)}
    </Dialog>
  );
}

export function MediaPage() {
  const { data, error, reload } = useLoad(api.media, []);
  const [open, setOpen] = useState<Media | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const { busy, upload } = useUploads((added) => { notify(added.length === 1 ? 'File uploaded.' : `${added.length} files uploaded.`); void reload(); });
  const files = data?.filter((media) => (!kind || media.kind === kind) && `${media.filename} ${media.alt} ${media.caption}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <Page title="Media library">
      <Drop accept={`${acceptedTypes.image},${acceptedTypes.pdf}`} multiple busy={busy} onFiles={(selected) => void upload(selected)}>
        <span>Drop images, videos or PDFs here, or <u>choose files</u></span>
      </Drop>
      <div class="filters-bar">
        <label class="search"><Icon name="search" /><input type="search" aria-label="Search" placeholder="Search files" value={search} onInput={(event) => setSearch(event.currentTarget.value)} /></label>
        <select aria-label="File type" value={kind} onChange={(event) => setKind(event.currentTarget.value)}><option value="">All files</option><option value="image">Images and videos</option><option value="pdf">PDFs</option></select>
      </div>
      {!files ? <Loading error={error} retry={reload} /> : files.length ? <ul class="tiles">{files.map((media) => <li key={media.id}><button type="button" class="tile" onClick={() => setOpen(media)}><MediaTile media={media} /></button></li>)}</ul> : <Empty icon="media"><p>{data?.length ? 'Nothing matches.' : 'Nothing here yet.'}</p></Empty>}
      {open && <MediaDetails media={open} onClose={() => setOpen(null)} onChange={() => void reload()} />}
    </Page>
  );
}

export function ResumesPage() {
  const { data, error, reload } = useLoad(api.resumes, []);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const upload = async ([file]: File[]) => {
    if (!file) return;
    if (file.type !== 'application/pdf') return notify('A resume must be a PDF file.', true);
    const form = new FormData();
    form.append('file', file);
    setProgress(0);
    try {
      const { id } = await api.uploadResume(form, setProgress);
      notify('Uploaded. Check the preview, then make it active.');
      await reload();
      setPreviewing(id);
    } catch (failure) { notifyError(failure); }
    setProgress(null);
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); await reload(); } catch (failure) { notifyError(failure); }
    setBusy(false);
  };
  const activate = (id: string) => run(async () => { notifyPublished(await api.activateResume(id), 'The CV link now opens this resume.'); setPreviewing(null); });
  const remove = async (id: string, filename: string) => {
    if (!await confirmAction({ title: 'Delete this version?', text: `"${filename}" cannot be brought back after this.`, action: 'Delete', danger: true })) return;
    await run(async () => { await api.deleteResume(id); notify('Version deleted.'); });
  };
  const shown = data?.find((resume) => resume.id === previewing);
  return (
    <Page title="Resume manager">
      <Drop accept="application/pdf" busy={progress} onFiles={(files) => void upload(files)}><span>Drop a PDF here, or <u>choose one</u></span></Drop>
      <p class="help">The public link always opens the active resume: <a href="/resume.pdf" target="_blank">{`${location.origin}/resume.pdf`}</a></p>
      {!data ? <Loading error={error} retry={reload} /> : !data.length ? <Empty icon="resumes"><p>No resume yet. The website uses the external CV link from your profile until you make one active.</p></Empty> : (
        <ul class="items">{data.map((resume) => (
          <li key={resume.id}>
            <Icon name="pdf" />
            <div class="item-main"><span class="item-title">{resume.filename}</span><span class="item-meta">{`${formatSize(resume.size)} · uploaded ${timeAgo(resume.createdAt).toLowerCase()}`}</span></div>
            {resume.isActive && <span class="status published">On the website</span>}
            <div class="actions">
              <button type="button" onClick={() => setPreviewing(resume.id)}>Preview</button>
              {!resume.isActive && <><button type="button" class="primary" disabled={busy} onClick={() => activate(resume.id)}>Make active</button><button type="button" class="danger" disabled={busy} onClick={() => remove(resume.id, resume.filename)}>Delete</button></>}
            </div>
          </li>
        ))}</ul>
      )}
      {shown && (
        <Dialog wide title={shown.filename} onClose={() => setPreviewing(null)} footer={!shown.isActive && <button type="button" class="primary" disabled={busy} onClick={() => activate(shown.id)}>Make active</button>}>
          <iframe title={shown.filename} src={`/api/admin/resumes/${shown.id}/file`} />
        </Dialog>
      )}
    </Page>
  );
}

export function MessagesPage({ id }: { id?: string }) {
  const { data, error, reload, setData } = useLoad(api.messages, []);
  const open = data?.find((message) => message.id === id);
  const mark = async (target: string, isRead: boolean) => {
    try {
      await api.markMessage(target, isRead);
      setData((all) => all && all.map((message) => (message.id === target ? { ...message, isRead } : message)));
      dispatchEvent(new Event('messages'));
    } catch (failure) { notifyError(failure); }
  };
  useEffect(() => { if (open && !open.isRead) void mark(open.id, true); }, [open?.id]);
  const remove = async (target: string) => {
    if (!await confirmAction({ title: 'Delete this message?', text: 'It cannot be brought back after this.', action: 'Delete', danger: true })) return;
    try {
      await api.deleteMessage(target);
      notify('Message deleted.');
      go('#/messages');
      dispatchEvent(new Event('messages'));
      await reload();
    } catch (failure) { notifyError(failure); }
  };
  return (
    <Page title="Contact messages">
      {!data ? <Loading error={error} retry={reload} /> : !data.length ? <Empty icon="messages"><p>No messages yet.</p></Empty> : (
        <div class="inbox" data-open={open ? true : undefined}>
          <ul>{data.map((message) => (
            <li key={message.id}><a href={`#/messages/${message.id}`} class={message.isRead ? '' : 'unread'} aria-current={message.id === id ? 'true' : undefined}>
              <span class="sender">{message.name}{!message.isRead && <span class="hidden"> (unread)</span>}<time title={formatTime(message.createdAt)}>{timeAgo(message.createdAt)}</time></span>
              <strong>{message.subject}</strong><span class="excerpt">{message.message}</span>
            </a></li>
          ))}</ul>
          {open ? (
            <article>
              <a class="back" href="#/messages"><Icon name="left" />All messages</a>
              <h2>{open.subject}</h2>
              <p class="help">{open.name}, <a href={`mailto:${encodeURIComponent(open.email)}`}>{open.email}</a><br />{formatTime(open.createdAt)}</p>
              <p class="message-text">{open.message}</p>
              <div class="actions">
                <a class="button primary" href={`mailto:${encodeURIComponent(open.email)}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`}><Icon name="reply" />Reply by email</a>
                <button type="button" onClick={async () => { await mark(open.id, false); go('#/messages'); }}>Mark as unread</button>
                <button type="button" class="danger" onClick={() => remove(open.id)}><Icon name="trash" />Delete</button>
              </div>
            </article>
          ) : <Empty icon="mail"><p>Choose a message to read it.</p></Empty>}
        </div>
      )}
    </Page>
  );
}
