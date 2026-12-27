import { useEffect, useMemo, useState } from 'preact/hooks';
import { collections, emptyItem, parseItem, type CollectionName, type FieldErrors } from '../../shared/schema.ts';
import { api, formatSize, formatTime, mediaUrl, RequestError, type Item, type ListRow, type Media, type Values } from './api.ts';
import { FieldInput } from './fields.tsx';
import { acceptedTypes, MediaTile, useUploads } from './MediaPicker.tsx';
import { Preview } from './Preview.tsx';
import { go, useLeaveGuard } from './router.ts';
import { confirmAction, Dialog, Drop, Loading, notify, notifyError, notifyPublished, Page, StatusLabel, useLoad } from './ui.tsx';

const quickActions: [string, string][] = [
  ['#/news/new', 'Add news'], ['#/publications/new', 'Add publication'], ['#/projects/new', 'Add project'], ['#/posts/new', 'Write article'],
  ['#/achievements/new', 'Add achievement'], ['#/resumes', 'Upload resume'], ['#/media', 'Upload image'],
];
const historyLabels: Record<string, string> = { committed: 'Sent to the website', unchanged: 'Nothing to change', failed: 'Failed', running: 'Running' };

/** Shows only problems, except on the overview. */
function DriveStatus({ full }: { full?: boolean }) {
  const { data } = useLoad(api.storage, []);
  if (!data) return null;
  if (data.state === 'connected') {
    return full ? <p class="help">{`Your files (${formatSize(data.used)}) are in `}<a href={data.folderUrl!} target="_blank" rel="noopener">your Google Drive folder</a>. <a href="/auth/drive">Use another folder</a></p> : null;
  }
  return (
    <div class="alert" role="alert">
      <p>{data.state === 'none' ? 'Images and PDFs are kept in a folder in your Google Drive. Connect it before your first upload.' : 'Google Drive no longer gives access, so uploads are paused. Files that visitors already use keep working for now. Connect again and choose the same folder.'}</p>
      <a class="button primary" href="/auth/drive">Connect Google Drive</a>
    </div>
  );
}

export function OverviewPage() {
  const { data, error, reload } = useLoad(api.overview, []);
  if (!data) return <Page title="Overview"><Loading error={error} retry={reload} /></Page>;
  return (
    <Page title="Overview">
      <DriveStatus full />
      <p class="quick">{quickActions.map(([href, label]) => <a key={href} class="button" href={href}>{label}</a>)}</p>
      <div class="columns">
        <section>
          <h2>Content</h2>
          <table>
            <thead><tr><th>Section</th><th class="number">Published</th><th class="number">Drafts</th><th class="number">Unpublished changes</th></tr></thead>
            <tbody>{data.counts.map((row) => <tr key={row.collection}><td><a href={`#/${row.collection}`}>{collections[row.collection].label}</a></td><td class="number">{row.published}</td><td class="number">{row.drafts}</td><td class="number">{row.changed}</td></tr>)}</tbody>
          </table>
          <p><a href="#/messages">{data.unreadMessages ? `${data.unreadMessages} unread message${data.unreadMessages === 1 ? '' : 's'}` : 'No unread messages'}</a></p>
          <p><a href="/api/admin/backup" download>Download a backup</a></p>
        </section>
        <section>
          <h2>Recently edited</h2>
          <ul class="plain-list">{data.recent.map((row) => (
            <li key={row.collection + row.id}><a href={collections[row.collection].singleton ? `#/${row.collection}` : `#/${row.collection}/${row.id}`}>{row.title}</a><span>{`${collections[row.collection].label}, ${formatTime(row.updatedAt)}`}</span></li>
          ))}</ul>
          <h2>Publishing history</h2>
          <ul class="plain-list">{data.history.map((row) => <li key={row.id}>{row.action}<span>{`${historyLabels[row.status]}, ${formatTime(row.createdAt)}`}</span>{row.error && <span class="bad">{row.error}</span>}</li>)}</ul>
          {!data.history.length && <p class="empty">Nothing has been published from here yet.</p>}
        </section>
      </div>
    </Page>
  );
}

