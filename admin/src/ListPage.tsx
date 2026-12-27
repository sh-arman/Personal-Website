import { useMemo, useState } from 'preact/hooks';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, RequestError, timeAgo, type ListRow, type Status } from './api.ts';
import { Icon } from './icons.tsx';
import { go, useLeaveGuard } from './router.ts';
import { confirmAction, Empty, IconButton, Loading, More, notify, notifyError, notifyPublished, Page, statusLabels, StatusLabel, useLoad } from './ui.tsx';

type Sort = 'site' | 'title' | 'updated';
const statuses: Status[] = ['published', 'changed', 'draft'];

export function ListPage({ name }: { name: CollectionName }) {
  const collection = collections[name];
  const [view, setView] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('status') ?? '');
  const trash = view === 'trash';
  const { data, error, reload, setData } = useLoad(() => api.list(name, trash), [name, trash]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState<Sort>('site');
  const [ordering, setOrdering] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useLeaveGuard(ordering);

  const rows = useMemo(() => {
    if (!data || ordering) return data ?? [];
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = data.filter((row) => words.every((word) => `${row.title} ${row.filter}`.toLowerCase().includes(word))
      && (!view || trash || row.status === view) && (!filter || row.filter === filter) && (!year || row.date.startsWith(year)));
    if (sort === 'title') found.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'updated') found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return found;
  }, [data, search, view, filter, year, sort, ordering]);
  const options = (pick: (row: ListRow) => string) => [...new Set(data?.map(pick).filter(Boolean))].sort();
  const filters = collection.filterField ? options((row) => row.filter) : [];
  const years = collection.dateField ? options((row) => row.date.slice(0, 4)).reverse() : [];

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
  const publish = (row: ListRow) => run(async () => {
    try {
      notifyPublished(await api.act(name, row.id, 'publish'), 'Published.');
      await reload();
    } catch (failure) {
      if (failure instanceof RequestError && Object.keys(failure.fields).length) go(`#/${name}/${row.id}`);
      throw failure;
    }
  });
  const unpublish = async (row: ListRow) => {
    if (!await confirmAction({ title: 'Take this off the website?', text: `"${row.title}" becomes a draft. You can publish it again at any time.`, action: 'Unpublish' })) return;
    await run(async () => { notifyPublished(await api.act(name, row.id, 'unpublish'), 'Unpublished.'); await reload(); });
  };
  const remove = async (row: ListRow) => {
    if (!await confirmAction({ title: `Delete this ${collection.singular}?`, text: `"${row.title}" moves to the trash and leaves the website. You can restore it from the trash.`, action: 'Delete', danger: true })) return;
    await run(async () => { notifyPublished(await api.remove(name, row.id), 'Moved to the trash.'); await reload(); });
  };
  const restore = (row: ListRow) => run(async () => { await api.act(name, row.id, 'restore'); notify('Restored as a draft.'); await reload(); });
  const purge = async (row: ListRow) => {
    if (!await confirmAction({ title: 'Delete forever?', text: `"${row.title}" cannot be brought back after this.`, action: 'Delete forever', danger: true })) return;
    await run(async () => { await api.remove(name, row.id, true); notify('Deleted forever.'); await reload(); });
  };

  const tab = (value: string, label: string, count?: number) =>
    <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}{count !== undefined && <span>{count}</span>}</button>;
  const add = <a class="button primary" href={`#/${name}/new`}><Icon name="add" />{`Add ${collection.singular}`}</a>;

  return (
    <Page title={collection.label} actions={ordering
      ? <><button type="button" onClick={() => { setOrdering(false); void reload(); }}>Cancel</button><button type="button" class="primary" disabled={busy} onClick={saveOrder}>Save order</button></>
      : <>{collection.orderable && !trash && (data?.length ?? 0) > 1 && <button type="button" onClick={() => setOrdering(true)}><Icon name="grip" />Change order</button>}{add}</>}>
      {ordering ? <p class="help">Drag the rows, or use the arrows. The website shows them in this order.</p> : (
        <>
          <div class="tabs" role="group" aria-label="Show">
            {tab('', 'All', trash ? undefined : data?.length)}
            {statuses.map((status) => tab(status, statusLabels[status], trash ? undefined : data?.filter((row) => row.status === status).length))}
            {tab('trash', 'Trash')}
          </div>
          <div class="filters-bar">
            <label class="search"><Icon name="search" /><input type="search" aria-label="Search" placeholder={`Search ${collection.label.toLowerCase()}`} value={search} onInput={(event) => setSearch(event.currentTarget.value)} /></label>
            {filters.length > 1 && <select aria-label="Category" value={filter} onChange={(event) => setFilter(event.currentTarget.value)}><option value="">Any category</option>{filters.map((option) => <option key={option}>{option}</option>)}</select>}
            {years.length > 1 && <select aria-label="Year" value={year} onChange={(event) => setYear(event.currentTarget.value)}><option value="">Any year</option>{years.map((option) => <option key={option}>{option}</option>)}</select>}
            <select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.currentTarget.value as Sort)}><option value="site">{collection.orderable ? 'Website order' : 'Newest first'}</option><option value="title">Title</option><option value="updated">Last edited</option></select>
          </div>
        </>
      )}
      {!data ? <Loading error={error} retry={reload} /> : !rows.length ? (
        trash ? <Empty icon="trash"><p>The trash is empty.</p></Empty>
          : data.length ? <Empty icon="search"><p>Nothing matches.</p></Empty>
            : <Empty icon={name}><p>Nothing here yet.</p>{add}</Empty>
      ) : (
        <ul class={`items ${ordering ? 'ordering' : ''}`}>
          {rows.map((row, i) => (
            <li key={row.id} class={dragged === i ? 'dragged' : ''} draggable={ordering} onDragStart={() => setDragged(i)} onDragEnd={() => setDragged(null)}
              onDragOver={(event) => { if (dragged === null) return; event.preventDefault(); if (dragged !== i) { move(dragged, i); setDragged(i); } }}>
              {ordering && <Icon name="grip" />}
              <div class="item-main">
                {trash || ordering ? <span class="item-title">{row.title}</span> : <a class="item-title" href={`#/${name}/${row.id}`}>{row.title}</a>}
                <span class="item-meta">{[row.filter, row.date, row.featured && 'Featured'].filter(Boolean).join(' · ')}</span>
              </div>
              {ordering ? <div class="actions"><IconButton icon="up" disabled={i === 0} label={`Move ${row.title} up`} onClick={() => move(i, i - 1)} /><IconButton icon="down" disabled={i === rows.length - 1} label={`Move ${row.title} down`} onClick={() => move(i, i + 1)} /></div>
                : trash ? <div class="actions"><button type="button" disabled={busy} onClick={() => restore(row)}><Icon name="restore" />Restore</button><button type="button" class="danger" disabled={busy} onClick={() => purge(row)}>Delete forever</button></div>
                  : (
                    <>
                      <span class="item-time">{timeAgo(row.updatedAt)}</span>
                      <StatusLabel status={row.status} />
                      <More label={`More for ${row.title}`}>
                        <a href={`#/${name}/${row.id}`}>Edit</a>
                        {row.status !== 'published' && <button type="button" disabled={busy} onClick={() => publish(row)}>{row.status === 'changed' ? 'Publish changes' : 'Publish'}</button>}
                        {row.status !== 'draft' && <button type="button" disabled={busy} onClick={() => unpublish(row)}>Unpublish</button>}
                        <button type="button" class="danger" disabled={busy} onClick={() => remove(row)}>Delete</button>
                      </More>
                    </>
                  )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
