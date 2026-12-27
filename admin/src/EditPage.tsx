import { useEffect, useState } from 'preact/hooks';
import type { Project } from '../../shared/content.ts';
import { collections, emptyItem, parseItem, type CollectionName, type Field, type FieldErrors, type FieldKind } from '../../shared/schema.ts';
import { hasProjectPage, publicationPath } from '../../shared/seo.ts';
import { api, RequestError, timeAgo, type Item, type Values } from './api.ts';
import { FieldInput } from './fields.tsx';
import { Icon } from './icons.tsx';
import { Preview } from './Preview.tsx';
import { SearchPreview } from './SeoPage.tsx';
import { go, useLeaveGuard } from './router.ts';
import { confirmAction, Loading, notify, notifyError, notifyPublished, Page, StatusLabel, useLoad } from './ui.tsx';

const sideKinds = new Set<FieldKind>(['select', 'date', 'boolean', 'slug', 'category', 'tags', 'image', 'pdf', 'publication']);
const shortKinds = new Set<FieldKind>(['text', 'url', 'email', 'number', 'select', 'date', 'category']);

/** Short facts go beside the writing. Pages with a single form keep everything in one column, in groups. */
function layOut(fields: Field[], singleton?: boolean) {
  const groups: { title?: string; fields: Field[] }[] = [];
  const side: Field[] = [];
  let title: string | undefined;
  for (const field of fields) {
    title = field.group ?? title;
    if (!singleton && sideKinds.has(field.kind)) side.push(field);
    else if (groups.length && groups.at(-1)!.title === title) groups.at(-1)!.fields.push(field);
    else groups.push({ title, fields: [field] });
  }
  return { groups, side };
}

/** Names of the short fields that have a short neighbour to share a row with. */
function pairs(fields: Field[], titleField: string) {
  const paired = new Set<string>();
  for (let i = 0; i < fields.length - 1; i++) {
    const both = [fields[i]!, fields[i + 1]!];
    if (both.every((field) => shortKinds.has(field.kind) && field.name !== titleField)) {
      both.forEach((field) => paired.add(field.name));
      i++;
    }
  }
  return paired;
}

