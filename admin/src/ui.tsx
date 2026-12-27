import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { RequestError, type PublishResult, type PublishState, type Status } from './api.ts';
import { Icon, type IconName } from './icons.tsx';

/** The name shown in the panel. It has nothing to do with the Google account that signs in. */
export const adminName = 'Admin Arman';

// Notices
interface Notice { id: number; text: string; bad: boolean }
let nextNotice = 0;
export const notify = (text: string, bad = false) => dispatchEvent(new CustomEvent('notice', { detail: { id: nextNotice++, text, bad } }));
export const notifyError = (error: unknown) => notify(error instanceof Error ? error.message : 'Something went wrong.', true);

export function notifyPublished(result: PublishResult, done: string) {
  if (result.status === 'failed') notify(`Saved here, but the website was not updated. ${result.error ?? ''}`, true);
  else notify(result.status === 'committed' ? `${done} The website updates in about a minute.` : done);
  dispatchEvent(new Event('publish'));
}

export function Notices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  // Shown as a popover and reopened each time, so notices stay above any open dialog.
  useEffect(() => {
    ref.current?.hidePopover();
    if (notices.length) ref.current?.showPopover();
  }, [notices]);
  useEffect(() => {
    const add = (event: Event) => {
      const notice = (event as CustomEvent<Notice>).detail;
      setNotices((all) => [...all.slice(-3), notice]);
      setTimeout(() => setNotices((all) => all.filter(({ id }) => id !== notice.id)), notice.bad ? 9000 : 4500);
    };
    addEventListener('notice', add);
    return () => removeEventListener('notice', add);
  }, []);
  return <div ref={ref} class="notices" popover="manual" role="status">{notices.map((notice) => <p key={notice.id} class={notice.bad ? 'bad' : ''}><Icon name={notice.bad ? 'alert' : 'check'} />{notice.text}</p>)}</div>;
}

// Dialogs
interface DialogProps { title: string; onClose: () => void; wide?: boolean; bare?: boolean; children: ComponentChildren; footer?: ComponentChildren }
export function Dialog({ title, onClose, wide, bare, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} class={wide ? 'wide' : bare ? 'bare' : ''} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      {!bare && <header><h2>{title}</h2><IconButton icon="remove" label="Close" onClick={onClose} /></header>}
      <div class="dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}

interface Question { title: string; text: string; action: string; danger?: boolean }
let ask: ((question: Question) => Promise<boolean>) | undefined;
export const confirmAction = (question: Question) => ask?.(question) ?? Promise.resolve(false);

export function ConfirmHost() {
  const [open, setOpen] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  ask = (question) => new Promise((resolve) => setOpen({ ...question, answer: (yes) => { setOpen(null); resolve(yes); } }));
  return open && (
    <Dialog title={open.title} onClose={() => open.answer(false)} footer={
      <><button type="button" onClick={() => open.answer(false)}>Cancel</button>
        <button type="button" class={open.danger ? 'danger' : 'primary'} onClick={() => open.answer(true)}>{open.action}</button></>
    }><p>{open.text}</p></Dialog>
  );
}

// Loading
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const result = await load();
      if (run === latest.current) { setData(result); setError(''); }
    } catch (failure) {
      if (run === latest.current && !(failure instanceof RequestError && failure.status === 401)) setError((failure as Error).message);
    }
  }, deps);
  // Clears before the next paint, so old rows never sit under new buttons.
  useLayoutEffect(() => { setData(null); void reload(); }, [reload]);
  return { data, error, reload, setData };
}

export const Loading = ({ error, retry }: { error: string; retry: () => void }) =>
  error ? <p class="empty bad">{error} <button type="button" class="link" onClick={retry}>Try again</button></p> : <p class="empty loading">Loading…</p>;

export const stateLabels: Record<PublishState['state'], string> = {
  never: 'Website is not connected yet', live: 'Website is up to date', building: 'Website is updating…', unknown: 'Sent to the website', failed: 'Website was not updated', build_failed: 'The website build failed',
};

export const statusLabels: Record<Status, string> = { draft: 'Draft', published: 'Published', changed: 'Unpublished changes' };
export const StatusLabel = ({ status }: { status: Status }) => <span class={`status ${status}`}>{statusLabels[status]}</span>;

interface PageProps { title: string; note?: ComponentChildren; sticky?: boolean; actions?: ComponentChildren; children: ComponentChildren }
export function Page({ title, note, sticky, actions, children }: PageProps) {
  useEffect(() => { document.title = `${title} — ${adminName}`; }, [title]);
  return (
    <>
      <header class={`page-head ${sticky ? 'sticky' : ''}`}>
        <div class="page-title"><h1 title={sticky ? title : undefined}>{title}</h1>{note && <p class="help">{note}</p>}</div>
        {actions && <div class="actions">{actions}</div>}
      </header>
      {children}
    </>
  );
}

/** A white area with an optional heading. */
export const Panel = ({ title, link, class: className = '', children }: { title?: string; link?: [string, string]; class?: string; children: ComponentChildren }) => (
  <section class={`panel ${className}`}>{title && <header><h2>{title}</h2>{link && <a href={link[0]}>{link[1]}</a>}</header>}{children}</section>
);

