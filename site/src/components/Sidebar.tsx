import type { Profile, SiteContent } from '../../../shared/content.ts';
import { useSite } from './context.ts';
import { Icon, type IconName } from './Icon.tsx';
import { Image, Logo, useMedia } from './Media.tsx';

/** Addresses for reading the CV inside a page and for saving it. A Google Drive link becomes Drive's own viewer. */
export function cvLinks({ hasResume, apiOrigin, profile }: SiteContent) {
  const url = hasResume && apiOrigin ? `${apiOrigin}/resume.pdf` : profile.externalCvUrl;
  if (!url) return null;
  if (url.startsWith(`${apiOrigin}/`)) return { view: url, download: `${url}?download` };
  const driveId = new URL(url).hostname === 'drive.google.com' && /(?:\/d\/|[?&]id=)([\w-]+)/.exec(url)?.[1];
  return driveId
    ? { view: `https://drive.google.com/file/d/${driveId}/preview`, download: `https://drive.google.com/uc?export=download&id=${driveId}` }
    : { view: url, download: url };
}

export const emailsOf = ({ email, personalEmail }: Profile) => [email, personalEmail].filter(Boolean);

function Portrait() {
  const { content, base } = useSite();
  const { fullName, photo } = content.profile;
  if (useMedia().item(photo)) return <Image id={photo} sizes="176px" class="portrait" eager alt={`Portrait of ${fullName}`} />;
  return <img class="portrait" src={`${base}images/shajedul-hasan-arman.webp`} srcset={`${base}images/shajedul-hasan-arman-352.webp 352w, ${base}images/shajedul-hasan-arman.webp 480w`} sizes="(max-width: 48rem) 88px, 176px" width={480} height={480} alt={`Portrait of ${fullName}`} />;
}

/** `brief` shortens the profile on phones, so that the page itself starts sooner. */
export function Sidebar({ brief }: { brief: boolean }) {
  const { content, base } = useSite();
  const { profile } = content;
  const Name = brief ? 'p' : 'h1';
  const links: [IconName, string, string][] = [
    ['linkedin', 'LinkedIn', profile.linkedinUrl],
    ['github', 'GitHub', profile.githubUrl],
    ['scholar', 'Google Scholar', profile.scholarUrl],
    ['orcid', 'ORCID', profile.orcidUrl],
    ['researchgate', 'ResearchGate', profile.researchgateUrl],
  ];
  return (
    <header class={brief ? 'sidebar brief' : 'sidebar'}>
      <div class="identity">
        <Portrait />
        <div>
          <Name class="name"><a href={base}>{profile.fullName}</a></Name>
          {profile.title && <p class="role">{profile.title}</p>}
          <div class="affiliation">
            <Logo of={profile.university} eager />
            <p>
              {[profile.academicStatus, profile.department].filter(Boolean).join(', ')}
              {profile.university && <><br />{profile.universityUrl ? <a href={profile.universityUrl}>{profile.university}</a> : profile.university}</>}
            </p>
          </div>
          {profile.showLocation && profile.location && <p class="place"><Icon name="pin" />{profile.location}</p>}
          {emailsOf(profile).map((email) => <p key={email} class="place"><Icon name="mail" /><a href={`mailto:${email}`}>{email}</a></p>)}
        </div>
      </div>
      {profile.tagline && <p class="tagline">{profile.tagline}</p>}
      <ul class="social">
        {links.filter(([, , url]) => url).map(([icon, label, url]) => (
          <li key={icon}><a href={url} aria-label={label} title={label} rel="me noopener"><Icon name={icon} /></a></li>
        ))}
        {profile.extraLinks.map((link) => (
          <li key={link.url}><a href={link.url} aria-label={link.label} title={link.label} rel="noopener"><Icon name="link" /></a></li>
        ))}
      </ul>
      <div class="tools">
        {cvLinks(content) && <a class="button" href={`${base}cv/`}><Icon name="file" />CV</a>}
        <button class="theme" type="button" data-theme-toggle aria-label="Use dark theme">
          <Icon name="moon" /><Icon name="sun" />
        </button>
      </div>
    </header>
  );
}
