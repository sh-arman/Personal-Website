import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { SiteContent } from '../../../shared/content.ts';

export interface SiteContext {
  content: SiteContent;
  /** Path the site is served from, with a trailing slash. */
  base: string;
  /** Address that comes before `/{media id}/{file name}`. */
  mediaBase: string;
}

const Site = createContext<SiteContext | null>(null);
export const SiteProvider = Site.Provider;

export function useSite(): SiteContext {
  const site = useContext(Site);
  if (!site) throw new Error('This component must be inside SiteProvider.');
  return site;
}

export const siteContext = (content: SiteContent, base: string): SiteContext => ({
  content,
  base: base.endsWith('/') ? base : `${base}/`,
  mediaBase: `${content.apiOrigin ?? ''}/media`,
});