export function EditPage({ name, id, siteUrl }: { name: CollectionName; id: string; siteUrl: string }) {
  const collection = collections[name];
  const isNew = id === 'new';
  const [itemId] = useState(() => (isNew ? crypto.randomUUID() : id));
  const { data: loaded, error, reload } = useLoad(async (): Promise<Item | null> => (isNew ? null : api.get(name, id)), [name, id]);
  const media = useLoad(api.media, []);
  const labels = useLoad(api.labels, []);
  const papers = useLoad(() => (name === 'projects' ? api.list('publications') : Promise.resolve([])), [name]);
  const [item, setItem] = useState<Item | null>(null);
  const [values, setValues] = useState<Values>(() => emptyItem(collection));
  const [saved, setSaved] = useState(() => JSON.stringify(emptyItem(collection)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(() => location.hash.endsWith('?preview=1'));
  const dirty = JSON.stringify(values) !== saved;
  useLeaveGuard(dirty);

  const accept = (next: Item) => {
    const full = { ...emptyItem(collection), ...next.values, ...('slug' in next.values ? { slug: next.slug } : {}) };
    setItem(next); setValues(full); setSaved(JSON.stringify(full));
  };
  useEffect(() => { if (loaded) accept(loaded); }, [loaded]);

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    if (Object.keys(found).length) requestAnimationFrame(() => document.querySelector('.field.invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (failure) {
      if (failure instanceof RequestError && Object.keys(failure.fields).length) showErrors(failure.fields);
      notifyError(failure);
    }
    setBusy(false);
  };
  const save = async () => {
    const next = await api.save(name, itemId, item?.version ?? 0, values);
    accept(next);
    if (isNew) { history.replaceState(null, '', `#/${name}/${itemId}`); }
    return next;
  };
  const check = (forPublish: boolean) => {
    const result = parseItem(collection, values, forPublish);
    showErrors(result.errors);
    if (!result.valid) notify(forPublish ? 'Fill in the marked fields to publish.' : 'Check the marked fields.', true);
    return result.valid;
  };
  /** Checks a field once it is left, so a mistake shows before saving. */
  const checkField = (event: FocusEvent) => {
    const box = (event.target as Element).closest<HTMLElement>('[data-field]');
    if (!box || box.contains(event.relatedTarget as Node | null)) return;
    const field = box.dataset.field!;
    const message = parseItem(collection, values).errors[field];
    setErrors(({ [field]: _, ...rest }) => (message ? { ...rest, [field]: message } : rest));
  };
  const discard = async () => {
    if (await confirmAction({ title: 'Discard your changes?', text: 'The form goes back to what was saved last.', action: 'Discard', danger: true })) { setValues(JSON.parse(saved)); setErrors({}); }
  };
  const saveDraft = () => { if (check(false)) void run(async () => { await save(); notify('Saved. Only you can see this until you publish.'); }); };
  const publish = () => {
    if (!check(true)) return;
    void run(async () => {
      if (dirty || !item) await save();
      const result = await api.act(name, itemId, 'publish');
      accept(await api.get(name, itemId));
      notifyPublished(result, 'Published.');
    });
  };
  const unpublish = async () => {
    if (!await confirmAction({ title: 'Take this off the website?', text: 'It becomes a draft. You can publish it again at any time.', action: 'Unpublish' })) return;
    await run(async () => {
      const result = await api.act(name, itemId, 'unpublish');
      const next = await api.get(name, itemId);
      setItem(next);
      notifyPublished(result, 'Unpublished.');
    });
  };
  const remove = async () => {
    if (!await confirmAction({ title: `Delete this ${collection.singular}?`, text: 'It moves to the trash and leaves the website. You can restore it from the trash.', action: 'Delete', danger: true })) return;
    await run(async () => { notifyPublished(await api.remove(name, itemId), 'Moved to the trash.'); go(`#/${name}`); });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 's') { event.preventDefault(); if (!busy && dirty) saveDraft(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const title = collection.singleton ? collection.label : item ? String(item.values[collection.titleField]) : isNew ? `New ${collection.singular}` : collection.label;
  if (!isNew && !item) return <Page title={title}><Loading error={error} retry={reload} /></Page>;

  const tools = { library: media.data ?? [], reloadLibrary: () => void media.reload(), papers: papers.data ?? [], categories: labels.data?.categories ?? [], tags: labels.data?.tags ?? [] };
  const { groups, side } = layOut(collection.fields, collection.singleton);
  const input = (field: Field, half = false) => (
    <FieldInput key={field.name} field={field} half={half} lead={field.name === collection.titleField && !collection.singleton} value={values[field.name]} error={errors[field.name]} tools={tools}
      onChange={(value) => { setValues((all) => ({ ...all, [field.name]: value })); setErrors(({ [field.name]: _, ...rest }) => rest); }} />
  );
  const shownAt: Partial<Record<CollectionName, string>> = {
    posts: `blog/${item?.slug}/`, publications: publicationPath({ slug: item?.slug ?? '' }), experience: 'experience/', achievements: 'about/#achievements',
    projects: name === 'projects' && item && hasProjectPage(item.values as unknown as Project) ? `projects/${item.slug}/` : 'projects/',
  };
  const address = siteUrl + (shownAt[name] ?? `#${name}`);
  return (
    <Page sticky title={title} actions={
      <>
        <span class="save-state" data-dirty={dirty || undefined}>{dirty ? 'Unsaved changes' : item && `Saved ${timeAgo(item.updatedAt).toLowerCase()}`}</span>
        {item && <StatusLabel status={item.status} />}
        {!collection.singleton ? <a class="button plain" href={`#/${name}`}>Cancel</a> : dirty && <button type="button" class="plain" disabled={busy} onClick={discard}>Cancel</button>}
        <button type="button" aria-pressed={previewing} onClick={() => setPreviewing(!previewing)}><Icon name="preview" />Preview</button>
        <button type="button" disabled={busy || !dirty} onClick={saveDraft}>Save draft</button>
        <button type="button" class="primary" disabled={busy || (!dirty && item?.status === 'published')} onClick={publish}>Publish</button>
      </>
    }>
      <div class={`workspace ${previewing ? 'previewing' : ''}`}>
        <form class={`editor ${side.length ? 'with-side' : 'with-index'}`} onSubmit={(event) => event.preventDefault()} onFocusOut={checkField}>
          <div class="writing">
            {groups.map((group) => {
              const paired = pairs(group.fields, collection.titleField);
              return (
                <section key={group.title ?? ''} class="panel" data-group={group.title}>
                  {group.title && <h2>{group.title}</h2>}
                  {group.fields.map((field) => input(field, paired.has(field.name)))}
                  {group.title === 'Search and sharing' && <SearchPreview name={name} id={itemId} values={values} library={tools.library} siteUrl={siteUrl} />}
                </section>
              );
            })}
          </div>
          {side.length ? (
            <div class="side">
              <section class="panel">
                <h2>Options</h2>
                {side.map((field) => input(field))}
              </section>
              {item && (
                <div class="side-actions">
                  {item.status !== 'draft' && <a href={address} target="_blank" rel="noopener"><Icon name="external" />View on the website</a>}
                  {item.status !== 'draft' && <button type="button" disabled={busy} onClick={unpublish}>Unpublish</button>}
                  <button type="button" class="danger" disabled={busy} onClick={remove}><Icon name="trash" />Delete</button>
                </div>
              )}
            </div>
          ) : (
            <nav class="index" aria-label="On this page"><ul>{groups.map((group) => (
              <li key={group.title}><button type="button" onClick={() => document.querySelector(`[data-group="${group.title}"]`)?.scrollIntoView({ behavior: 'smooth' })}>{group.title}</button></li>
            ))}</ul></nav>
          )}
        </form>
        {previewing && <Preview name={name} id={itemId} values={values} library={tools.library} siteUrl={siteUrl} onClose={() => setPreviewing(false)} />}
      </div>
    </Page>
  );
}
