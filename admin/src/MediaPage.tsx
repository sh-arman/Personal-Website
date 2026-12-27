import { useState } from 'preact/hooks';
import { motion, stills } from '../../shared/content.ts';
import { api, formatSize, formatTime, mediaUrl, type UsedMedia } from './api.ts';
import { countFiles, FileTable, isUnused, loadFiles, sizeOf, useCleanup, Uses, type StoredFile } from './files.tsx';
import { acceptedTypes, MediaTile, useUploads } from './MediaPicker.tsx';
import { confirmAction, Dialog, Drop, Empty, IconButton, Loading, notify, notifyError, notifyPublished, Page, SearchBox, Tabs, toggle, useLoad, usePages } from './ui.tsx';

const filters: [string, (file: StoredFile) => boolean][] = [
  ['All', () => true],
  ['Images', ({ type }) => type === 'Image' || type === 'GIF'],
  ['Videos', ({ type }) => type === 'Video'],
  ['PDFs', ({ type }) => type === 'PDF'],
  ['Unused', isUnused],
];

function MediaDetails({ file, media, onClose, onChange }: { file: StoredFile; media: UsedMedia; onClose: () => void; onChange: () => void }) {
  const [alt, setAlt] = useState(media.alt);
  const [caption, setCaption] = useState(media.caption);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); onChange(); onClose(); } catch (error) { notifyError(error); }
    setBusy(false);
  };
  const remove = async () => {
    if (!await confirmAction({ title: 'Delete this file?', text: `"${media.filename}" cannot be brought back after this.`, action: 'Delete', danger: true })) return;
    await run(async () => { await api.deleteMedia(media.id); notify('File deleted.'); });
  };
  const largest = stills(media).at(-1);
  const moving = motion(media);
  return (
    <Dialog wide title={media.filename} onClose={onClose} footer={
      <><button type="button" class="danger" disabled={busy || file.uses.length > 0} onClick={remove}>Delete</button>
        {media.kind === 'image' && <button type="button" class="primary" disabled={busy} onClick={() => run(async () => notifyPublished(await api.describeMedia(media.id, alt, caption), 'Saved.'))}>Save</button>}</>
    }>
      {moving?.name.startsWith('video') ? <video class="full" controls muted playsInline poster={mediaUrl(media.id, largest!.name)} src={mediaUrl(media.id, moving.name)} />
        : media.kind === 'image' ? <img class="full" src={mediaUrl(media.id, (moving ?? largest!).name)} alt={media.alt} /> : <iframe title={media.filename} src={mediaUrl(media.id, 'file.pdf')} />}
      {media.kind === 'image' && <>
        <label class="field">Description for people who cannot see it<input value={alt} maxLength={500} onInput={(event) => setAlt(event.currentTarget.value)} /></label>
        <label class="field">Caption<input value={caption} maxLength={500} onInput={(event) => setCaption(event.currentTarget.value)} /></label>
      </>}
      <p class="help">{[formatSize(media.size), media.width && `${media.width} × ${media.height}`, media.isPublic ? 'Public' : 'Private', formatTime(media.createdAt)].filter(Boolean).join(' · ')}</p>
      <p class="help">{file.uses.length ? <>Used in: <Uses uses={file.uses} />. Remove it there before deleting it.</> : 'Not used anywhere.'}</p>
    </Dialog>
  );
}

function Grid({ files, reset, chosen, onChoose, onOpen }: { files: StoredFile[]; reset: string; chosen: string[]; onChoose: (ids: string[]) => void; onOpen: (file: StoredFile) => void }) {
  const { shown, pager } = usePages(files, reset, 24);
  return (
    <>
      <ul class="tiles">{shown.map((file) => (
        <li key={file.id} data-chosen={chosen.includes(file.id) || undefined}>
          <button type="button" class="tile" onClick={() => onOpen(file)}><MediaTile media={file.media!} /><span class="muted">{file.uses.length ? `Used in ${file.uses.length} ${file.uses.length === 1 ? 'place' : 'places'}` : 'Not used'}</span></button>
          {isUnused(file) && <input type="checkbox" aria-label={`Select ${file.name}`} checked={chosen.includes(file.id)} onChange={() => onChoose(toggle(chosen, file.id))} />}
        </li>
      ))}</ul>
      {pager}
    </>
  );
}

export function MediaPage() {
  const { data, error, reload } = useLoad(loadFiles, []);
  const [open, setOpen] = useState<StoredFile | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [view, setView] = useState(() => localStorage.getItem('media-view') ?? 'grid');
  const { busy, upload } = useUploads((added) => { notify(`${countFiles(added.length)} uploaded.`); void reload(); });
  const cleanup = useCleanup(reload);
  const show = (next: string) => { localStorage.setItem('media-view', next); setView(next); };
  const all = data?.files.filter(({ media }) => media) ?? [];
  const files = all.filter((file) => filters.find(([name]) => name === filter)![1](file) && `${file.name} ${file.media!.alt} ${file.media!.caption}`.toLowerCase().includes(search.toLowerCase()));
  const selected = all.filter((file) => isUnused(file) && cleanup.chosen.includes(file.id));
  const list = { files, reset: filter + search, chosen: cleanup.chosen, onChoose: cleanup.setChosen, onOpen: setOpen };
  return (
    <Page title="Media library" note="Images, videos and PDFs for your pages.">
      <Drop accept={`${acceptedTypes.image},${acceptedTypes.pdf}`} multiple busy={busy} onFiles={(chosen) => void upload(chosen)}>
        <span>Drop images, videos or PDFs here, or <u>choose files</u></span>
      </Drop>
      <div class="toolbar-row">
        <Tabs value={filter} onChange={setFilter} tabs={filters.map(([name, matches]) => [name, name, data ? all.filter(matches).length : undefined])} />
        <SearchBox placeholder="Search files" value={search} onInput={setSearch} />
        <div class="switch" role="group" aria-label="View">
          <IconButton icon="gallery" label="Grid" pressed={view === 'grid'} onClick={() => show('grid')} />
          <IconButton icon="bullets" label="List" pressed={view === 'list'} onClick={() => show('list')} />
        </div>
      </div>
      {selected.length > 0 && <div class="selection"><span>{`${countFiles(selected.length)} selected, ${sizeOf(selected)}`}</span><button type="button" class="danger" disabled={cleanup.busy} onClick={() => cleanup.remove(selected)}>Delete selected</button><button type="button" class="link" onClick={() => cleanup.setChosen([])}>Clear</button></div>}
      {!data ? <Loading error={error} retry={reload} /> : !files.length ? <Empty icon="media"><p>{all.length ? 'Nothing matches.' : 'Nothing here yet.'}</p></Empty> : view === 'grid' ? <Grid {...list} /> : <FileTable {...list} />}
      {open?.media && <MediaDetails file={open} media={open.media} onClose={() => setOpen(null)} onChange={() => void reload()} />}
    </Page>
  );
}
