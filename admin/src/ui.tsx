import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { RequestError, type PublishResult, type Status } from './api.ts';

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
  return <div ref={ref} class="notices" popover="manual" role="status">{notices.map((notice) => <p key={notice.id} class={notice.bad ? 'bad' : ''}>{notice.text}</p>)}</div>;
}

// Dialogs
interface DialogProps { title: string; onClose: () => void; wide?: boolean; children: ComponentChildren; footer?: ComponentChildren }
export function Dialog({ title, onClose, wide, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} class={wide ? 'wide' : ''} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      <header><h2>{title}</h2><button type="button" class="plain" onClick={onClose}>Close</button></header>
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
  error ? <p class="empty bad">{error} <button type="button" class="link" onClick={retry}>Try again</button></p> : <p class="empty">Loading…</p>;

export const statusLabels: Record<Status, string> = { draft: 'Draft', published: 'Published', changed: 'Unpublished changes' };
export const StatusLabel = ({ status }: { status: Status }) => <span class={`status ${status}`}>{statusLabels[status]}</span>;

export function Page({ title, actions, children }: { title: string; actions?: ComponentChildren; children: ComponentChildren }) {
  useEffect(() => { document.title = `${title} — Website admin`; }, [title]);
  return <><header class="page-head"><h1>{title}</h1>{actions && <div class="actions">{actions}</div>}</header>{children}</>;
}

/** A file button that also takes dropped files. */
export function Drop({ accept, multiple, busy, onFiles, children }: { accept: string; multiple?: boolean; busy: number | null; onFiles: (files: File[]) => void; children: ComponentChildren }) {
  const [over, setOver] = useState(false);
  return (
    <label class={`drop ${over ? 'over' : ''}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); if (busy === null) onFiles([...(event.dataTransfer?.files ?? [])]); }}>
      <input type="file" accept={accept} multiple={multiple} disabled={busy !== null}
        onChange={(event) => { onFiles([...(event.currentTarget.files ?? [])]); event.currentTarget.value = ''; }} />
      {busy === null ? children : <span>Uploading… <progress value={busy} max={1} /></span>}
    </label>
  );
}
