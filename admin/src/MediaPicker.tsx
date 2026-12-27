import { useState } from 'preact/hooks';
import { motion } from '../../shared/content.ts';
import { formatSize, thumbnail, type Media } from './api.ts';
import { Icon } from './icons.tsx';
import { uploadFile } from './images.ts';
import { Dialog, Drop, notifyError } from './ui.tsx';

export const acceptedTypes = { image: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm', pdf: 'application/pdf' };

/** Uploads files one after another and reports progress over the whole set. */
export function useUploads(onDone: (added: Media[]) => void) {
  const [busy, setBusy] = useState<number | null>(null);
  const upload = async (files: File[]) => {
    const added: Media[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(i / files.length);
      try {
        const media = await uploadFile(file, (part) => setBusy((i + part) / files.length));
        added.push({ ...media, isPublic: false, createdAt: new Date().toISOString() });
      } catch (error) {
        notifyError(error);
      }
    }
    setBusy(null);
    if (added.length) onDone(added);
  };
  return { busy, upload };
}

export function MediaTile({ media }: { media: Media }) {
  const moving = motion(media);
  return (
    <>
      <span class="tile-image">{media.kind === 'image' ? <img src={thumbnail(media)} alt={media.alt} loading="lazy" /> : <Icon name="pdf" />}{moving && <span class="badge">{moving.name.endsWith('gif') ? 'GIF' : 'Video'}</span>}</span>
      <span class="tile-name">{media.filename}</span>
      <span class="tile-size">{formatSize(media.size)}</span>
    </>
  );
}

interface Props { kind: 'image' | 'pdf'; multiple?: boolean; library: Media[]; onLibrary: () => void; onPick: (media: Media[]) => void; onClose: () => void }

export function MediaPicker({ kind, multiple, library, onLibrary, onPick, onClose }: Props) {
  const [chosen, setChosen] = useState<Media[]>([]);
  const { busy, upload } = useUploads((added) => {
    onLibrary();
    if (multiple) setChosen((all) => [...all, ...added]);
    else onPick([added[0]!]);
  });
  const toggle = (media: Media) => {
    if (!multiple) return onPick([media]);
    setChosen((all) => (all.some(({ id }) => id === media.id) ? all.filter(({ id }) => id !== media.id) : [...all, media]));
  };
  const files = library.filter((media) => media.kind === kind);
  return (
    <Dialog wide title={kind === 'pdf' ? 'Choose a PDF' : multiple ? 'Choose images' : 'Choose an image'} onClose={onClose}
      footer={multiple && <button type="button" class="primary" disabled={!chosen.length} onClick={() => onPick(chosen)}>{`Add ${chosen.length || ''} image${chosen.length === 1 ? '' : 's'}`}</button>}>
      <Drop accept={acceptedTypes[kind]} multiple={multiple} busy={busy} onFiles={(selected) => void upload(multiple ? selected : selected.slice(0, 1))}>
        <span>Drop a file here, or <u>choose one from your computer</u></span>
      </Drop>
      <ul class="tiles">
        {files.map((media) => (
          <li key={media.id}><button type="button" class="tile" aria-pressed={multiple ? chosen.some(({ id }) => id === media.id) : undefined} onClick={() => toggle(media)}><MediaTile media={media} /></button></li>
        ))}
      </ul>
      {!files.length && <p class="empty">Nothing here yet.</p>}
    </Dialog>
  );
}