type Sort = 'site' | 'title' | 'updated';
export function ListPage({ name }: { name: CollectionName }) {
  const collection = collections[name];
  const [trash, setTrash] = useState(false);
  const { data, error, reload, setData } = useLoad(() => api.list(name, trash), [name, trash]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState<Sort>('site');
  const [ordering, setOrdering] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSearch(''); setStatus(''); setFilter(''); setYear(''); setSort('site'); setOrdering(false); setTrash(false); }, [name]);
  useLeaveGuard(ordering);

  const rows = useMemo(() => {
    if (!data || ordering) return data ?? [];
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = data.filter((row) => words.every((word) => `${row.title} ${row.filter}`.toLowerCase().includes(word))
      && (!status || row.status === status) && (!filter || row.filter === filter) && (!year || row.date.startsWith(year)));
    if (sort === 'title') found.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'updated') found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return found;
  }, [data, search, status, filter, year, sort, ordering]);
  const options = (pick: (row: ListRow) => string) => [...new Set(data?.map(pick).filter(Boolean))].sort();

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (failure) { notifyError(failure); }
    setBusy(false);
  };
  const move = (from: number, to: number) => {
    const next = [...data!];
    next.splice(to, 0, ...next.splice(from, 1));
    setData(next);
  };
  const saveOrder = () => run(async () => {
    notifyPublished(await api.reorder(name, data!.map(({ id }) => id)), 'Order saved.');
    setOrdering(false);
  });
  const restore = (row: ListRow) => run(async () => { await api.act(name, row.id, 'restore'); notify('Restored as a draft.'); await reload(); });
  const purge = async (row: ListRow) => {
    if (!await confirmAction({ title: 'Delete forever?', text: `"${row.title}" cannot be brought back after this.`, action: 'Delete forever', danger: true })) return;
    await run(async () => { await api.remove(name, row.id, true); notify('Deleted forever.'); await reload(); });
  };

  return (
    <Page title={trash ? `${collection.label}: trash` : collection.label} actions={ordering
      ? <><button type="button" onClick={() => { setOrdering(false); void reload(); }}>Cancel</button><button type="button" class="primary" disabled={busy} onClick={saveOrder}>Save order</button></>
      : <>{collection.orderable && !trash && (data?.length ?? 0) > 1 && <button type="button" onClick={() => setOrdering(true)}>Change order</button>}
        <button type="button" onClick={() => setTrash(!trash)}>{trash ? 'Back to list' : 'Trash'}</button>
        <a class="button primary" href={`#/${name}/new`}>{`Add ${collection.singular}`}</a></>}>
      {!ordering && (
        <div class="filters-bar">
          <input type="search" aria-label="Search" placeholder="Search" value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
          <select aria-label="Status" value={status} onChange={(event) => setStatus(event.currentTarget.value)}><option value="">Any status</option><option value="published">Published</option><option value="changed">Unpublished changes</option><option value="draft">Draft</option></select>
          {collection.filterField && <select aria-label="Category" value={filter} onChange={(event) => setFilter(event.currentTarget.value)}><option value="">Any category</option>{options((row) => row.filter).map((option) => <option key={option}>{option}</option>)}</select>}
          {collection.dateField && <select aria-label="Year" value={year} onChange={(event) => setYear(event.currentTarget.value)}><option value="">Any year</option>{options((row) => row.date.slice(0, 4)).reverse().map((option) => <option key={option}>{option}</option>)}</select>}
          <select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.currentTarget.value as Sort)}><option value="site">{collection.orderable ? 'Website order' : 'Newest first'}</option><option value="title">Title</option><option value="updated">Last edited</option></select>
        </div>
      )}
      {!data ? <Loading error={error} retry={reload} /> : !rows.length ? <p class="empty">{trash ? 'The trash is empty.' : data.length ? 'Nothing matches.' : 'Nothing here yet.'}</p> : (
        <ul class="items">
          {rows.map((row, i) => (
            <li key={row.id}>
              <div class="item-main">
                {trash || ordering ? <span class="item-title">{row.title}</span> : <a class="item-title" href={`#/${name}/${row.id}`}>{row.title}</a>}
                <span class="item-meta">{[row.date, row.filter, row.featured && 'Featured'].filter(Boolean).join(' · ')}</span>
              </div>
              {ordering ? <div class="actions"><button type="button" disabled={i === 0} aria-label={`Move ${row.title} up`} onClick={() => move(i, i - 1)}>↑</button><button type="button" disabled={i === rows.length - 1} aria-label={`Move ${row.title} down`} onClick={() => move(i, i + 1)}>↓</button></div>
                : trash ? <div class="actions"><button type="button" disabled={busy} onClick={() => restore(row)}>Restore</button><button type="button" class="danger" disabled={busy} onClick={() => purge(row)}>Delete forever</button></div>
                  : <StatusLabel status={row.status} />}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

export function EditPage({ name, id, siteUrl }: { name: CollectionName; id: string; siteUrl: string }) {
  const collection = collections[name];
  const isNew = id === 'new';
  const [itemId] = useState(() => (isNew ? crypto.randomUUID() : id));
  const { data: loaded, error, reload } = useLoad(async (): Promise<Item | null> => (isNew ? null : api.get(name, id)), [name, id]);
  const media = useLoad(api.media, []);
  const labels = useLoad(api.labels, []);
  const papers = useLoad(() => (name === 'projects' ? api.list('publications') : Promise.resolve([])), [name]);
  const [item, setItem] = useState<Item | null>(null);
  const [values, setValues] = useState<Values>(() => emptyItem(collection));
  const [saved, setSaved] = useState(() => JSON.stringify(emptyItem(collection)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const dirty = JSON.stringify(values) !== saved;
  useLeaveGuard(dirty);

  const accept = (next: Item) => {
    const full = { ...emptyItem(collection), ...next.values, ...('slug' in next.values ? { slug: next.slug } : {}) };
    setItem(next); setValues(full); setSaved(JSON.stringify(full));
  };
  useEffect(() => { if (loaded) accept(loaded); }, [loaded]);

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = collection.fields.find((field) => found[field.name]);
    if (first) requestAnimationFrame(() => document.querySelector(`[data-field="${first.name}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (failure) {
      if (failure instanceof RequestError && Object.keys(failure.fields).length) showErrors(failure.fields);
      notifyError(failure);
    }
    setBusy(false);
  };
  const save = async () => {
    const next = await api.save(name, itemId, item?.version ?? 0, values);
    accept(next);
    if (isNew) { history.replaceState(null, '', `#/${name}/${itemId}`); }
    return next;
  };
  const check = (forPublish: boolean) => {
    const result = parseItem(collection, values, forPublish);
    showErrors(result.errors);
    if (!result.valid) notify(forPublish ? 'Fill in the marked fields to publish.' : 'Check the marked fields.', true);
    return result.valid;
  };
  const saveDraft = () => { if (check(false)) void run(async () => { await save(); notify('Saved. Only you can see this until you publish.'); }); };
  const publish = () => {
    if (!check(true)) return;
    void run(async () => {
      if (dirty || !item) await save();
      const result = await api.act(name, itemId, 'publish');
      accept(await api.get(name, itemId));
      notifyPublished(result, 'Published.');
    });
  };
  const unpublish = async () => {
    if (!await confirmAction({ title: 'Take this off the website?', text: 'It becomes a draft. You can publish it again at any time.', action: 'Unpublish' })) return;
    await run(async () => {
      const result = await api.act(name, itemId, 'unpublish');
      const next = await api.get(name, itemId);
      setItem(next);
      notifyPublished(result, 'Unpublished.');
    });
  };
  const remove = async () => {
    if (!await confirmAction({ title: `Delete this ${collection.singular}?`, text: 'It moves to the trash and leaves the website. You can restore it from the trash.', action: 'Delete', danger: true })) return;
    await run(async () => { notifyPublished(await api.remove(name, itemId), 'Moved to the trash.'); go(`#/${name}`); });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 's') { event.preventDefault(); if (!busy && dirty) saveDraft(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const title = collection.singleton ? collection.label : isNew && !item ? `New ${collection.singular}` : `Edit ${collection.singular}`;
  if (!isNew && !item) return <Page title={title}><Loading error={error} retry={reload} /></Page>;
  const tools = { library: media.data ?? [], reloadLibrary: () => void media.reload(), papers: papers.data ?? [], categories: labels.data?.categories ?? [], tags: labels.data?.tags ?? [] };
  return (
    <Page title={title} actions={
      <>
        {item && <StatusLabel status={item.status} />}
        <button type="button" onClick={() => setPreviewing(true)}>Preview</button>
        <button type="button" disabled={busy || !dirty} onClick={saveDraft}>{dirty ? 'Save draft' : 'Saved'}</button>
        <button type="button" class="primary" disabled={busy || (!dirty && item?.status === 'published')} onClick={publish}>Publish</button>
      </>
    }>
      <form class="editor" onSubmit={(event) => event.preventDefault()}>
        {collection.fields.map((field) => (
          <>
            {field.group && <h2 key={`${field.name}-group`}>{field.group}</h2>}
            <FieldInput key={field.name} field={field} value={values[field.name]} error={errors[field.name]} tools={tools}
              onChange={(value) => { setValues((all) => ({ ...all, [field.name]: value })); setErrors(({ [field.name]: _, ...rest }) => rest); }} />
          </>
        ))}
        {item && !collection.singleton && (
          <div class="danger-zone">
            {item.status !== 'draft' && <button type="button" disabled={busy} onClick={unpublish}>Unpublish</button>}
            <button type="button" class="danger" disabled={busy} onClick={remove}>Delete</button>
          </div>
        )}
      </form>
      {previewing && <Preview name={name} id={itemId} values={values} library={tools.library} siteUrl={siteUrl} onClose={() => setPreviewing(false)} />}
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
  const largest = media.variants.filter(({ name }) => name !== 'share.jpg').at(-1);
  return (
    <Dialog wide title={media.filename} onClose={onClose} footer={
      <><button type="button" class="danger" disabled={busy || !usage.data || used.length > 0} onClick={remove}>Delete</button>
        {media.kind === 'image' && <button type="button" class="primary" disabled={busy} onClick={() => run(async () => notifyPublished(await api.describeMedia(media.id, alt, caption), 'Saved.'))}>Save</button>}</>
    }>
      {media.kind === 'image' ? <img class="full" src={mediaUrl(media.id, largest!.name)} alt={media.alt} /> : <iframe title={media.filename} src={mediaUrl(media.id, 'file.pdf')} />}
      {media.kind === 'image' && <>
        <label class="field">Description for people who cannot see it<input value={alt} maxLength={500} onInput={(event) => setAlt(event.currentTarget.value)} /></label>
        <label class="field">Caption<input value={caption} maxLength={500} onInput={(event) => setCaption(event.currentTarget.value)} /></label>
      </>}
      <p class="help">{[formatSize(media.size), media.width && `${media.width} × ${media.height}`, media.isPublic ? 'Public' : 'Private', formatTime(media.createdAt)].filter(Boolean).join(' · ')}</p>
      {usage.data && (used.length
        ? <p class="help">Used in: {used.map((row, i) => <>{i > 0 && ', '}{row.trashed ? `${row.title} (in the trash)` : <a href={collections[row.collection].singleton ? `#/${row.collection}` : `#/${row.collection}/${row.id}`}>{row.title}</a>}</>)}. Remove it there before deleting it.</p>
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
      <DriveStatus />
      <Drop accept={`${acceptedTypes.image},${acceptedTypes.pdf}`} multiple busy={busy} onFiles={(selected) => void upload(selected)}>
        <span>Drop images or PDFs here, or <u>choose files</u></span>
      </Drop>
      <div class="filters-bar">
        <input type="search" aria-label="Search" placeholder="Search" value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
        <select aria-label="File type" value={kind} onChange={(event) => setKind(event.currentTarget.value)}><option value="">All files</option><option value="image">Images</option><option value="pdf">PDFs</option></select>
      </div>
      {!files ? <Loading error={error} retry={reload} /> : files.length ? <ul class="tiles">{files.map((media) => <li key={media.id}><button type="button" class="tile" onClick={() => setOpen(media)}><MediaTile media={media} /></button></li>)}</ul> : <p class="empty">Nothing here yet.</p>}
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
      <DriveStatus />
      <Drop accept="application/pdf" busy={progress} onFiles={(files) => void upload(files)}><span>Drop a PDF here, or <u>choose one</u></span></Drop>
      <p class="help">The public link always opens the active resume: <a href="/resume.pdf" target="_blank">{`${location.origin}/resume.pdf`}</a></p>
      {!data ? <Loading error={error} retry={reload} /> : !data.length ? <p class="empty">No resume yet. The website uses the external CV link from your profile until you make one active.</p> : (
        <ul class="items">{data.map((resume) => (
          <li key={resume.id}>
            <div class="item-main"><span class="item-title">{resume.filename}</span><span class="item-meta">{`${formatSize(resume.size)} · uploaded ${formatTime(resume.createdAt)}`}</span></div>
            {resume.isActive && <span class="status published">Active</span>}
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

export function MessagesPage() {
  const { data, error, reload, setData } = useLoad(api.messages, []);
  const read = async (id: string) => {
    if (data?.find((message) => message.id === id)?.isRead) return;
    setData(data!.map((message) => (message.id === id ? { ...message, isRead: true } : message)));
    await api.markMessage(id, true).catch(notifyError);
  };
  const remove = async (id: string) => {
    if (!await confirmAction({ title: 'Delete this message?', text: 'It cannot be brought back after this.', action: 'Delete', danger: true })) return;
    try { await api.deleteMessage(id); notify('Message deleted.'); await reload(); } catch (failure) { notifyError(failure); }
  };
  return (
    <Page title="Contact messages">
      {!data ? <Loading error={error} retry={reload} /> : !data.length ? <p class="empty">No messages yet.</p> : data.map((message) => (
        <details key={message.id} class="message" onToggle={(event) => { if (event.currentTarget.open) void read(message.id); }}>
          <summary><strong class={message.isRead ? 'read' : ''}>{message.subject}</strong><span>{`${message.name}, ${formatTime(message.createdAt)}`}{!message.isRead && ' · new'}</span></summary>
          <p class="message-text">{message.message}</p>
          <div class="actions"><a class="button" href={`mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`}>{`Reply to ${message.email}`}</a><button type="button" class="danger" onClick={() => remove(message.id)}>Delete</button></div>
        </details>
      ))}
    </Page>
  );
}
