import { useState } from 'preact/hooks';
import { motion, type MediaItem } from '../../shared/content.ts';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, formatSize, formatTime, thumbnail } from './api.ts';
import { Icon } from './icons.tsx';
import { confirmAction, Empty, Loading, notify, notifyError, Page, useLoad } from './ui.tsx';

interface Use { text: string; href?: string; collection?: CollectionName }
interface Row { id: string; name: string; type: 'Image' | 'GIF' | 'Video' | 'PDF' | 'Resume'; size: number; createdAt: string; uses: Use[]; picture?: MediaItem }
const filters: [string, (row: Row) => boolean][] = [
  ['All', () => true],
  ['Images and videos', ({ type }) => type !== 'PDF' && type !== 'Resume'],
  ['PDFs', ({ type }) => type === 'PDF'],
  ['Resumes', ({ type }) => type === 'Resume'],
  ['Project files', ({ uses }) => uses.some(({ collection }) => collection === 'projects')],
  ['Blog files', ({ uses }) => uses.some(({ collection }) => collection === 'posts')],
  ['Unused', ({ uses }) => !uses.length],
];
const files = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`;
const sizeOf = (rows: Row[]) => formatSize(rows.reduce((sum, { size }) => sum + size, 0));
const typeOf = (media: MediaItem): Row['type'] => {
  const moving = motion(media)?.name;
  return media.kind === 'pdf' ? 'PDF' : !moving ? 'Image' : moving.endsWith('gif') ? 'GIF' : 'Video';
};

async function load() {
  const { media, resumes, ...storage } = await api.storage();
  const rows: Row[] = [
    ...media.map((item): Row => ({
      id: item.id, name: item.filename, type: typeOf(item), size: item.size, createdAt: item.createdAt, picture: item.kind === 'image' ? item : undefined,
      uses: item.usage.map(({ collection, id, title, trashed }) => ({
        collection, text: `${title}${trashed ? ' (in the trash)' : ''}`, href: trashed ? undefined : collections[collection].singleton ? `#/${collection}` : `#/${collection}/${id}`,
      })),
    })),
    ...resumes.map((resume): Row => ({ id: resume.id, name: resume.filename, type: 'Resume', size: resume.size, createdAt: resume.createdAt, uses: resume.isActive ? [{ text: 'the CV link on your website', href: '#/resumes' }] : [] })),
  ];
  return { ...storage, rows: rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
}

