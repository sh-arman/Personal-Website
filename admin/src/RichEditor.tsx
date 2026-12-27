import { Editor, mergeAttributes, Node } from '@tiptap/core';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import StarterKit from '@tiptap/starter-kit';
import { common, createLowlight } from 'lowlight';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isSafeUrl, type RichDoc } from '../../shared/richText.ts';
import { thumbnail, type Media } from './api.ts';
import type { IconName } from './icons.tsx';
import { MediaPicker } from './MediaPicker.tsx';
import { Dialog, IconButton } from './ui.tsx';

type Library = Map<string, Media>;
const image = (library: Library, id: string) => {
  const media = library.get(id);
  return Object.assign(document.createElement('img'), { src: media ? thumbnail(media) : '', alt: media?.alt ?? 'Missing image' });
};

const figureNode = (library: Library) => Node.create({
  name: 'figure', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ mediaId: { default: null }, caption: { default: '' } }),
  parseHTML: () => [{ tag: 'figure[data-media-id]', getAttrs: (element) => ({ mediaId: element.dataset.mediaId, caption: element.dataset.caption ?? '' }) }],
  renderHTML: ({ node }) => ['figure', mergeAttributes({ 'data-media-id': node.attrs.mediaId, 'data-caption': node.attrs.caption })],
  addNodeView: () => ({ node, getPos, editor }) => {
    const dom = document.createElement('figure');
    const caption = Object.assign(document.createElement('input'), {
      value: node.attrs.caption, placeholder: library.get(node.attrs.mediaId)?.caption || 'Caption (optional)', maxLength: 500, ariaLabel: 'Image caption',
    });
    caption.addEventListener('input', () => {
      const position = getPos();
      if (position !== undefined) editor.view.dispatch(editor.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, caption: caption.value }));
    });
    dom.append(image(library, node.attrs.mediaId), caption);
    return {
      dom, stopEvent: (event) => event.target === caption, ignoreMutation: () => true,
      // Keeps this element, and the cursor in it, while the caption is typed.
      update: (next) => {
        if (next.type !== node.type || next.attrs.mediaId !== node.attrs.mediaId) return false;
        if (caption.value !== next.attrs.caption) caption.value = next.attrs.caption;
        return true;
      },
    };
  },
});

const galleryNode = (library: Library) => Node.create({
  name: 'gallery', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ mediaIds: { default: [] } }),
  parseHTML: () => [{ tag: 'div[data-gallery]', getAttrs: (element) => ({ mediaIds: element.dataset.gallery?.split(',') ?? [] }) }],
  renderHTML: ({ node }) => ['div', { 'data-gallery': node.attrs.mediaIds.join(',') }],
  addNodeView: () => ({ node }) => {
    const dom = Object.assign(document.createElement('div'), { className: 'gallery-node' });
    dom.append(...(node.attrs.mediaIds as string[]).map((id) => image(library, id)));
    return { dom };
  },
});

const languages = ['python', 'javascript', 'typescript', 'php', 'bash', 'sql', 'json', 'html', 'css', 'swift', 'java', 'cpp', 'r', 'yaml', 'latex'];

interface Props { label: string; labelId: string; value: RichDoc | null; article?: boolean; library: Media[]; onLibrary: () => void; onChange: (doc: RichDoc) => void }

