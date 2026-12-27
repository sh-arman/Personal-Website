import type { Profile } from '../../../shared/content.ts';
import { useSite } from './context.ts';

/** Every profile that belongs to the same person, in one order. Also the `sameAs` list for search engines. */
export const profileLinks = (profile: Profile) => ([
  ['Google Scholar', profile.scholarUrl], ['ORCID', profile.orcidUrl], ['ResearchGate', profile.researchgateUrl],
  ['LinkedIn', profile.linkedinUrl], ['GitHub', profile.githubUrl],
] as const).filter(([, url]) => url);

export function Profiles() {
  const { profile } = useSite().content;
  const others = profile.extraLinks.map(({ label, url }) => [label, url] as const);
  return <ul class="profiles">{[...profileLinks(profile), ...others].map(([label, url]) => <li key={url}><a href={url} rel="me noopener">{label}</a></li>)}</ul>;
}

export interface Crumb { label: string; path: string }

export function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  const { base } = useSite();
  return <nav class="back" aria-label="Breadcrumb"><ol>{trail.map(({ label, path }) => <li key={path}><a href={base + path}>{label}</a></li>)}</ol></nav>;
}
