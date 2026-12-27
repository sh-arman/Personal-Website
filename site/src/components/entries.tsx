import type { ComponentChildren } from 'preact';
import type { Achievement, Education, Experience, LinkItem, News, Post, Project, Publication } from '../../../shared/content.ts';
import { readingMinutes } from '../../../shared/richText.ts';
import { hasProjectPage, publicationPath, venueLine } from '../../../shared/seo.ts';
import { logos } from '../figures.ts';
import { useSite } from './context.ts';
import { formatDate, formatRange } from './format.ts';
import { Icon } from './Icon.tsx';
import { Cover, Image, PdfLink, useMedia } from './Media.tsx';
import { RichText } from './RichText.tsx';

/** One row with the date in the margin. News, jobs and degrees all share it. */
function Entry({ when, children }: { when: string; children: ComponentChildren }) {
  return <li class="entry"><p class="when">{when}</p><div class="what">{children}</div></li>;
}

const Linked = ({ url, children }: { url: string; children: ComponentChildren }) => (url ? <a href={url}>{children}</a> : <>{children}</>);
const Meta = ({ parts }: { parts: (string | false | undefined)[] }) => {
  const shown = parts.filter(Boolean);
  return shown.length ? <p class="meta">{shown.join(' · ')}</p> : null;
};

export function NewsEntry({ item }: { item: News }) {
  return (
    <Entry when={formatDate(item.date)}>
      <p class={item.featured ? 'headline' : undefined}><Linked url={item.url}>{item.title}</Linked></p>
      <RichText doc={item.description} />
      <Image id={item.image} sizes="(min-width: 800px) 420px, 80vw" class="inset" />
    </Entry>
  );
}

function Authors({ names }: { names: string[] }) {
  const { fullName, alternateNames } = useSite().content.profile;
  const own = new Set([fullName, ...alternateNames].map((name) => name.toLowerCase()));
  return <>{names.map((name, i) => [i > 0 && ', ', own.has(name.toLowerCase()) ? <strong>{name}</strong> : name])}</>;
}

/** Says only what the venue does not: that a paper is not published yet, for example. */
function publicationNote({ venue, category, state, featured }: Publication) {
  const notes = [['Preprint', 'Under review'].includes(category) && !venue.includes(category) && category, state !== 'Published' && state, featured && 'Selected paper'];
  return [...new Set(notes.filter(Boolean))].join(', ');
}

const MoreLinks = ({ links }: { links: LinkItem[] }) => (
  <>{links.map(({ label, url }) => <a key={url} href={url}>{url.startsWith('https://github.com/') && <Icon name="github" />}{label}</a>)}</>
);

/** Venue, authors and links. The list and the paper's own page share it; `children` adds more buttons. */
export function PublicationFacts({ item, children }: { item: Publication; children?: ComponentChildren }) {
  const note = publicationNote(item);
  return (
    <>
      <p class="venue"><strong>{venueLine(item)}</strong>{note && ` (${note})`}</p>
      {item.authors.length > 0 && <p class="authors"><Authors names={item.authors} /></p>}
      <Meta parts={[item.topic]} />
      <div class="actions">
        <PdfLink id={item.pdf} label="PDF" />
        {item.paperUrl && <a href={item.paperUrl}>Paper</a>}
        {item.doi && <a href={`https://doi.org/${item.doi}`}>DOI</a>}
        <MoreLinks links={item.links} />
        {children}
      </div>
    </>
  );
}

export function PublicationEntry({ item }: { item: Publication }) {
  return (
    <li id={`publication-${item.slug}`} class="publication">
      <div>
        <h3><a href={useSite().base + publicationPath(item)}>{item.title}</a></h3>
        <PublicationFacts item={item}>
          {item.bibtex && <details><summary>Cite</summary><pre tabIndex={0}>{item.bibtex}</pre></details>}
          {item.abstract && <details><summary>Abstract</summary><p>{item.abstract}</p></details>}
        </PublicationFacts>
      </div>
      <Cover of={item.id} image={item.image} sizes="(min-width: 800px) 208px, 90vw" />
    </li>
  );
}

