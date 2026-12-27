import { useSite } from './context.ts';

export function useMedia() {
  const { content, mediaBase } = useSite();
  return {
    item: (id: string | null) => (id ? content.media[id] : undefined),
    url: (id: string, name: string) => `${mediaBase}/${id}/${name}`,
  };
}

interface ImageProps { id: string | null; sizes: string; class?: string; eager?: boolean; alt?: string }

export function Image({ id, sizes, class: className, eager, alt }: ImageProps) {
  const media = useMedia();
  const item = media.item(id);
  const scaled = item?.variants.filter((variant) => variant.name !== 'share.jpg') ?? [];
  const largest = scaled.at(-1);
  if (!item || !largest) return null;
  return (
    <img
      class={className}
      src={media.url(item.id, largest.name)}
      srcset={scaled.map((variant) => `${media.url(item.id, variant.name)} ${variant.width}w`).join(', ')}
      sizes={sizes}
      width={largest.width}
      height={largest.height}
      alt={alt ?? item.alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

export function PdfLink({ id, label }: { id: string | null; label: string }) {
  const media = useMedia();
  const item = media.item(id);
  return item ? <a href={media.url(item.id, 'file.pdf')}>{label}</a> : null;
}
