import type { ComponentChildren, VNode } from 'preact';
import { common, createLowlight } from 'lowlight';
import type { RichDoc, RichNode } from '../../../shared/richText.ts';
import { Image, useMedia } from './Media.tsx';

const lowlight = createLowlight(common);
type HighlightNode = ReturnType<typeof lowlight.highlight>['children'][number];

function highlighted(nodes: HighlightNode[]): ComponentChildren {
  return nodes.map((node) => {
    if (node.type === 'text') return node.value;
    if (node.type !== 'element') return null;
    const names = node.properties.className;
    return <span class={Array.isArray(names) ? names.join(' ') : undefined}>{highlighted(node.children as HighlightNode[])}</span>;
  });
}

function Code({ node }: { node: RichNode }) {
  const code = (node.content ?? []).map((child) => child.text ?? '').join('');
  const language = String(node.attrs?.language ?? '');
  const known = language && lowlight.registered(language);
  return <pre tabIndex={0}><code>{known ? highlighted(lowlight.highlight(language, code).children) : code}</code></pre>;
}

function Figure({ id, caption }: { id: string; caption: string }) {
  const text = caption || useMedia().item(id)?.caption;
  return (
    <figure>
      <Image id={id} sizes="(min-width: 800px) 720px, 92vw" />
      {text && <figcaption>{text}</figcaption>}
    </figure>
  );
}

function Text({ node }: { node: RichNode }) {
  return (node.marks ?? []).reduceRight<ComponentChildren>((inner, mark) => {
    switch (mark.type) {
      case 'bold': return <strong>{inner}</strong>;
      case 'italic': return <em>{inner}</em>;
      case 'strike': return <s>{inner}</s>;
      case 'underline': return <u>{inner}</u>;
      case 'code': return <code>{inner}</code>;
      case 'link': return <a href={String(mark.attrs?.href)}>{inner}</a>;
      default: return inner;
    }
  }, node.text) as VNode;
}

function Node({ node }: { node: RichNode }): VNode | null {
  const children = node.content?.map((child, i) => <Node key={i} node={child} />);
  switch (node.type) {
    case 'text': return <Text node={node} />;
    case 'paragraph': return children ? <p>{children}</p> : null;
    case 'heading': {
      const Tag = `h${node.attrs?.level}` as 'h2' | 'h3' | 'h4';
      return <Tag>{children}</Tag>;
    }
    case 'bulletList': return <ul>{children}</ul>;
    case 'orderedList': return <ol start={Number(node.attrs?.start ?? 1)}>{children}</ol>;
    case 'listItem': return <li>{children}</li>;
    case 'blockquote': return <blockquote>{children}</blockquote>;
    case 'codeBlock': return <Code node={node} />;
    case 'horizontalRule': return <hr />;
    case 'hardBreak': return <br />;
    case 'figure': return <Figure id={String(node.attrs?.mediaId)} caption={String(node.attrs?.caption ?? '')} />;
    case 'gallery': return (
      <div class="gallery">
        {(node.attrs?.mediaIds as string[]).map((id) => <Image key={id} id={id} sizes="(min-width: 800px) 350px, 45vw" />)}
      </div>
    );
    default: return null;
  }
}

export function RichText({ doc, class: className = '' }: { doc: RichDoc | null; class?: string }) {
  if (!doc) return null;
  return <div class={`prose ${className}`.trim()}>{doc.content?.map((node, i) => <Node key={i} node={node} />)}</div>;
}
