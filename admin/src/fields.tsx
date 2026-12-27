import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { GroupItem, LinkItem, NoteItem, PersonItem } from '../../shared/content.ts';
import type { RichDoc } from '../../shared/richText.ts';
import type { Field } from '../../shared/schema.ts';
import { api, thumbnail, type ListRow, type Media } from './api.ts';
import { Icon } from './icons.tsx';
import { acceptedTypes, MediaPicker, useUploads } from './MediaPicker.tsx';
import { RichEditor } from './RichEditor.tsx';
import { Drop, IconButton, notifyError, notifyPublished } from './ui.tsx';

export interface FormTools { library: Media[]; reloadLibrary: () => void; papers: ListRow[]; categories: string[]; tags: string[] }
interface FieldProps { field: Field; value: unknown; error?: string; tools: FormTools; onChange: (value: unknown) => void }
interface LayoutProps { half?: boolean; lead?: boolean }

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const placeholders: Record<string, string> = {
  doi: '10.1039/D5MA01427A', venue: 'Journal of Imaging, 12(3)', topic: 'Medical imaging', location: 'Orlando, FL, USA', organization: 'University of Central Florida', dateLabel: 'Fall 2025', issuer: 'University or organization',
  excerpt: 'One or two sentences for the blog list', summary: 'One or two sentences for the project list', bibtex: '@article{key, title = {…}, year = {2026}}', githubUrl: 'https://github.com/…', orcidUrl: 'https://orcid.org/…',
};

