import { motion, stills } from '../../../shared/content.ts';
import { figures, logos } from '../figures.ts';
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
  const scaled = item ? stills(item) : [];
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

/** The picture, GIF or video beside a paper or project. `still` shows the first frame only. Videos wait for the visitor, and GIFs stand still when motion is reduced. */
export function Cover({ of, image, sizes, eager, still: onlyStill }: { of: string; image: string | null; sizes: string; eager?: boolean; still?: boolean }) {
  const { base } = useSite();
  const media = useMedia();
  const item = media.item(image);
  const figure = item ? undefined : figures[of];
  if (figure) {
    const { width, height, alt, video } = figure;
    const src = `${base}images/${figure.file}`;
    return video && !onlyStill
      ? <video class="cover" src={video} poster={src} width={width} height={height} aria-label={alt} controls muted playsInline preload="none" />
      : <img class="cover" src={src} width={width} height={height} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
  }
  const moving = item && motion(item);
  const still = item && stills(item).at(-1);
  if (!moving || !still || onlyStill) return <Image id={image} sizes={sizes} class="cover" eager={eager} />;
  const [src, poster] = [media.url(item.id, moving.name), media.url(item.id, still.name)];
  if (moving.name.startsWith('video')) {
    return <video class="cover" src={src} poster={poster} width={moving.width} height={moving.height} aria-label={item.alt} controls muted playsInline preload="none" />;
  }
  return (
    <picture class="cover">
      <source media="(prefers-reduced-motion: reduce)" srcset={poster} />
      <img src={src} width={moving.width} height={moving.height} alt={item.alt} loading="lazy" decoding="async" />
    </picture>
  );
}

/** The university mark that comes with the site. The sidebar and the education list share one file. */
export function Logo({ of, eager }: { of: string; eager?: boolean }) {
  const { base } = useSite();
  const logo = logos[of];
  if (!logo) return null;
  return <img class="logo" src={`${base}images/logos/${logo.file}`} width={192} height={192} alt={logo.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}

export function PdfLink({ id, label }: { id: string | null; label: string }) {
  const media = useMedia();
  const item = media.item(id);
  return item ? <a href={media.url(item.id, 'file.pdf')}>{label}</a> : null;
}
