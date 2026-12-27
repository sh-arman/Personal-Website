import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import type { GroupItem, LinkItem, NoteItem, PersonItem } from '../../shared/content.ts';
import type { RichDoc } from '../../shared/richText.ts';
import type { Field } from '../../shared/schema.ts';
import { api, thumbnail, type ListRow, type Media } from './api.ts';
import { MediaPicker } from './MediaPicker.tsx';
import { RichEditor } from './RichEditor.tsx';
import { notifyError, notifyPublished } from './ui.tsx';

export interface FormTools { library: Media[]; reloadLibrary: () => void; papers: ListRow[]; categories: string[]; tags: string[] }
interface FieldProps { field: Field; value: unknown; error?: string; tools: FormTools; onChange: (value: unknown) => void }

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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
        <option value="">Month (optional)</option>{months.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
      </select>
      <select aria-label="Day" value={day} disabled={!month} onChange={(event) => set({ day: event.currentTarget.value })}>
        <option value="">Day (optional)</option>{Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((name) => <option key={name} value={name}>{Number(name)}</option>)}
      </select>
      <button type="button" class="link" onClick={() => onChange(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`)}>Today</button>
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
          <button type="button" class="plain" disabled={i === 0} aria-label={`Move row ${i + 1} up`} onClick={() => move(i, i - 1)}>↑</button>
          <button type="button" class="plain" disabled={i === value.length - 1} aria-label={`Move row ${i + 1} down`} onClick={() => move(i, i + 1)}>↓</button>
          <button type="button" class="plain" aria-label={`Remove row ${i + 1}`} onClick={() => onChange(value.filter((_, at) => at !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, empty])}>{add}</button>
    </div>
  );
}

const Input = ({ label, value, onInput }: { label: string; value: string; onInput: (value: string) => void }) =>
  <input aria-label={label} placeholder={label} value={value} onInput={(event) => onInput(event.currentTarget.value)} />;

/** Comma separated words. Text stays exactly as typed until the field is left. */
function Words({ id, value, label, suggestions, onChange }: { id?: string; value: string[]; label?: string; suggestions?: string[]; onChange: (value: string[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  const unused = suggestions?.filter((word) => !value.includes(word)) ?? [];
  const set = (next: string) => { setText(next); onChange(next.split(',').map((word) => word.trim()).filter(Boolean)); };
  return (
    <>
      <input id={id} aria-label={label} placeholder="Separate with commas" value={text} onInput={(event) => set(event.currentTarget.value)} />
      {unused.length > 0 && <p class="suggestions">{unused.slice(0, 12).map((word) => <button key={word} type="button" class="link" onClick={() => set([...value, word].join(', '))}>{word}</button>)}</p>}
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
  return (
    <div class="files">
      {value.map((id) => {
        const media = tools.library.find((entry) => entry.id === id);
        return (
          <div key={id} class="file">
            {media?.kind === 'image' ? <img src={thumbnail(media)} alt="" /> : <span class="pdf">PDF</span>}
            <div>
              <p>{media?.filename ?? 'Loading…'}</p>
              {media?.kind === 'image' && <ImageText key={media.id} media={media} reload={tools.reloadLibrary} />}
              <button type="button" class="link" onClick={() => onChange(value.filter((entry) => entry !== id))}>Remove</button>
            </div>
          </div>
        );
      })}
      {(multiple || !value.length) && <button type="button" onClick={() => setPicking(true)}>{kind === 'pdf' ? 'Choose a PDF' : multiple ? 'Add images' : 'Choose an image'}</button>}
      {picking && <MediaPicker kind={kind} multiple={multiple} library={tools.library} onLibrary={tools.reloadLibrary} onClose={() => setPicking(false)}
        onPick={(chosen) => { onChange([...new Set([...value, ...chosen.map(({ id }) => id)])]); setPicking(false); }} />}
    </div>
  );
}

function Control({ field, id, value, tools, onChange }: FieldProps & { id: string }) {
  const text = String(value ?? '');
  const onInput = (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value);
  switch (field.kind) {
    case 'textarea': return <textarea id={id} rows={field.max && field.max > 1000 ? 7 : 3} value={text} onInput={onInput} />;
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
    case 'tags': return <Words id={id} value={value as string[]} suggestions={tools.tags} onChange={onChange} />;
    case 'list': return (
      <Rows value={value as string[]} empty="" add="Add" onChange={onChange}>
        {(row, set, position) => (field.max && field.max > 300
          ? <textarea aria-label={`${field.label} ${position}`} rows={2} value={row} onInput={(event) => set(event.currentTarget.value)} />
          : <Input label={`${field.label} ${position}`} value={row} onInput={set} />)}
      </Rows>
    );
    case 'links': return <Rows<LinkItem> value={value as LinkItem[]} empty={{ label: '', url: '' }} add="Add a link" onChange={onChange}>{(row, set) => <><Input label="Label" value={row.label} onInput={(label) => set({ ...row, label })} /><Input label="https://" value={row.url} onInput={(url) => set({ ...row, url })} /></>}</Rows>;
    case 'notes': return <Rows<NoteItem> value={value as NoteItem[]} empty={{ label: '', note: '' }} add="Add an interest" onChange={onChange}>{(row, set) => <><Input label="Interest" value={row.label} onInput={(label) => set({ ...row, label })} /><Input label="Short note (optional)" value={row.note} onInput={(note) => set({ ...row, note })} /></>}</Rows>;
    case 'groups': return <Rows<GroupItem> value={value as GroupItem[]} empty={{ label: '', items: [] }} add="Add a group" onChange={onChange}>{(row, set) => <><Input label="Group" value={row.label} onInput={(label) => set({ ...row, label })} /><Words label="Items" value={row.items} onChange={(items) => set({ ...row, items })} /></>}</Rows>;
    case 'people': return (
      <Rows<PersonItem> value={value as PersonItem[]} empty={{ name: '', role: '', email: '', url: '' }} add="Add a person" onChange={onChange}>
        {(row, set) => <><Input label="Name" value={row.name} onInput={(name) => set({ ...row, name })} /><Input label="Role" value={row.role} onInput={(role) => set({ ...row, role })} /><Input label="Email" value={row.email} onInput={(email) => set({ ...row, email })} /><Input label="https://" value={row.url} onInput={(url) => set({ ...row, url })} /></>}
      </Rows>
    );
    default: return <input id={id} type="text" inputMode={field.kind === 'url' || field.kind === 'email' ? field.kind : undefined} placeholder={field.kind === 'url' ? 'https://' : undefined} maxLength={field.max} value={text} onInput={onInput} />;
  }
}

const singleControls = new Set(['text', 'textarea', 'slug', 'url', 'email', 'number', 'select', 'date', 'publication', 'category', 'tags']);

export function FieldInput(props: FieldProps) {
  const { field, value, error, onChange } = props;
  const id = useId();
  useEffect(() => {
    const control = document.getElementById(id);
    if (error) control?.setAttribute('aria-describedby', `${id}-error`);
    else control?.removeAttribute('aria-describedby');
    control?.toggleAttribute('aria-invalid', Boolean(error));
  }, [error]);
  if (field.kind === 'boolean') {
    return <label class="check"><input type="checkbox" checked={value === true} onChange={(event) => onChange(event.currentTarget.checked)} />{field.label}</label>;
  }
  const label = <>{field.label}{(field.required || field.requiredToPublish) && <span class="needed">{field.required ? 'required' : 'required to publish'}</span>}</>;
  return (
    <div class={`field ${error ? 'invalid' : ''}`} role={singleControls.has(field.kind) ? undefined : 'group'} aria-labelledby={singleControls.has(field.kind) ? undefined : `${id}-label`} data-field={field.name}>
      {singleControls.has(field.kind) ? <label id={`${id}-label`} for={id}>{label}</label> : <span class="label" id={`${id}-label`}>{label}</span>}
      <Control {...props} id={id} />
      {field.help && <p class="help">{field.help}</p>}
      {error && <p class="error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
