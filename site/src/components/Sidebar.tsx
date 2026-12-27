import type { SiteContent } from '../../../shared/content.ts';
import { useSite } from './context.ts';
import { Icon, type IconName } from './Icon.tsx';
import { Image, useMedia } from './Media.tsx';

export const cvUrl = (content: SiteContent) =>
  content.hasResume && content.apiOrigin ? `${content.apiOrigin}/resume.pdf` : content.profile.externalCvUrl;

function Portrait() {
  const { content, base } = useSite();
  const { fullName, photo } = content.profile;
  if (useMedia().item(photo)) return <Image id={photo} sizes="176px" class="portrait" eager alt={`Portrait of ${fullName}`} />;
  return <img class="portrait" src={`${base}images/portrait.webp`} width={480} height={600} alt={`Portrait of ${fullName}`} />;
}

export function Sidebar() {
  const { content, base } = useSite();
  const { profile } = content;
  const cv = cvUrl(content);
  const links: [IconName, string, string][] = [
    ['mail', 'Email', profile.email && `mailto:${profile.email}`],
    ['linkedin', 'LinkedIn', profile.linkedinUrl],
    ['github', 'GitHub', profile.githubUrl],
    ['scholar', 'Google Scholar', profile.scholarUrl],
    ['orcid', 'ORCID', profile.orcidUrl],
    ['researchgate', 'ResearchGate', profile.researchgateUrl],
  ];
  return (
    <header class="sidebar">
      <div class="identity">
        <Portrait />
        <div>
          <p class="name"><a href={base}>{profile.fullName}</a></p>
          {profile.title && <p class="role">{profile.title}</p>}
          <p class="affiliation">
            {[profile.academicStatus, profile.department].filter(Boolean).join(', ')}
            {profile.university && <><br />{profile.universityUrl ? <a href={profile.universityUrl}>{profile.university}</a> : profile.university}</>}
          </p>
          {profile.showLocation && profile.location && <p class="place"><Icon name="pin" />{profile.location}</p>}
        </div>
      </div>
      {profile.tagline && <p class="tagline">{profile.tagline}</p>}
      <ul class="social">
        {links.filter(([, , url]) => url).map(([icon, label, url]) => (
          <li key={icon}><a href={url} aria-label={label} title={label} rel={icon === 'mail' ? undefined : 'me noopener'}><Icon name={icon} /></a></li>
        ))}
        {profile.extraLinks.map((link) => (
          <li key={link.url}><a href={link.url} aria-label={link.label} title={link.label} rel="noopener"><Icon name="link" /></a></li>
        ))}
      </ul>
      <div class="tools">
        {cv && <a class="cv" href={cv} rel="noopener"><Icon name="download" />Download CV</a>}
        <button class="theme" type="button" data-theme-toggle aria-label="Use dark theme">
          <Icon name="moon" /><Icon name="sun" />
        </button>
      </div>
    </header>
  );
}
