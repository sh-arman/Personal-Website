import { useMemo, useState } from 'preact/hooks';
import { collectionNames, collections } from '../../shared/schema.ts';
import { api, itemUrl } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { createLinks, menu } from './Shell.tsx';
import { Dialog, statusLabels, useLoad } from './ui.tsx';

interface Result { href: string; text: string; note: string; icon: IconName }
const pages: Result[] = [
  ...menu.flatMap(({ links }) => links.map(([path, text, icon]) => ({ href: `#/${path}`, text, note: 'Page', icon }))),
  ...createLinks.map(([href, text]) => ({ href, text, note: 'Create', icon: 'add' as const })),
];

const loadItems = async (): Promise<Result[]> => (await Promise.all(collectionNames.filter((name) => !collections[name].singleton).map(async (name) =>
  (await api.list(name)).map((row) => ({ href: itemUrl(name, row.id), text: row.title, icon: name as IconName, note: `${collections[name].label}${row.status === 'published' ? '' : ` · ${statusLabels[row.status]}`}` }))))).flat();

/** Finds any page or entry by name. Arrow keys choose, Enter opens. */
export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { data, error } = useLoad(loadItems, []);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return [...pages, ...data ?? []].filter(({ text, note }) => words.every((word) => `${text} ${note}`.toLowerCase().includes(word))).slice(0, 40);
  }, [query, data]);
  const open = (result?: Result) => { if (result) { onClose(); location.hash = result.href; } };
  const move = (to: number) => {
    setAt(to);
    document.getElementById(`result-${to}`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') open(found[at]);
    else if (event.key === 'ArrowDown') move(Math.min(at + 1, found.length - 1));
    else if (event.key === 'ArrowUp') move(Math.max(at - 1, 0));
    else return;
    event.preventDefault();
  };
  return (
    <Dialog bare title="Search everything" onClose={onClose}>
      <label class="search"><Icon name="search" /><input type="text" autofocus role="combobox" aria-label="Search everything" aria-expanded="true" aria-controls="results" aria-activedescendant={found.length ? `result-${at}` : undefined}
        placeholder="Search pages and content" value={query} onInput={(event) => { setQuery(event.currentTarget.value); setAt(0); }} onKeyDown={onKeyDown} /></label>
      <ul id="results" role="listbox" aria-label="Results">{found.map((result, i) => (
        <li key={result.href + result.note} id={`result-${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => open(result)}><Icon name={result.icon} /><span>{result.text}</span><small>{result.note}</small></li>
      ))}</ul>
      {!found.length && <p class="help">{error || (data ? 'Nothing matches.' : 'Loading…')}</p>}
    </Dialog>
  );
}
