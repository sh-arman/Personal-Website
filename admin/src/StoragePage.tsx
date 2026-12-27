import { useState } from 'preact/hooks';
import { api, formatSize } from './api.ts';
import { countFiles, FileTable, isUnused, loadFiles, reportDeleted, sizeOf, useCleanup, type StoredFile } from './files.tsx';
import { Icon } from './icons.tsx';
import { confirmAction, Empty, Loading, notify, Page, SearchBox, Tabs, useLoad } from './ui.tsx';

const filters: [string, (file: StoredFile) => boolean][] = [
  ['All', () => true],
  ['Images and videos', ({ type }) => type !== 'PDF' && type !== 'Resume'],
  ['PDFs', ({ type }) => type === 'PDF'],
  ['Resumes', ({ type }) => type === 'Resume'],
  ['Project files', ({ uses }) => uses.some(({ collection }) => collection === 'projects')],
  ['Blog files', ({ uses }) => uses.some(({ collection }) => collection === 'posts')],
  ['Unused', isUnused],
];

export function StoragePage() {
  const { data, error, reload } = useLoad(loadFiles, []);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const { chosen, setChosen, busy, run, remove } = useCleanup(reload);
  if (!data) return <Page title="Storage"><Loading error={error} retry={reload} /></Page>;

  const unused = data.files.filter(isUnused);
  const selected = unused.filter(({ id }) => chosen.includes(id));
  const shown = data.files.filter((file) => filters.find(([name]) => name === filter)![1](file) && file.name.toLowerCase().includes(search.toLowerCase()));
  const retry = () => run(async () => {
    const { pending } = await api.retryDeletes();
    notify(pending ? `${countFiles(pending)} still could not be removed. Try again later.` : 'The old files were removed.', pending > 0);
  });
  const leftovers = () => run(async () => {
    const { count, size } = await api.leftovers();
    if (!count) notify('No leftover files. Storage and database match.');
    if (!count || !await confirmAction({ title: `Delete ${count} leftover ${count === 1 ? 'file' : 'files'}?`, text: `${size ? `They take up ${formatSize(size)}. ` : ''}These files are in storage without a record, for example after an interrupted upload, so nothing can use them.`, action: 'Delete', danger: true })) return;
    const { deleted, pending } = await api.deleteLeftovers();
    reportDeleted(deleted, pending);
  });

  return (
    <Page title="Storage" note="Every file you uploaded and where it is used. Files in use cannot be deleted." actions={
      <><button type="button" disabled={busy} onClick={leftovers}>Check for leftover files</button>
        {unused.length > 0 && <button type="button" class="danger" disabled={busy} onClick={() => remove(unused)}><Icon name="trash" />Delete all unused</button>}</>
    }>
      <div class="figures">
        <div class="space"><span>{`Used of ${formatSize(data.limit)}`}</span><strong>{formatSize(data.used)}</strong><progress aria-label="Storage used" value={data.used} max={data.limit} /></div>
        <div><span>Stored files</span><strong>{data.files.length}</strong></div>
        <div><span>Unused files</span><strong>{unused.length}</strong></div>
        <div><span>Space you can free</span><strong>{unused.length ? sizeOf(unused) : '0 KB'}</strong></div>
      </div>
      {data.pending > 0 && <p class="warning" role="alert"><Icon name="alert" /><span>{`${countFiles(data.pending)} you no longer use could not be removed from storage.`}</span><button type="button" disabled={busy} onClick={retry}>Try again</button></p>}
      <div class="toolbar-row">
        <Tabs value={filter} onChange={setFilter} tabs={filters.map(([name, matches]) => [name, name, data.files.filter(matches).length])} />
        <SearchBox placeholder="Search files" value={search} onInput={setSearch} />
      </div>
      {selected.length > 0 && <div class="selection"><span>{`${countFiles(selected.length)} selected, ${sizeOf(selected)}`}</span><button type="button" class="danger" disabled={busy} onClick={() => remove(selected)}>Delete selected</button><button type="button" class="link" onClick={() => setChosen([])}>Clear</button></div>}
      {shown.length ? <FileTable files={shown} reset={filter + search} chosen={chosen} onChoose={setChosen} /> : <Empty icon="storage"><p>{data.files.length ? 'Nothing matches.' : 'No files yet.'}</p></Empty>}
    </Page>
  );
}
