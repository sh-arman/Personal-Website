import { useEffect, useState } from 'preact/hooks';
import { api, formatSize, formatTime, timeAgo, type Resume } from './api.ts';
import { Icon } from './icons.tsx';
import { go } from './router.ts';
import { confirmAction, Dialog, Drop, Empty, Loading, notify, notifyError, notifyPublished, Page, Panel, SearchBox, Tabs, useLoad } from './ui.tsx';

function ReplaceResume({ file, current, onClose, onDone }: { file: File; current?: Resume; onClose: () => void; onDone: () => void }) {
  const [keep, setKeep] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const save = async () => {
    const form = new FormData();
    form.append('file', file);
    if (keep) form.append('keep', '1');
    setProgress(0);
    try {
      const result = await api.uploadResume(form, setProgress);
      notifyPublished(result, 'Your new resume is on the website.');
      if (result.pending) notify('The old file could not be removed yet. Open Storage and choose "Try again".', true);
      onDone();
    } catch (failure) { notifyError(failure); }
    setProgress(null);
  };
  return (
    <Dialog wide title={current ? 'Replace your resume?' : 'Put this resume on the website?'} onClose={() => progress === null && onClose()} footer={progress === null
      ? <><button type="button" onClick={onClose}>Cancel</button><button type="button" class="primary" onClick={save}>{current ? 'Replace resume' : 'Publish resume'}</button></>
      : <span>Uploading… <progress value={progress} max={1} /></span>}>
      <p>{`${file.name}, ${formatSize(file.size)}.`}{current && !keep && ` "${current.filename}" is deleted once the new file is online.`}</p>
      {current && <label class="check"><input type="checkbox" checked={keep} disabled={progress !== null} onChange={(event) => setKeep(event.currentTarget.checked)} />Keep the current resume as an older version</label>}
      {preview && <iframe title={file.name} src={preview} />}
    </Dialog>
  );
}

export function ResumesPage() {
  const { data, error, reload } = useLoad(api.resumes, []);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState<Resume | null>(null);
  const choose = ([file]: File[]) => {
    if (!file) return;
    if (file.type !== 'application/pdf' || !/\.pdf$/i.test(file.name)) return notify('A resume must be a PDF file.', true);
    if (file.size > 9_900_000) return notify('A resume can be up to 10 MB.', true);
    setChosen(file);
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); await reload(); } catch (failure) { notifyError(failure); }
    setBusy(false);
  };
  const activate = (id: string) => run(async () => { notifyPublished(await api.activateResume(id), 'The CV link now opens this resume.'); });
  const remove = async (id: string, filename: string) => {
    if (!await confirmAction({ title: 'Delete this version?', text: `"${filename}" cannot be brought back after this.`, action: 'Delete', danger: true })) return;
    await run(async () => { await api.deleteResume(id); notify('Version deleted.'); });
  };
  const current = data?.find(({ isActive }) => isActive);
  const older = data?.filter(({ isActive }) => !isActive) ?? [];
  const about = (resume: Resume) => `${formatSize(resume.size)} · uploaded ${timeAgo(resume.createdAt).toLowerCase()}`;
  return (
    <Page title="Resume manager" note="The CV link on your website always opens the current resume.">
      {!data ? <Loading error={error} retry={reload} /> : (
        <div class="narrow">
          <Panel title="Current resume">
            {current ? (
              <div class="current-file">
                <span class="paper"><Icon name="pdf" /></span>
                <div><span class="item-title">{current.filename}</span><span class="muted">{about(current)}</span></div>
                <span class="status published">On the website</span>
                <div class="actions"><button type="button" onClick={() => setPreviewing(current)}>Preview</button><a class="button" href="/resume.pdf" target="_blank">Open the CV link<Icon name="external" /></a></div>
              </div>
            ) : <p class="help">No resume yet. The website uses the external CV link from your profile until you upload one.</p>}
            <Drop accept="application/pdf" busy={null} onFiles={choose}><span>{current ? 'Drop a new PDF here to replace your resume' : 'Drop your resume here as a PDF'}, or <u>choose one</u></span></Drop>
          </Panel>
          {older.length > 0 && (
            <Panel title="Older versions">
              <ul class="rows-list versions">{older.map((resume) => (
                <li key={resume.id}>
                  <Icon name="pdf" />
                  <div><span class="item-title">{resume.filename}</span><span class="muted">{about(resume)}</span></div>
                  <div class="actions">
                    <button type="button" onClick={() => setPreviewing(resume)}>Preview</button>
                    <button type="button" disabled={busy} onClick={() => activate(resume.id)}>Use this one</button>
                    <button type="button" class="danger" disabled={busy} onClick={() => remove(resume.id, resume.filename)}>Delete</button>
                  </div>
                </li>
              ))}</ul>
            </Panel>
          )}
        </div>
      )}
      {chosen && <ReplaceResume file={chosen} current={current} onClose={() => setChosen(null)} onDone={() => { setChosen(null); void reload(); }} />}
      {previewing && <Dialog wide title={previewing.filename} onClose={() => setPreviewing(null)}><iframe title={previewing.filename} src={`/api/admin/resumes/${previewing.id}/file`} /></Dialog>}
    </Page>
  );
}

export function MessagesPage({ id }: { id?: string }) {
  const { data, error, reload, setData } = useLoad(api.messages, []);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('');
  const open = data?.find((message) => message.id === id);
  // The open message stays in the list, although opening it marks it as read.
  const shown = data?.filter((message) => (view !== 'unread' || !message.isRead || message.id === id) && `${message.name} ${message.email} ${message.subject} ${message.message}`.toLowerCase().includes(search.toLowerCase())) ?? [];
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
    <Page title="Contact messages" note="Messages sent from the contact form on your website.">
      {!data ? <Loading error={error} retry={reload} /> : !data.length ? <Empty icon="messages"><p>No messages yet.</p></Empty> : (
        <>
        <div class="toolbar-row">
          <Tabs value={view} onChange={setView} tabs={[['', 'All', data.length], ['unread', 'Unread', data.filter(({ isRead }) => !isRead).length]]} />
          <SearchBox placeholder="Search messages" value={search} onInput={setSearch} />
        </div>
        <div class="inbox" data-open={open ? true : undefined}>
          <ul>{!shown.length && <li class="help">Nothing matches.</li>}{shown.map((message) => (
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
        </>
      )}
    </Page>
  );
}
