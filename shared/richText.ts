/** Rich text is stored as an editor document tree, never as HTML, so nothing unsafe can reach a page. */
export interface RichMark { type: string; attrs?: Record<string, unknown> }
export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: RichMark[];
  text?: string;
}
export type RichDoc = RichNode & { type: 'doc' };

const nodeTypes = new Set([
  'doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote',
  'codeBlock', 'horizontalRule', 'hardBreak', 'figure', 'gallery',
]);
const markTypes = new Set(['bold', 'italic', 'strike', 'code', 'link', 'underline']);
const maxDepth = 24;

export function isSafeUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (/^mailto:[^\s<>"]+@[^\s<>"]+$/i.test(value)) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  return URL.canParse(value);
}

const isMediaId = (value: unknown) => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);

/** Rebuilds the tree from allowed parts only. Returns null when the document is not valid. */
export function cleanRichDoc(input: unknown): RichDoc | null {
  const clean = (raw: unknown, depth: number): RichNode | null => {
    if (!raw || typeof raw !== 'object' || depth > maxDepth) return null;
    const node = raw as RichNode;
    if (!nodeTypes.has(node.type)) return null;
    if (node.type === 'text') {
      if (typeof node.text !== 'string' || !node.text) return null;
      const marks = (Array.isArray(node.marks) ? node.marks : []).flatMap((mark): RichMark[] => {
        if (!markTypes.has(mark?.type)) return [];
        if (mark.type !== 'link') return [{ type: mark.type }];
        return isSafeUrl(mark.attrs?.href) ? [{ type: 'link', attrs: { href: mark.attrs.href } }] : [];
      });
      return marks.length ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text };
    }
    const result: RichNode = { type: node.type };
    const attrs = node.attrs ?? {};
    if (node.type === 'heading') result.attrs = { level: [2, 3, 4].includes(Number(attrs.level)) ? Number(attrs.level) : 2 };
    if (node.type === 'codeBlock') result.attrs = { language: /^[\w+#-]{1,20}$/.test(String(attrs.language ?? '')) ? attrs.language : null };
    if (node.type === 'orderedList') result.attrs = { start: Number.isInteger(attrs.start) ? attrs.start : 1 };
    if (node.type === 'figure') {
      if (!isMediaId(attrs.mediaId)) return null;
      result.attrs = { mediaId: attrs.mediaId, caption: String(attrs.caption ?? '').slice(0, 500) };
    }
    if (node.type === 'gallery') {
      const mediaIds = Array.isArray(attrs.mediaIds) ? attrs.mediaIds.filter(isMediaId).slice(0, 24) : [];
      if (!mediaIds.length) return null;
      result.attrs = { mediaIds };
    }
    if (Array.isArray(node.content)) {
      const content = node.content.map((child) => clean(child, depth + 1)).filter((child) => child !== null);
      if (content.length) result.content = content;
    }
    return result;
  };
  const doc = clean(input, 0);
  return doc?.type === 'doc' ? (doc as RichDoc) : null;
}

export function richTextToPlain(node: RichNode | null | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return ' ';
  const inline = node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock';
  return (node.content ?? []).map(richTextToPlain).join(inline ? '' : ' ').trim();
}

export const isRichTextEmpty = (doc: RichDoc | null | undefined) =>
  !doc || (!richTextToPlain(doc) && !JSON.stringify(doc).includes('"mediaId'));

export const readingMinutes = (doc: RichDoc | null | undefined) =>
  Math.max(1, Math.round(richTextToPlain(doc).split(/\s+/).filter(Boolean).length / 220));