export function RichEditor({ label, labelId, value, article, library, onLibrary, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<Editor | null>(null);
  const files = useRef<Library>(new Map());
  const change = useRef(onChange);
  const [, refresh] = useState(0);
  const [picking, setPicking] = useState<'figure' | 'gallery' | null>(null);
  const [link, setLink] = useState<string | null>(null);
  change.current = onChange;
  library.forEach((media) => files.current.set(media.id, media));

  useEffect(() => {
    const instance = new Editor({
      element: host.current!,
      injectCSS: false,
      content: value ?? undefined,
      extensions: [
        StarterKit.configure({
          codeBlock: false, heading: article ? { levels: [2, 3, 4] } : false, blockquote: article ? {} : false, horizontalRule: article ? {} : false,
          link: { openOnClick: false, defaultProtocol: 'https', isAllowedUri: (url) => isSafeUrl(url) },
        }),
        ...(article ? [CodeBlockLowlight.configure({ lowlight: createLowlight(common) }), figureNode(files.current), galleryNode(files.current)] : []),
      ],
      editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelId, class: article ? 'tall' : '' } },
      onUpdate: ({ editor: current }) => change.current(current.getJSON() as RichDoc),
      onTransaction: () => refresh((count) => count + 1),
    });
    editor.current = instance;
    refresh((count) => count + 1);
    return () => instance.destroy();
  }, []);

  const current = editor.current;
  const chain = () => current!.chain().focus();
  const Button = ({ name, icon, active, run }: { name: string; icon: IconName; active?: boolean; run: () => void }) =>
    <IconButton icon={icon} label={name} pressed={active} onMouseDown={(event) => event.preventDefault()} onClick={run} />;
  const applyLink = () => {
    const url = link!.trim();
    if (!url) chain().extendMarkRange('link').unsetLink().run();
    else {
      const href = isSafeUrl(url) ? url : /^[^\s@]+@[^\s@]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
      if (!isSafeUrl(href)) return;
      if (current!.state.selection.empty && !current!.isActive('link')) chain().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href } }] }).run();
      else chain().extendMarkRange('link').setLink({ href }).run();
    }
    setLink(null);
  };

  return (
    <div class="rich">
      {current && (
        <div class="toolbar" role="toolbar" aria-label={`${label} formatting`}>
          {article && (
            <select aria-label="Text style" value={[2, 3, 4].find((level) => current.isActive('heading', { level })) ?? 0}
              onChange={(event) => {
                const level = Number(event.currentTarget.value) as 0 | 2 | 3 | 4;
                if (level) chain().setHeading({ level }).run(); else chain().setParagraph().run();
              }}>
              <option value={0}>Text</option><option value={2}>Heading</option><option value={3}>Subheading</option><option value={4}>Small heading</option>
            </select>
          )}
          <Button name="Bold" icon="bold" active={current.isActive('bold')} run={() => chain().toggleBold().run()} />
          <Button name="Italic" icon="italic" active={current.isActive('italic')} run={() => chain().toggleItalic().run()} />
          <Button name="Link" icon="link" active={current.isActive('link')} run={() => setLink(String(current.getAttributes('link').href ?? ''))} />
          <Button name="Bulleted list" icon="bullets" active={current.isActive('bulletList')} run={() => chain().toggleBulletList().run()} />
          <Button name="Numbered list" icon="numbers" active={current.isActive('orderedList')} run={() => chain().toggleOrderedList().run()} />
          {article && (
            <>
              <Button name="Quote" icon="quote" active={current.isActive('blockquote')} run={() => chain().toggleBlockquote().run()} />
              <Button name="Inline code" icon="code" active={current.isActive('code')} run={() => chain().toggleCode().run()} />
              <Button name="Code block" icon="codeBlock" active={current.isActive('codeBlock')} run={() => chain().toggleCodeBlock().run()} />
              {current.isActive('codeBlock') && (
                <select aria-label="Code language" value={String(current.getAttributes('codeBlock').language ?? '')}
                  onChange={(event) => chain().updateAttributes('codeBlock', { language: event.currentTarget.value || null }).run()}>
                  <option value="">Plain text</option>{languages.map((language) => <option key={language}>{language}</option>)}
                </select>
              )}
              <Button name="Insert image" icon="image" run={() => setPicking('figure')} />
              <Button name="Insert gallery" icon="gallery" run={() => setPicking('gallery')} />
              <Button name="Divider" icon="divider" run={() => chain().setHorizontalRule().run()} />
            </>
          )}
          <Button name="Undo" icon="undo" run={() => chain().undo().run()} />
          <Button name="Redo" icon="redo" run={() => chain().redo().run()} />
        </div>
      )}
      <div ref={host} class="rich-body" />
      {picking && (
        <MediaPicker kind="image" multiple={picking === 'gallery'} library={library} onLibrary={onLibrary} onClose={() => setPicking(null)}
          onPick={(chosen) => {
            chosen.forEach((media) => files.current.set(media.id, media));
            chain().insertContent(picking === 'gallery'
              ? { type: 'gallery', attrs: { mediaIds: chosen.map(({ id }) => id) } }
              : { type: 'figure', attrs: { mediaId: chosen[0]!.id, caption: '' } }).run();
            setPicking(null);
          }} />
      )}
      {link !== null && (
        <Dialog title="Link" onClose={() => setLink(null)} footer={<><button type="button" onClick={() => setLink(null)}>Cancel</button><button type="button" class="primary" onClick={applyLink}>Apply</button></>}>
          <label class="field">Web address or email<input value={link} autofocus placeholder="https://" onInput={(event) => setLink(event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyLink(); } }} /></label>
          <p class="help">Leave this empty to remove the link.</p>
        </Dialog>
      )}
    </div>
  );
}
