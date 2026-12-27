import { describe, expect, it } from 'vitest';
import { cleanRichDoc, isRichTextEmpty, isSafeUrl, readingMinutes, richTextToPlain, type RichNode } from './richText.ts';

const paragraph = (...content: RichNode[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] });
const mediaId = '11111111-2222-3333-4444-555555555555';

describe('isSafeUrl', () => {
  it.each(['https://example.com/a?b=1#c', 'http://example.com', 'mailto:a@example.com'])('accepts %s', (url) => expect(isSafeUrl(url)).toBe(true));
  it.each(['javascript:alert(1)', ' https://example.com', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '//example.com', 'https://', 'mailto:x', null, 5])('refuses %s', (url) => expect(isSafeUrl(url)).toBe(false));
});

describe('cleanRichDoc', () => {
  it('keeps allowed formatting', () => {
    const doc = paragraph({ type: 'text', text: 'Hi', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.com' } }] });
    expect(cleanRichDoc(doc)).toEqual(doc);
  });
  it('drops unsafe links, unknown marks, attributes and nodes', () => {
    const doc = paragraph(
      { type: 'text', text: 'click', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'textStyle', attrs: { style: 'x' } }] },
      { type: 'iframe', attrs: { src: 'https://evil.example' } },
    );
    expect(cleanRichDoc(doc)).toEqual(paragraph({ type: 'text', text: 'click' }));
    expect(cleanRichDoc({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1, onclick: 'x' } }] })).toEqual({ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 } }] });
  });
  it('accepts only media ids in figures and galleries', () => {
    const doc = { type: 'doc', content: [
      { type: 'figure', attrs: { mediaId: '../secret' } },
      { type: 'gallery', attrs: { mediaIds: ['bad', mediaId] } },
    ] };
    expect(cleanRichDoc(doc)).toEqual({ type: 'doc', content: [{ type: 'gallery', attrs: { mediaIds: [mediaId] } }] });
  });
  it('refuses anything that is not a document, and stops at a depth limit', () => {
    for (const input of [null, 'text', [], { type: 'paragraph' }]) expect(cleanRichDoc(input)).toBeNull();
    let deep: RichNode = { type: 'text', text: 'buried' };
    for (let i = 0; i < 100; i++) deep = { type: 'blockquote', content: [deep] };
    expect(richTextToPlain(cleanRichDoc({ type: 'doc', content: [deep] }))).toBe('');
  });
});

it('reads plain text, emptiness and reading time', () => {
  const doc = cleanRichDoc({ type: 'doc', content: [paragraph({ type: 'text', text: 'One ' }, { type: 'text', text: 'two' }).content[0], paragraph({ type: 'text', text: 'three' }).content[0]] })!;
  expect(richTextToPlain(doc)).toBe('One two three');
  expect(isRichTextEmpty({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(true);
  expect(isRichTextEmpty({ type: 'doc', content: [{ type: 'figure', attrs: { mediaId, caption: '' } }] })).toBe(false);
  expect(readingMinutes(doc)).toBe(1);
  expect(readingMinutes(cleanRichDoc(paragraph({ type: 'text', text: 'word '.repeat(1100) })))).toBe(5);
});
