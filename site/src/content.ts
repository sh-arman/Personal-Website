import raw from '#content';
import type { SiteContent } from '../../shared/content.ts';
import { collectionNames, collections, emptyItem } from '../../shared/schema.ts';
import { siteContext } from './components/context.ts';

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
