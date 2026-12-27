import raw from '#content';
import type { SiteContent } from '../../shared/content.ts';
import { siteContext } from './components/context.ts';

export const content = raw as SiteContent;
export const site = siteContext(content, import.meta.env.BASE_URL);
