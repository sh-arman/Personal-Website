import { useMemo, useState } from 'preact/hooks';
import { collections, type CollectionName } from '../../shared/schema.ts';
import { api, formatTime, RequestError, timeAgo, type BulkAction, type ListRow, type PublishResult, type Status } from './api.ts';
import { Icon } from './icons.tsx';
import { go, useLeaveGuard } from './router.ts';
import { compare, confirmAction, Empty, IconButton, Loading, More, notify, notifyError, notifyPublished, Page, SearchBox, SelectAll, SortHead, statusLabels, StatusLabel, Tabs, toggle, useLoad, usePages, type SortBy } from './ui.tsx';

type Key = 'title' | 'filter' | 'date' | 'status' | 'updatedAt';
const statuses: Status[] = ['published', 'changed', 'draft'];
const done: Record<BulkAction, string> = { publish: 'Published.', unpublish: 'Unpublished.', remove: 'Moved to the trash.', restore: 'Restored as a draft.', purge: 'Deleted forever.' };

export function ListPage({ name }: { name: CollectionName }) {
  const collection = collections[name];
  const canFeature = collection.fields.some((field) => field.name === 'featured');
  const filterLabel = collection.fields.find((field) => field.name === collection.filterField)?.label ?? 'Category';
  const [view, setView] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('status') ?? '');
  const trash = view === 'trash';
  const { data, error, reload, setData } = useLoad(() => api.list(name, trash), [name, trash]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState<SortBy<Key> | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [ordering, setOrdering] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useLeaveGuard(ordering);

  const rows = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = (data ?? []).filter((row) => words.every((word) => `${row.title} ${row.filter}`.toLowerCase().includes(word))
      && (!view || trash || (view === 'featured' ? row.featured : row.status === view)) && (!filter || row.filter === filter) && (!year || row.date.startsWith(year)));
    return sort ? found.sort((a, b) => compare(a[sort.key], b[sort.key]) * (sort.down ? -1 : 1)) : found;
  }, [data, search, view, filter, year, sort]);
  const { shown, pager } = usePages(rows, [search, view, filter, year].join('|'));
  const selected = shown.filter(({ id }) => chosen.includes(id));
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
      notifyPublished(await api.act(name, row.id, 'publish'), done.publish);
      await reload();
    } catch (failure) {
      if (failure instanceof RequestError && Object.keys(failure.fields).length) go(`#/${name}/${row.id}`);
      throw failure;
    }
  });
  const agree = (action: BulkAction, targets: ListRow[]) => {
    const [one, it] = targets.length === 1 ? [`"${targets[0]!.title}"`, 'it'] : [`${targets.length} entries`, 'them'];
    if (action === 'unpublish') return confirmAction({ title: `Take ${one} off the website?`, text: `You keep ${it} as ${it === 'it' ? 'a draft' : 'drafts'} and can publish ${it} again at any time.`, action: 'Unpublish' });
    if (action === 'remove') return confirmAction({ title: `Delete ${one}?`, text: `This takes ${it} off the website and into the trash. You can restore ${it} from there.`, action: 'Delete', danger: true });
    if (action === 'purge') return confirmAction({ title: `Delete ${one} forever?`, text: 'This cannot be undone.', action: 'Delete forever', danger: true });
    return true;
  };
  const change = async (action: BulkAction, targets: ListRow[]) => {
    if (!await agree(action, targets)) return;
    await run(async () => {
      let result: PublishResult = { status: 'unchanged', commitSha: null, error: null };
      const failed: { id: string; message: string }[] = [];
      for (let i = 0; i < targets.length; i += 10) {
        const { failed: more, ...next } = await api.bulk(name, action, targets.slice(i, i + 10).map(({ id }) => id));
        failed.push(...more);
        if (next.status !== 'unchanged') result = next;
      }
      if (failed.length < targets.length) notifyPublished(result, targets.length === 1 ? done[action] : `${targets.length - failed.length} entries: ${done[action].toLowerCase()}`);
      if (failed.length) notify(`Not changed: ${failed.map(({ id }) => `"${targets.find((row) => row.id === id)!.title}"`).join(', ')}. ${failed[0]!.message}`, true);
      setChosen([]);
      await reload();
    });
  };

  const add = <a class="button primary" href={`#/${name}/new`}><Icon name="add" />{`Add ${collection.singular}`}</a>;
  if (ordering) return (
    <Page title={collection.label} note="Drag the rows, or use the arrows. The website shows them in this order." actions={
      <><button type="button" onClick={() => { setOrdering(false); void reload(); }}>Cancel</button><button type="button" class="primary" disabled={busy} onClick={saveOrder}>Save order</button></>
    }>
      <ol class="ordering">{data?.map((row, i) => (
        <li key={row.id} class={dragged === i ? 'dragged' : ''} draggable onDragStart={() => setDragged(i)} onDragEnd={() => setDragged(null)}
          onDragOver={(event) => { if (dragged === null) return; event.preventDefault(); if (dragged !== i) { move(dragged, i); setDragged(i); } }}>
          <Icon name="grip" /><span class="item-title">{row.title}</span>
          <IconButton icon="up" disabled={i === 0} label={`Move ${row.title} up`} onClick={() => move(i, i - 1)} /><IconButton icon="down" disabled={i === data.length - 1} label={`Move ${row.title} down`} onClick={() => move(i, i + 1)} />
        </li>
      ))}</ol>
    </Page>
  );

  const head = { sort, onSort: setSort };
  const count = (matches: (row: ListRow) => boolean) => (trash ? undefined : data?.filter(matches).length);
  return (
    <Page title={collection.label} actions={
      <>{collection.orderable && !trash && (data?.length ?? 0) > 1 && <button type="button" onClick={() => setOrdering(true)}><Icon name="grip" />Change order</button>}{add}</>
    }>
      <Tabs value={view} onChange={(next) => { setView(next); setChosen([]); }} tabs={[
        ['', 'All', count(() => true)],
        ...statuses.map((status): [string, string, number?] => [status, statusLabels[status], count((row) => row.status === status)]),
        ...(canFeature ? [['featured', 'Featured', count((row) => row.featured)] as [string, string, number?]] : []),
        ['trash', 'Trash'],
      ]} />
      <div class="toolbar-row">
        <SearchBox placeholder={`Search ${collection.label.toLowerCase()}`} value={search} onInput={setSearch} />
        {filters.length > 1 && <select aria-label={filterLabel} value={filter} onChange={(event) => setFilter(event.currentTarget.value)}><option value="">{`${filterLabel}: any`}</option>{filters.map((option) => <option key={option}>{option}</option>)}</select>}
        {years.length > 1 && <select aria-label="Year" value={year} onChange={(event) => setYear(event.currentTarget.value)}><option value="">Year: any</option>{years.map((option) => <option key={option}>{option}</option>)}</select>}
        {sort && <button type="button" class="link" onClick={() => setSort(null)}>{collection.orderable ? 'Back to website order' : 'Back to newest first'}</button>}
      </div>
      {selected.length > 0 && (
        <div class="selection">
          <span>{`${selected.length} selected`}</span>
          {trash ? <><button type="button" disabled={busy} onClick={() => change('restore', selected)}>Restore</button><button type="button" class="danger" disabled={busy} onClick={() => change('purge', selected)}>Delete forever</button></> : (
            <>
              {selected.some((row) => row.status !== 'published') && <button type="button" disabled={busy} onClick={() => change('publish', selected.filter((row) => row.status !== 'published'))}>Publish</button>}
              {selected.some((row) => row.status !== 'draft') && <button type="button" disabled={busy} onClick={() => change('unpublish', selected.filter((row) => row.status !== 'draft'))}>Unpublish</button>}
              <button type="button" class="danger" disabled={busy} onClick={() => change('remove', selected)}>Delete</button>
            </>
          )}
          <button type="button" class="link" onClick={() => setChosen([])}>Clear</button>
        </div>
      )}
      {!data ? <Loading error={error} retry={reload} /> : !rows.length ? (
        trash ? <Empty icon="trash"><p>The trash is empty.</p></Empty>
          : data.length ? <Empty icon="search"><p>Nothing matches.</p></Empty>
            : <Empty icon={name}><p>Nothing here yet.</p>{add}</Empty>
      ) : (
        <div class="table">
          <table>
            <thead><tr>
              <th class="pick"><SelectAll ids={shown.map(({ id }) => id)} chosen={chosen} onChange={setChosen} /></th>
              <SortHead by="title" {...head}>Title</SortHead>
              {collection.filterField && <SortHead by="filter" class="wide-only" {...head}>{filterLabel}</SortHead>}
              {collection.dateField && <SortHead by="date" class="wide-only" {...head}>Date</SortHead>}
              {!trash && <SortHead by="status" class="wide-only" {...head}>Status</SortHead>}
              <SortHead by="updatedAt" class="wide-only" {...head}>Updated</SortHead>
              <th><span class="hidden">Actions</span></th>
            </tr></thead>
            <tbody>{shown.map((row) => (
              <tr key={row.id} data-chosen={chosen.includes(row.id) || undefined}>
                <td class="pick"><input type="checkbox" aria-label={`Select ${row.title}`} checked={chosen.includes(row.id)} onChange={() => setChosen(toggle(chosen, row.id))} /></td>
                <td class="main">
                  {trash ? <span class="item-title">{row.title}</span> : <a class="item-title" href={`#/${name}/${row.id}`}>{row.title}</a>}
                  {row.featured && <span class="featured" title="Featured"><Icon name="star" /><span class="hidden">Featured</span></span>}
                  <span class="phone-only">{!trash && <StatusLabel status={row.status} />}{[row.filter, row.date].filter(Boolean).join(' · ')}</span>
                </td>
                {collection.filterField && <td class="wide-only">{row.filter}</td>}
                {collection.dateField && <td class="wide-only number">{row.date}</td>}
                {!trash && <td class="wide-only"><StatusLabel status={row.status} /></td>}
                <td class="wide-only" title={formatTime(row.updatedAt)}>{timeAgo(row.updatedAt)}</td>
                <td class="row-actions">{trash
                  ? <More label={`More for ${row.title}`}><button type="button" disabled={busy} onClick={() => change('restore', [row])}><Icon name="restore" />Restore</button><button type="button" class="danger" disabled={busy} onClick={() => change('purge', [row])}><Icon name="trash" />Delete forever</button></More>
                  : (
                    <More label={`More for ${row.title}`}>
                      <a href={`#/${name}/${row.id}`}><Icon name="posts" />Edit</a>
                      <a href={`#/${name}/${row.id}?preview=1`}><Icon name="eye" />Preview</a>
                      {row.status !== 'published' && <button type="button" disabled={busy} onClick={() => publish(row)}><Icon name="publish" />{row.status === 'changed' ? 'Publish changes' : 'Publish'}</button>}
                      {row.status !== 'draft' && <button type="button" disabled={busy} onClick={() => change('unpublish', [row])}><Icon name="undo" />Unpublish</button>}
                      <button type="button" class="danger" disabled={busy} onClick={() => change('remove', [row])}><Icon name="trash" />Delete</button>
                    </More>
                  )}</td>
              </tr>
            ))}</tbody>
          </table>
          {pager}
        </div>
      )}
    </Page>
  );
}