// Tables
export interface SortBy<Key extends string> { key: Key; down: boolean }
/** A column heading that sorts. The second click turns the order around. */
export function SortHead<Key extends string>({ by, sort, onSort, class: className, children }: { by: Key; sort: SortBy<Key> | null; onSort: (sort: SortBy<Key>) => void; class?: string; children: string }) {
  const active = sort?.key === by;
  return <th class={className} aria-sort={active ? (sort.down ? 'descending' : 'ascending') : undefined}><button type="button" onClick={() => onSort({ key: by, down: active && !sort.down })}>{children}<Icon name={!active ? 'sort' : sort.down ? 'down' : 'up'} /></button></th>;
}
export const compare = (a: string | number, b: string | number) => (typeof a === 'number' ? a - (b as number) : a.localeCompare(String(b), undefined, { numeric: true }));

/** Cuts a list into pages, and goes back to the first page when `reset` changes. */
export function usePages<T>(rows: T[], reset: string, size = 20) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [reset]);
  const last = Math.max(0, Math.ceil(rows.length / size) - 1);
  const at = Math.min(page, last);
  const pager = last > 0 && (
    <nav class="pager" aria-label="Pages">
      <span>{`${at * size + 1} to ${Math.min(rows.length, (at + 1) * size)} of ${rows.length}`}</span>
      <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>
      <button type="button" disabled={at === last} onClick={() => setPage(at + 1)}>Next</button>
    </nav>
  );
  return { shown: rows.slice(at * size, (at + 1) * size), pager };
}

export function SelectAll({ ids, chosen, onChange }: { ids: string[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const count = ids.filter((id) => chosen.includes(id)).length;
  return <input type="checkbox" aria-label="Select all on this page" disabled={!ids.length} checked={count > 0 && count === ids.length} indeterminate={count > 0 && count < ids.length} onChange={(event) => onChange(event.currentTarget.checked ? ids : [])} />;
}
export const toggle = (chosen: string[], id: string) => (chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

export const SearchBox = ({ value, placeholder, onInput }: { value: string; placeholder: string; onInput: (value: string) => void }) =>
  <label class="search"><Icon name="search" /><input type="search" aria-label="Search" placeholder={placeholder} value={value} onInput={(event) => onInput(event.currentTarget.value)} /></label>;

export const Tabs = ({ value, tabs, onChange }: { value: string; tabs: [value: string, label: string, count?: number][]; onChange: (value: string) => void }) => (
  <div class="tabs" role="group" aria-label="Show">{tabs.map(([key, label, count]) =>
    <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{label}{count !== undefined && <span>{count}</span>}</button>)}</div>
);

export const Empty = ({ icon, children }: { icon: IconName; children: ComponentChildren }) => <div class="empty blank"><Icon name={icon} />{children}</div>;

// Buttons
interface IconButtonProps { icon: IconName; label: string; disabled?: boolean; pressed?: boolean; onClick: () => void; onMouseDown?: (event: MouseEvent) => void }
export const IconButton = ({ icon, label, pressed, ...rest }: IconButtonProps) =>
  <button type="button" class="icon-button" aria-label={label} title={label} aria-pressed={pressed} {...rest}><Icon name={icon} /></button>;

/** Links and buttons behind one button. Closes after a choice, a click elsewhere or Escape. */
export function More({ label, class: className = 'icon-button', trigger = <Icon name="more" />, children }: { label: string; class?: string; trigger?: ComponentChildren; children: ComponentChildren }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key !== 'Escape' : ref.current!.querySelector('summary')!.contains(event.target as Node)) return;
      if (event instanceof KeyboardEvent) ref.current!.querySelector('summary')!.focus();
      ref.current!.open = false;
    };
    addEventListener('click', close);
    addEventListener('keydown', close);
    return () => { removeEventListener('click', close); removeEventListener('keydown', close); };
  }, [open]);
  return <details ref={ref} class="more" onToggle={(event) => setOpen(event.currentTarget.open)}><summary class={className} aria-label={label} title={className === 'icon-button' ? label : undefined}>{trigger}</summary><div>{children}</div></details>;
}

/** A file button that also takes dropped files. */
export function Drop({ accept, multiple, busy, onFiles, children }: { accept: string; multiple?: boolean; busy: number | null; onFiles: (files: File[]) => void; children: ComponentChildren }) {
  const [over, setOver] = useState(false);
  return (
    <label class={`drop ${over ? 'over' : ''}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); if (busy === null) onFiles([...(event.dataTransfer?.files ?? [])]); }}>
      <input type="file" accept={accept} multiple={multiple} disabled={busy !== null}
        onChange={(event) => { onFiles([...(event.currentTarget.files ?? [])]); event.currentTarget.value = ''; }} />
      {busy === null ? <><Icon name="upload" />{children}</> : <span>Uploading… <progress value={busy} max={1} /></span>}
    </label>
  );
}