/** A year, with an optional month and day, because many academic dates are only a year. */
function DateInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const [year = '', month = '', day = ''] = value.split('-');
  const set = (parts: { year?: string; month?: string; day?: string }) => {
    const next = { year, month, day, ...parts };
    onChange([next.year, next.year && next.month, next.year && next.month && next.day].filter(Boolean).join('-'));
  };
  const today = new Date();
  return (
    <div class="date">
      <input id={id} inputMode="numeric" placeholder="Year" maxLength={4} value={year} onInput={(event) => set({ year: event.currentTarget.value.replace(/\D/g, '') })} />
      <select aria-label="Month" value={month} disabled={!year} onChange={(event) => set({ month: event.currentTarget.value, day: '' })}>
        <option value="">Month</option>{months.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
      </select>
      <select aria-label="Day" value={day} disabled={!month} onChange={(event) => set({ day: event.currentTarget.value })}>
        <option value="">Day</option>{Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((name) => <option key={name} value={name}>{Number(name)}</option>)}
      </select>
      <IconButton icon="today" label="Today" onClick={() => onChange(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`)} />
    </div>
  );
}

interface RowsProps<T> { value: T[]; empty: T; add: string; onChange: (rows: T[]) => void; children: (row: T, set: (row: T) => void, position: number) => ComponentChildren }
function Rows<T>({ value, empty, add, onChange, children }: RowsProps<T>) {
  const move = (from: number, to: number) => {
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  return (
    <div class="rows">
      {value.map((row, i) => (
        <div class="row" key={i}>
          <div class="row-fields">{children(row, (next) => onChange(value.with(i, next)), i + 1)}</div>
          <IconButton icon="up" disabled={i === 0} label={`Move row ${i + 1} up`} onClick={() => move(i, i - 1)} />
          <IconButton icon="down" disabled={i === value.length - 1} label={`Move row ${i + 1} down`} onClick={() => move(i, i + 1)} />
          <IconButton icon="remove" label={`Remove row ${i + 1}`} onClick={() => onChange(value.filter((_, at) => at !== i))} />
        </div>
      ))}
      <button type="button" class="add" onClick={() => onChange([...value, empty])}><Icon name="add" />{add}</button>
    </div>
  );
}

const Input = ({ label, value, onInput }: { label: string; value: string; onInput: (value: string) => void }) =>
  <input aria-label={label} placeholder={label} value={value} onInput={(event) => onInput(event.currentTarget.value)} />;

/** Short entries as chips. Enter or a comma adds one. A click on a chip opens it to edit, move or remove. */
function Chips({ id, value, label, suggestions, onChange }: { id?: string; value: string[]; label: string; suggestions?: string[]; onChange: (value: string[]) => void }) {
  // The entry being typed already counts as the last one, so nothing is lost if the form is saved before Enter.
  const [typed, setTyped] = useState('');
  const [counted, setCounted] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const pending = typed.trim();
  const chips = counted && value.at(-1) === pending ? value.slice(0, -1) : value;
  const unused = suggestions?.filter((word) => !value.includes(word)) ?? [];

  const type = (text: string) => {
    const parts = text.split(',');
    const last = parts.pop()!;
    const next = [...new Set([...chips, ...parts.map((part) => part.trim()).filter(Boolean)])];
    const isNew = Boolean(last.trim()) && !next.includes(last.trim());
    setTyped(last);
    setCounted(isNew);
    onChange(isNew ? [...next, last.trim()] : next);
  };
  const move = (from: number, to: number) => {
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
    setOpen(to);
  };
  const close = () => { setOpen(null); onChange(value.map((chip) => chip.trim()).filter(Boolean)); };
  // Checked a moment later, because moving a chip rebuilds it and focuses it again.
  const leave = () => { if (!box.current?.querySelector('.open')?.contains(document.activeElement)) closeLatest.current(); };
  const closeLatest = useRef(close);
  closeLatest.current = () => { if (open !== null) close(); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') { event.preventDefault(); if (pending) type(`${typed},`); }
    if (event.key === 'Backspace' && !typed && chips.length) { event.preventDefault(); onChange(chips.slice(0, -1)); }
  };
  return (
    <>
      <div ref={box} class="chips" onClick={(event) => { if (event.target === event.currentTarget) input.current!.focus(); }}>
        {chips.map((chip, i) => (open === i ? (
          <span key={i} class="chip open" onFocusOut={() => setTimeout(leave)} onMouseDown={(event) => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); }}>
            <IconButton icon="left" disabled={i === 0} label={`Move ${chip} earlier`} onClick={() => move(i, i - 1)} />
            <input autofocus ref={(element) => { if (element && !element.parentElement!.contains(document.activeElement)) element.focus(); }} aria-label={`Edit ${label} ${i + 1}`} value={chip}
              onInput={(event) => onChange(value.with(i, event.currentTarget.value))}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); close(); input.current!.focus(); } }} />
            <IconButton icon="right" disabled={i === chips.length - 1} label={`Move ${chip} later`} onClick={() => move(i, i + 1)} />
            <IconButton icon="remove" label={`Remove ${chip}`} onClick={() => { setOpen(null); onChange(value.filter((_, at) => at !== i)); input.current!.focus(); }} />
          </span>
        ) : <button key={i} type="button" class="chip" title="Edit, move or remove" onClick={() => setOpen(i)}>{chip}</button>))}
        <input ref={input} id={id} aria-label={id ? undefined : label} placeholder={chips.length ? 'Add another' : 'Type, then press Enter'} value={typed}
          onInput={(event) => type(event.currentTarget.value)} onKeyDown={onKeyDown} onBlur={() => { if (pending) type(`${typed},`); }}
          onPaste={(event) => {
            const text = event.clipboardData?.getData('text') ?? '';
            if (!text.includes('\n')) return;
            event.preventDefault();
            type(`${typed}${text.replace(/\s*\n\s*/g, ',')}`);
          }} />
      </div>
      {unused.length > 0 && <p class="suggestions">{unused.slice(0, 12).map((word) => <button key={word} type="button" class="chip" onClick={() => onChange([...value, word])}><Icon name="add" />{word}</button>)}</p>}
    </>
  );
}

function ImageText({ media, reload }: { media: Media; reload: () => void }) {
  const [alt, setAlt] = useState(media.alt);
  const save = async () => {
    if (alt === media.alt) return;
    try {
      notifyPublished(await api.describeMedia(media.id, alt, media.caption), 'Description saved.');
      reload();
    } catch (error) { notifyError(error); }
  };
  return <input aria-label="Image description" placeholder="Describe the image for people who cannot see it" value={alt} onInput={(event) => setAlt(event.currentTarget.value)} onBlur={save} />;
}

function FileInput({ kind, multiple, value, tools, onChange }: { kind: 'image' | 'pdf'; multiple?: boolean; value: string[]; tools: FormTools; onChange: (ids: string[]) => void }) {
  const [picking, setPicking] = useState(false);
  const [added, setAdded] = useState<Media[]>([]);
  const add = (chosen: Media[]) => onChange(multiple ? [...new Set([...value, ...chosen.map(({ id }) => id)])] : [chosen[0]!.id]);
  const { busy, upload } = useUploads((files) => { setAdded((all) => [...all, ...files]); add(files); tools.reloadLibrary(); });
  const move = (from: number, to: number) => {
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  return (
    <div class="files">
      {value.map((id, i) => {
        const media = [...tools.library, ...added].find((entry) => entry.id === id);
        return (
          <div key={id} class="file">
            {media?.kind === 'image' ? <img src={thumbnail(media)} alt="" /> : <span class="pdf"><Icon name="pdf" /></span>}
            <div>
              <p>{media?.filename ?? 'Loading…'}</p>
              {media?.kind === 'image' && <ImageText key={media.id} media={media} reload={tools.reloadLibrary} />}
              <div class="actions">
                {!multiple && <button type="button" onClick={() => setPicking(true)}>Replace</button>}
                {multiple && value.length > 1 && <><IconButton icon="up" disabled={i === 0} label={`Move image ${i + 1} up`} onClick={() => move(i, i - 1)} /><IconButton icon="down" disabled={i === value.length - 1} label={`Move image ${i + 1} down`} onClick={() => move(i, i + 1)} /></>}
                <button type="button" onClick={() => onChange(value.filter((entry) => entry !== id))}>Remove</button>
              </div>
            </div>
          </div>
        );
      })}
      {(multiple || !value.length) && (
        <div class="empty-file">
          <Drop accept={acceptedTypes[kind]} multiple={multiple} busy={busy} onFiles={(files) => void upload(multiple ? files : files.slice(0, 1))}><span>{kind === 'pdf' ? 'Upload a PDF' : multiple ? 'Upload images' : 'Upload an image'}</span></Drop>
          <button type="button" class="link" onClick={() => setPicking(true)}>Choose from the library</button>
        </div>
      )}
      {picking && <MediaPicker kind={kind} multiple={multiple} library={tools.library} onLibrary={tools.reloadLibrary} onClose={() => setPicking(false)} onPick={(chosen) => { setAdded((all) => [...all, ...chosen]); add(chosen); setPicking(false); }} />}
    </div>
  );
}

function Control({ field, id, value, lead, tools, onChange }: FieldProps & LayoutProps & { id: string }) {
  const text = String(value ?? '');
  const onInput = (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value);
  // Wraps, so a long title is never cut off.
  if (lead) return <textarea id={id} rows={1} maxLength={field.max} value={text} onInput={(event) => onChange(event.currentTarget.value.replace(/\s*\n\s*/g, ' '))} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />;
  switch (field.kind) {
    case 'textarea': return <textarea id={id} rows={field.max && field.max > 1000 ? 7 : 3} placeholder={placeholders[field.name]} value={text} onInput={onInput} />;
    case 'number': return <input id={id} type="number" min={0} max={field.max} value={text} onInput={(event) => onChange(event.currentTarget.valueAsNumber || 0)} />;
    case 'select': return <select id={id} value={text} onChange={onInput}><option value="">Choose…</option>{field.options!.map((option) => <option key={option}>{option}</option>)}</select>;
    case 'date': return <DateInput id={id} value={text} onChange={onChange} />;
    case 'richtext': return <RichEditor label={field.label} labelId={`${id}-label`} value={value as RichDoc | null} article={field.article} library={tools.library} onLibrary={tools.reloadLibrary} onChange={onChange} />;
    case 'image': case 'pdf': return <FileInput kind={field.kind} value={value ? [text] : []} tools={tools} onChange={(ids) => onChange(ids.at(-1) ?? null)} />;
    case 'images': return <FileInput kind="image" multiple value={value as string[]} tools={tools} onChange={onChange} />;
    case 'publication': return (
      <select id={id} value={text} onChange={(event) => onChange(event.currentTarget.value || null)}><option value="">None</option>{tools.papers.map((paper) => <option key={paper.id} value={paper.id}>{paper.title}</option>)}</select>
    );
    case 'category': return <><input id={id} list={`${id}-list`} value={text} onInput={onInput} /><datalist id={`${id}-list`}>{tools.categories.map((name) => <option key={name} value={name} />)}</datalist></>;
    case 'tags': return <Chips id={id} label={field.label} value={value as string[]} suggestions={tools.tags} onChange={onChange} />;
    case 'list': return field.max && field.max > 300 ? (
      <Rows value={value as string[]} empty="" add="Add a line" onChange={onChange}>
        {(row, set, position) => <textarea aria-label={`${field.label} ${position}`} rows={1} value={row} onInput={(event) => set(event.currentTarget.value)} />}
      </Rows>
    ) : <Chips id={id} label={field.label} value={value as string[]} onChange={onChange} />;
    case 'links': return <Rows<LinkItem> value={value as LinkItem[]} empty={{ label: '', url: '' }} add="Add a link" onChange={onChange}>{(row, set) => <><Input label="Label" value={row.label} onInput={(label) => set({ ...row, label })} /><Input label="https://" value={row.url} onInput={(url) => set({ ...row, url })} /></>}</Rows>;
    case 'notes': return <Rows<NoteItem> value={value as NoteItem[]} empty={{ label: '', note: '' }} add="Add an interest" onChange={onChange}>{(row, set) => <><Input label="Interest" value={row.label} onInput={(label) => set({ ...row, label })} /><Input label="Short note (optional)" value={row.note} onInput={(note) => set({ ...row, note })} /></>}</Rows>;
    case 'groups': return <Rows<GroupItem> value={value as GroupItem[]} empty={{ label: '', items: [] }} add="Add a group" onChange={onChange}>{(row, set) => <><Input label="Group" value={row.label} onInput={(label) => set({ ...row, label })} /><Chips label="Items" value={row.items} onChange={(items) => set({ ...row, items })} /></>}</Rows>;
    case 'people': return (
      <Rows<PersonItem> value={value as PersonItem[]} empty={{ name: '', role: '', email: '', url: '' }} add="Add a person" onChange={onChange}>
        {(row, set) => <><Input label="Name" value={row.name} onInput={(name) => set({ ...row, name })} /><Input label="Role" value={row.role} onInput={(role) => set({ ...row, role })} /><Input label="Email" value={row.email} onInput={(email) => set({ ...row, email })} /><Input label="https://" value={row.url} onInput={(url) => set({ ...row, url })} /></>}
      </Rows>
    );
    default: return <input id={id} type="text" inputMode={field.kind === 'url' || field.kind === 'email' ? field.kind : undefined} placeholder={placeholders[field.name] ?? (field.kind === 'url' ? 'https://' : field.kind === 'email' ? 'name@example.com' : undefined)} maxLength={field.max} value={text} onInput={onInput} />;
  }
}

const hasSingleControl = (field: Field) => singleControls.has(field.kind) || (field.kind === 'list' && !(field.max && field.max > 300));
const singleControls = new Set(['text', 'textarea', 'slug', 'url', 'email', 'number', 'select', 'date', 'publication', 'category', 'tags']);

export function FieldInput({ half, lead, ...props }: FieldProps & LayoutProps) {
  const { field, value, error, onChange } = props;
  const single = hasSingleControl(field);
  const id = useId();
  useEffect(() => {
    const control = document.getElementById(id);
    if (error) control?.setAttribute('aria-describedby', `${id}-error`);
    else control?.removeAttribute('aria-describedby');
    control?.toggleAttribute('aria-invalid', Boolean(error));
  }, [error]);
  if (field.kind === 'boolean') {
    return <label class="check" data-field={field.name}><input type="checkbox" role="switch" checked={value === true} onChange={(event) => onChange(event.currentTarget.checked)} />{field.label}</label>;
  }
  const label = <>{field.label}{(field.required || field.requiredToPublish) && <span class="needed">{field.required ? 'required' : 'required to publish'}</span>}</>;
  return (
    <div class={`field ${half ? 'half' : ''} ${lead ? 'lead' : ''} ${error ? 'invalid' : ''}`} role={single ? undefined : 'group'} aria-labelledby={single ? undefined : `${id}-label`} data-field={field.name}>
      {single ? <label id={`${id}-label`} for={id}>{label}</label> : <span class="label" id={`${id}-label`}>{label}</span>}
      <Control {...props} lead={lead} id={id} />
      {field.help && <p class="help">{field.help}</p>}
      {error && <p class="error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