export function StoragePage() {
  const { data, error, reload } = useLoad(load, []);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!data) return <Page title="Storage"><Loading error={error} retry={reload} /></Page>;

  const unused = data.rows.filter(({ uses }) => !uses.length);
  const selected = unused.filter(({ id }) => chosen.includes(id));
  const shown = data.rows.filter((row) => filters.find(([name]) => name === filter)![1](row) && row.name.toLowerCase().includes(search.toLowerCase()));
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); await reload(); } catch (failure) { notifyError(failure); }
    setBusy(false);
  };
  const report = (deleted: number, pending: number) => {
    notify(`${files(deleted)} deleted.`);
    if (pending) notify(`${files(pending)} could not be removed from storage yet. Use "Try again" on this page.`, true);
  };
  const remove = async (rows: Row[]) => {
    const text = `${rows.slice(0, 5).map(({ name }) => name).join(', ')}${rows.length > 5 ? ` and ${rows.length - 5} more` : ''}. Nothing on your website or in your drafts uses ${rows.length === 1 ? 'it' : 'them'}. This cannot be undone.`;
    if (!await confirmAction({ title: `Delete ${files(rows.length)} (${sizeOf(rows)})?`, text, action: 'Delete', danger: true })) return;
    await run(async () => {
      let [deleted, pending] = [0, 0];
      for (let i = 0; i < rows.length; i += 100) {
        const result = await api.deleteFiles(rows.slice(i, i + 100).map(({ id }) => id));
        deleted += result.deleted.length;
        pending = result.pending;
      }
      setChosen([]);
      report(deleted, pending);
      if (deleted < rows.length) notify(`${files(rows.length - deleted)} kept, because something started using ${rows.length - deleted === 1 ? 'it' : 'them'}.`);
    });
  };
  const retry = () => run(async () => {
    const { pending } = await api.retryDeletes();
    notify(pending ? `${files(pending)} still could not be removed. Try again later.` : 'The old files were removed.', pending > 0);
  });
  const leftovers = () => run(async () => {
    const { count, size } = await api.leftovers();
    if (!count) notify('No leftover files. Storage and database match.');
    if (!count || !await confirmAction({ title: `Delete ${count} leftover ${count === 1 ? 'file' : 'files'}?`, text: `${size ? `They take up ${formatSize(size)}. ` : ''}These files are in storage without a record, for example after an interrupted upload, so nothing can use them.`, action: 'Delete', danger: true })) return;
    const { deleted, pending } = await api.deleteLeftovers();
    report(deleted, pending);
  });

  return (
    <Page title="Storage" actions={<button type="button" disabled={busy} onClick={leftovers}><Icon name="search" />Check for leftover files</button>}>
      <div class="space">
        <div><strong>{formatSize(data.used)}</strong><span>{`of ${formatSize(data.limit)} used`}</span><progress class="storage" aria-label="Storage used" value={data.used} max={data.limit} /></div>
        <div><strong>{data.rows.length}</strong><span>stored files</span></div>
        <div><strong>{unused.length}</strong><span>{unused.length ? `unused, ${sizeOf(unused)}` : 'unused'}</span>{unused.length > 0 && <button type="button" class="danger" disabled={busy} onClick={() => remove(unused)}><Icon name="trash" />Delete all unused</button>}</div>
      </div>
      {data.pending > 0 && <p class="warning" role="alert"><Icon name="alert" /><span>{`${files(data.pending)} you no longer use could not be removed from storage.`}</span><button type="button" disabled={busy} onClick={retry}>Try again</button></p>}
      <div class="tabs" role="group" aria-label="Show">{filters.map(([name, matches]) =>
        <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}<span>{data.rows.filter(matches).length}</span></button>)}</div>
      <div class="filters-bar">
        <label class="search"><Icon name="search" /><input type="search" aria-label="Search" placeholder="Search files" value={search} onInput={(event) => setSearch(event.currentTarget.value)} /></label>
        {selected.length > 0 && <button type="button" class="danger" disabled={busy} onClick={() => remove(selected)}><Icon name="trash" />{`Delete selected (${selected.length})`}</button>}
      </div>
      {!shown.length ? <Empty icon="storage"><p>{data.rows.length ? 'Nothing matches.' : 'No files yet.'}</p></Empty> : (
        <ul class="items stored">{shown.map(({ id, name, type, size, createdAt, uses, picture }) => (
          <li key={id}>
            <input type="checkbox" aria-label={`Select ${name}`} disabled={uses.length > 0} title={uses.length ? 'In use, so it cannot be deleted' : undefined} checked={chosen.includes(id)}
              onChange={(event) => setChosen(event.currentTarget.checked ? [...chosen, id] : chosen.filter((other) => other !== id))} />
            {picture ? <img src={thumbnail(picture)} alt="" loading="lazy" /> : <span class="paper"><Icon name={type === 'Resume' ? 'resumes' : 'pdf'} /></span>}
            <div class="item-main">
              <span class="item-title">{name}</span>
              <span class="item-meta">{`${type} · ${formatSize(size)} · ${formatTime(createdAt)}`}</span>
              <span class="item-meta">{uses.length ? <>Used in {uses.map((use, i) => <>{i > 0 && ', '}{use.href ? <a href={use.href}>{use.text}</a> : use.text}</>)}</> : 'Not used anywhere'}</span>
            </div>
            <span class={`status ${uses.length ? 'published' : 'draft'}`}>{uses.length ? 'In use' : 'Safe to delete'}</span>
          </li>
        ))}</ul>
      )}
    </Page>
  );
}