export function ProjectMeta({ item }: { item: Project }) {
  const { content, base } = useSite();
  const paper = content.publications.find((publication) => publication.id === item.publicationId);
  return (
    <>
      <Meta parts={[item.category, item.state, formatRange(item.startDate, item.endDate, false)]} />
      {item.technologies.length > 0 && <p class="tech">{item.technologies.join(', ')}</p>}
      <div class="actions">
        {item.demoUrl && <a href={item.demoUrl}>Website</a>}
        {item.githubUrl && <a href={item.githubUrl}><Icon name="github" />Code</a>}
        <MoreLinks links={item.links} />
        {paper && <a href={base + publicationPath(paper)}>Related paper</a>}
      </div>
    </>
  );
}

export function ProjectEntry({ item, heading: Heading = 'h3' }: { item: Project; heading?: 'h2' | 'h3' }) {
  const { base } = useSite();
  const page = hasProjectPage(item) ? `${base}projects/${item.slug}/` : '';
  return (
    <li id={`project-${item.slug}`} class="project">
      <div>
        <Heading><Linked url={page || item.demoUrl || item.githubUrl}>{item.name}</Linked></Heading>
        <p>{item.summary}</p>
        <ProjectMeta item={item} />
      </div>
      <Cover of={item.id} image={item.thumbnail} sizes="(min-width: 800px) 304px, 92vw" />
    </li>
  );
}

export function ExperienceEntry({ item }: { item: Experience }) {
  return (
    <Entry when={item.dateLabel || formatRange(item.startDate, item.endDate, item.current)}>
      <Image id={item.logo} sizes="40px" class="logo" />
      <h3>{item.title}</h3>
      <p class="venue"><Linked url={item.organizationUrl}>{item.organization}</Linked></p>
      <Meta parts={[item.employmentType, item.location]} />
      <RichText doc={item.description} />
      {item.responsibilities.length > 0 && <ul class="points">{item.responsibilities.map((point) => <li key={point}>{point}</li>)}</ul>}
      {item.technologies.length > 0 && <p class="tech">{item.technologies.join(', ')}</p>}
    </Entry>
  );
}

/** The institution's logo from the dashboard, or the one that comes with the site. */
function InstitutionLogo({ item }: { item: Education }) {
  const { base } = useSite();
  const file = logos[item.institution];
  if (useMedia().item(item.logo) || !file) return <Image id={item.logo} sizes="56px" class="logo" />;
  return <img class="logo" src={`${base}images/logos/${file}`} width={192} height={192} alt={`${item.institution} logo`} loading="lazy" decoding="async" />;
}

export function EducationEntry({ item }: { item: Education }) {
  return (
    <Entry when={formatRange(item.startDate, item.endDate, item.current)}>
      <InstitutionLogo item={item} />
      <h3>{item.degree}</h3>
      <p class="venue">
        {item.department && `${item.department}, `}<Linked url={item.institutionUrl}>{item.institution}</Linked>
      </p>
      <Meta parts={[item.location]} />
      <RichText doc={item.description} />
      {item.details.length > 0 && <ul class="points">{item.details.map((point) => <li key={point}>{point}</li>)}</ul>}
    </Entry>
  );
}

export function AchievementEntry({ item }: { item: Achievement }) {
  return (
    <li class="achievement">
      <p><Linked url={item.url}>{item.title}</Linked></p>
      <Meta parts={[item.issuer, formatDate(item.date)]} />
      <RichText doc={item.description} />
      <Image id={item.image} sizes="(min-width: 800px) 420px, 80vw" class="inset" />
    </li>
  );
}

export function PostEntry({ item }: { item: Post }) {
  return (
    <Entry when={formatDate(item.date)}>
      <h3><a href={`${useSite().base}blog/${item.slug}/`}>{item.title}</a></h3>
      {item.excerpt && <p>{item.excerpt}</p>}
      <Meta parts={[item.category, `${readingMinutes(item.body)} min read`]} />
    </Entry>
  );
}
