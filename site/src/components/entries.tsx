import type { ComponentChildren } from 'preact';
import type { Achievement, Education, Experience, News, Post, Project, Publication } from '../../../shared/content.ts';
import { readingMinutes } from '../../../shared/richText.ts';
import { figures } from '../figures.ts';
import { useSite } from './context.ts';
import { formatDate, formatRange } from './format.ts';
import { Icon } from './Icon.tsx';
import { Image, PdfLink, useMedia } from './Media.tsx';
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

function Cover({ item }: { item: Publication }) {
  const { base } = useSite();
  const figure = figures[item.id];
  if (useMedia().item(item.image) || !figure) return <Image id={item.image} sizes="(min-width: 800px) 208px, 90vw" class="cover" />;
  return <img class="cover" src={`${base}images/publications/${figure.file}`} width={figure.width} height={figure.height} alt={figure.alt} loading="lazy" decoding="async" />;
}

export function PublicationEntry({ item }: { item: Publication }) {
  const doiUrl = item.doi && `https://doi.org/${item.doi}`;
  const note = publicationNote(item);
  return (
    <li id={`publication-${item.slug}`} class="publication">
      <div>
        <h3><Linked url={item.paperUrl || doiUrl}>{item.title}</Linked></h3>
        <p class="venue"><strong>{[item.venue, item.date.slice(0, 4)].filter(Boolean).join(', ')}</strong>{note && ` (${note})`}</p>
        {item.authors.length > 0 && <p class="authors"><Authors names={item.authors} /></p>}
        <Meta parts={[item.topic]} />
        <div class="actions">
          <PdfLink id={item.pdf} label="PDF" />
          {item.paperUrl && <a href={item.paperUrl}>Paper</a>}
          {doiUrl && <a href={doiUrl}>DOI</a>}
          {item.links.map((link) => <a key={link.url} href={link.url}>{link.url.startsWith('https://github.com/') && <Icon name="github" />}{link.label}</a>)}
          {item.bibtex && <details><summary>Cite</summary><pre tabIndex={0}>{item.bibtex}</pre></details>}
          {item.abstract && <details><summary>Abstract</summary><p>{item.abstract}</p></details>}
        </div>
      </div>
      <Cover item={item} />
    </li>
  );
}

export const hasProjectPage = (project: Project) => Boolean(project.description || project.images.length);

export function ProjectMeta({ item }: { item: Project }) {
  const { content, base } = useSite();
  const paper = content.publications.find((publication) => publication.id === item.publicationId);
  return (
    <>
      <Meta parts={[item.category, item.state, formatRange(item.startDate, item.endDate, false)]} />
      {item.technologies.length > 0 && <p class="tech">{item.technologies.join(', ')}</p>}
      <div class="actions">
        {item.demoUrl && <a href={item.demoUrl}>Website</a>}
        {item.githubUrl && <a href={item.githubUrl}>Code</a>}
        {paper && <a href={`${base}#publication-${paper.slug}`}>Related paper</a>}
      </div>
    </>
  );
}

export function ProjectEntry({ item }: { item: Project }) {
  const { base, content } = useSite();
  const page = hasProjectPage(item) ? `${base}projects/${item.slug}/` : '';
  return (
    <li id={`project-${item.slug}`} class={`project ${item.featured ? 'featured' : ''} ${content.media[item.thumbnail ?? ''] ? 'illustrated' : ''}`}>
      {content.media[item.thumbnail ?? ''] && <div class="thumbnail"><Image id={item.thumbnail} sizes="(min-width: 800px) 240px, 92vw" /></div>}
      <div>
        <h3><Linked url={page || item.demoUrl || item.githubUrl}>{item.name}</Linked></h3>
        <p>{item.summary}</p>
        <ProjectMeta item={item} />
      </div>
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

export function EducationEntry({ item }: { item: Education }) {
  return (
    <Entry when={formatRange(item.startDate, item.endDate, item.current)}>
      <Image id={item.logo} sizes="40px" class="logo" />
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
