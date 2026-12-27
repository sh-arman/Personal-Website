import raw from '#content';
import type { SiteContent } from '../../shared/content.ts';
import { collectionNames, collections, emptyItem } from '../../shared/schema.ts';
import { siteContext } from './components/context.ts';
import { pagesOf } from '../../shared/seo.ts';

/** Content published before a field existed gets the empty value for it. */
const published = raw as Record<string, unknown>;
export const content = {
  ...published,
  ...Object.fromEntries(collectionNames.map((name) => {
    const complete = (item: object) => ({ ...emptyItem(collections[name]), ...item });
    const value = published[name] as object | object[];
    return [name, Array.isArray(value) ? value.map(complete) : complete(value)];
  })),
} as unknown as SiteContent;
export const site = siteContext(content, import.meta.env.BASE_URL);

const pages = pagesOf(content);
export const home = new URL(site.base, import.meta.env.SITE).href;
export const indexedPages = pages.filter((page) => !page.noIndex);

/** Everything the head of a page needs, from the same list as the sitemap and the dashboard's search page. */
export function headFor(path: string) {
  const page = pages.find((item) => item.path === path);
  if (!page) throw new Error(`shared/seo.ts does not describe ${path}`);
  return { title: page.title, description: page.description, image: page.image, canonical: page.canonical, index: !page.noIndex, page };
}
