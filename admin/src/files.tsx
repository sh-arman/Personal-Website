import { useState } from 'preact/hooks';
import { motion, type MediaItem } from '../../shared/content.ts';
import type { CollectionName } from '../../shared/schema.ts';
import { api, formatSize, formatTime, itemUrl, thumbnail, timeAgo, type UsedMedia } from './api.ts';
import { Icon } from './icons.tsx';
import { compare, confirmAction, notify, notifyError, SelectAll, SortHead, toggle, usePages, type SortBy } from './ui.tsx';

interface Use { text: string; href?: string; collection?: CollectionName }
export interface StoredFile { id: string; name: string; type: 'Image' | 'GIF' | 'Video' | 'PDF' | 'Resume'; size: number; createdAt: string; uses: Use[]; media?: UsedMedia }

export const countFiles = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`;
export const sizeOf = (files: StoredFile[]) => formatSize(files.reduce((sum, { size }) => sum + size, 0));
export const isUnused = ({ uses }: StoredFile) => !uses.length;
const typeOf = (media: MediaItem): StoredFile['type'] => {
  const moving = motion(media)?.name;
  return media.kind === 'pdf' ? 'PDF' : !moving ? 'Image' : moving.endsWith('gif') ? 'GIF' : 'Video';
};

/** Every stored file, newest first, with the entries that use it. */
export async function loadFiles() {
  const { media, resumes, ...storage } = await api.storage();
  const files: StoredFile[] = [
    ...media.map((item): StoredFile => ({
      id: item.id, name: item.filename, type: typeOf(item), size: item.size, createdAt: item.createdAt, media: item,
      uses: item.usage.map(({ collection, id, title, trashed }) => ({ collection, text: `${title}${trashed ? ' (in the trash)' : ''}`, href: trashed ? undefined : itemUrl(collection, id) })),
    })),
    ...resumes.map((resume): StoredFile => ({ id: resume.id, name: resume.filename, type: 'Resume', size: resume.size, createdAt: resume.createdAt, uses: resume.isActive ? [{ text: 'the CV link on your website', href: '#/resumes' }] : [] })),
  ];
  return { ...storage, files: files.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
}

export function reportDeleted(deleted: number, pending: number) {
  notify(`${countFiles(deleted)} deleted.`);
  if (pending) notify(`${countFiles(pending)} could not be removed from storage yet. Open Storage and choose "Try again".`, true);
}

/** Selection and deletion of files that nothing uses. */
export function useCleanup(reload: () => Promise<void>) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); await reload(); } catch (failure) { notifyError(failure); }
    setBusy(false);
  };
  const remove = async (files: StoredFile[]) => {
    const one = files.length === 1;
    const text = `${files.slice(0, 5).map(({ name }) => name).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}. Nothing on your website or in your drafts uses ${one ? 'it' : 'them'}. This cannot be undone.`;
    if (!await confirmAction({ title: `Delete ${countFiles(files.length)} (${sizeOf(files)})?`, text, action: 'Delete', danger: true })) return;
    await run(async () => {
      let [deleted, pending] = [0, 0];
      for (let i = 0; i < files.length; i += 100) {
        const result = await api.deleteFiles(files.slice(i, i + 100).map(({ id }) => id));
        deleted += result.deleted.length;
        pending = result.pending;
      }
      setChosen([]);
      reportDeleted(deleted, pending);
      const kept = files.length - deleted;
      if (kept) notify(`${countFiles(kept)} kept, because something started using ${kept === 1 ? 'it' : 'them'}.`);
    });
  };
  return { chosen, setChosen, busy, run, remove };
}

export const Uses = ({ uses }: { uses: Use[] }) => (uses.length
  ? <>{uses.map((use, i) => <>{i > 0 && ', '}{use.href ? <a href={use.href}>{use.text}</a> : use.text}</>)}</>
  : <span class="muted">Not used</span>);

type Key = 'name' | 'type' | 'size' | 'createdAt';
interface TableProps { files: StoredFile[]; reset: string; chosen: string[]; onChoose: (ids: string[]) => void; onOpen?: (file: StoredFile) => void }
export function FileTable({ files, reset, chosen, onChoose, onOpen }: TableProps) {
  const [sort, setSort] = useState<SortBy<Key> | null>(null);
  const rows = sort ? files.toSorted((a, b) => compare(a[sort.key], b[sort.key]) * (sort.down ? -1 : 1)) : files;
  const { shown, pager } = usePages(rows, reset);
  const head = { sort, onSort: setSort };
  return (
    <div class="table">
      <table>
        <thead><tr>
          <th class="pick"><SelectAll ids={shown.filter(isUnused).map(({ id }) => id)} chosen={chosen} onChange={onChoose} /></th>
          <SortHead by="name" {...head}>Name</SortHead>
          <SortHead by="type" class="wide-only" {...head}>Type</SortHead>
          <SortHead by="size" class="wide-only" {...head}>Size</SortHead>
          <SortHead by="createdAt" class="wide-only" {...head}>Uploaded</SortHead>
          <th class="wide-only">Used in</th>
          <th>Status</th>
        </tr></thead>
        <tbody>{shown.map((file) => {
          const { id, name, type, size, createdAt, uses, media } = file;
          return (
            <tr key={id} data-chosen={chosen.includes(id) || undefined}>
              <td class="pick"><input type="checkbox" aria-label={`Select ${name}`} disabled={uses.length > 0} title={uses.length ? 'In use, so it cannot be deleted' : undefined} checked={chosen.includes(id)} onChange={() => onChoose(toggle(chosen, id))} /></td>
              <td class="main"><div class="file-name">
                {media?.kind === 'image' ? <img src={thumbnail(media)} alt="" loading="lazy" /> : <span class="paper"><Icon name={type === 'Resume' ? 'resumes' : 'pdf'} /></span>}
                <div>
                  {onOpen ? <button type="button" class="item-title" onClick={() => onOpen(file)}>{name}</button> : <span class="item-title">{name}</span>}
                  <span class="phone-only">{`${type} · ${formatSize(size)} · ${timeAgo(createdAt)}`}</span>
                  <span class="phone-only"><Uses uses={uses} /></span>
                </div>
              </div></td>
              <td class="wide-only">{type}</td>
              <td class="wide-only number">{formatSize(size)}</td>
              <td class="wide-only" title={formatTime(createdAt)}>{timeAgo(createdAt)}</td>
              <td class="wide-only uses"><Uses uses={uses} /></td>
              <td><span class={`status ${uses.length ? 'published' : 'draft'}`}>{uses.length ? 'In use' : 'Safe to delete'}</span></td>
            </tr>
          );
        })}</tbody>
      </table>
      {pager}
    </div>
  );
}
