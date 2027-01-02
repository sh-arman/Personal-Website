import { Fragment, type ComponentChildren } from 'preact';
import type { Achievement, Experience, Post, Profile, Project, Publication } from '../../../shared/content.ts';
import { stills } from '../../../shared/content.ts';
import { listOf, newsPages, newsPath, otherNames } from '../../../shared/seo.ts';
import { achievementCategories, projectCategories, publicationCategories } from '../../../shared/schema.ts';
import { readingMinutes } from '../../../shared/richText.ts';
import type { SiteContext } from './context.ts';
import {
  AchievementEntry, EducationEntry, ExperienceEntry, NewsEntry, PostEntry, ProjectCard, ProjectEntry, ProjectLinks, PublicationEntry, PublicationFacts,
} from './entries.tsx';
import { formatDate, formatRange } from './format.ts';
import { Layout } from './Layout.tsx';
import { Icon } from './Icon.tsx';
import { Cover, Image, useMedia } from './Media.tsx';
import { Breadcrumbs, Profiles } from './Profiles.tsx';
import { RichText } from './RichText.tsx';
import { cvLinks, emailsOf } from './Sidebar.tsx';

const plural: Record<string, string> = {
  Award: 'Awards', Scholarship: 'Scholarships', 'Academic achievement': 'Academic achievements', 'Research recognition': 'Research recognition',
  Certification: 'Certifications', Competition: 'Competitions', 'Professional milestone': 'Professional milestones',
};
const onHome = { publications: 4, projects: 3, experience: 3, posts: 5 };
const featuredFirst = <T extends { featured: boolean }>(items: T[]) => [...items].sort((a, b) => Number(b.featured) - Number(a.featured));

function Section({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return <section id={id} aria-labelledby={`${id}-title`}><h2 id={`${id}-title`}>{title}</h2>{children}</section>;
}

const ViewAll = ({ href, children }: { href: string; children: string }) => <p class="more"><a class="forward" href={href}>{children} <span aria-hidden="true">→</span></a></p>;

const Skills = ({ groups }: { groups: Profile['skills'] }) => <dl class="skills">{groups.map((group) => <div key={group.label}><dt>{group.label}</dt><dd>{group.items.join(', ')}</dd></div>)}</dl>;

const FigureCredit = () => (
  <p class="credit">
    Figures and abstracts are from the papers, under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> (3D U-Net paper: <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>). Figures are resized.
  </p>
);

function Achievements({ items: all }: { items: Achievement[] }) {
  return (
    <>
      {achievementCategories.map((category) => {
        const items = all.filter((item) => item.category === category);
        return items.length > 0 && (
          <div key={category} class="achievement-group">
            <h3>{items.length > 1 ? plural[category] : category}</h3>
            <ul>{items.map((item) => <AchievementEntry key={item.id} item={item} />)}</ul>
          </div>
        );
      })}
    </>
  );
}

function ContactForm({ apiOrigin }: { apiOrigin: string }) {
  return (
    <form class="contact-form" method="post" action={`${apiOrigin}/api/contact`} data-contact>
      <div class="pair">
        <label>Name<input name="name" required maxLength={120} autoComplete="name" /></label>
        <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      </div>
      <label>Subject<input name="subject" required maxLength={200} /></label>
      <label>Message<textarea name="message" required minLength={10} maxLength={5000} rows={6} /></label>
      <label class="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <button type="submit">Send message</button>
      <p class="form-status" role="status" data-status />
    </form>
  );
}

export function HomePage({ site }: { site: SiteContext }) {
  const { content, base } = site;
  const { profile, settings, news } = content;
  const more = [settings.showSkills && profile.skills.length > 0 && 'Skills', content.achievements.length > 0 && 'Achievements', settings.showReferences && profile.referees.length > 0 && 'References'].filter((part) => part !== false);
  return (
    <Layout site={site} current="home">
      <section id="about" aria-label="Introduction">
        <RichText doc={profile.shortBio} class="lead" />
        <RichText doc={profile.longBio} />
      </section>

      {profile.researchInterests.length > 0 && (
        <Section id="research" title="Research interests">
          <ul class="interests">
            {profile.researchInterests.map((item) => <li key={item.label}>{item.label}{item.note && <span>{item.note}</span>}</li>)}
          </ul>
        </Section>
      )}

      {news.length > 0 && (
        <Section id="news" title="News">
          <div class="news-list" role="region" aria-label="Recent news" tabIndex={0}>
            <ul class="entries">{news.slice(0, settings.recentNewsCount || 10).map((item) => <NewsEntry key={item.id} item={item} />)}</ul>
          </div>
          <ViewAll href={`${base}news/`}>View All News</ViewAll>
        </Section>
      )}

      {content.publications.length > 0 && (
        <Section id="publications" title="Selected publications">
          <ol class="publications">{featuredFirst(content.publications).slice(0, onHome.publications).map((item) => <PublicationEntry key={item.id} item={item} />)}</ol>
          <ViewAll href={`${base}publications/`}>View All Publications</ViewAll>
          <FigureCredit />
        </Section>
      )}

      {content.projects.length > 0 && (
        <Section id="projects" title="Featured projects">
          <ul class="projects">{featuredFirst(content.projects).slice(0, onHome.projects).map((item) => <ProjectEntry key={item.id} item={item} />)}</ul>
          <ViewAll href={`${base}projects/`}>View All Projects</ViewAll>
        </Section>
      )}

      {content.experience.length > 0 && (
        <Section id="experience" title="Experience">
          <ol class="entries">{content.experience.slice(0, onHome.experience).map((item) => <ExperienceEntry key={item.id} item={item} brief />)}</ol>
          <ViewAll href={`${base}experience/`}>View All Experience</ViewAll>
        </Section>
      )}
      {content.education.length > 0 && (
        <Section id="education" title="Education">
          <ol class="entries">{content.education.map((item) => <EducationEntry key={item.id} item={item} />)}</ol>
          {more.length > 0 && <ViewAll href={`${base}about/`}>{`View ${listOf(more)}`}</ViewAll>}
        </Section>
      )}

      {content.posts.length > 0 && (
        <Section id="blog" title="Blog">
          <ul class="entries">{content.posts.slice(0, onHome.posts).map((item) => <PostEntry key={item.id} item={item} />)}</ul>
          {content.posts.length > onHome.posts && <ViewAll href={`${base}blog/`}>View All Articles</ViewAll>}
        </Section>
      )}

      <Section id="contact" title="Contact">
        <RichText doc={profile.contactIntro} />
        {emailsOf(profile).length > 0 && <ul class="more">{emailsOf(profile).map((email) => <li key={email}><a href={`mailto:${email}`}>{email}</a></li>)}</ul>}
        {settings.showContactForm && content.apiOrigin && <ContactForm apiOrigin={content.apiOrigin} />}
      </Section>
    </Layout>
  );
}

function Pagination({ page, count, href }: { page: number; count: number; href: (page: number) => string }) {
  if (count < 2) return null;
  const near = Array.from({ length: count }, (_, i) => i + 1).filter((n) => n === 1 || n === count || Math.abs(n - page) < 2);
  return (
    <nav class="pagination" aria-label="News pages">
      {page > 1 && <a href={href(page - 1)} rel="prev">Previous</a>}
      <ol>
        {near.map((n, i) => (
          <li key={n}>
            {i > 0 && n - near[i - 1]! > 1 && <span aria-hidden="true">…</span>}
            <a href={href(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}>{n}</a>
          </li>
        ))}
      </ol>
      {page < count && <a href={href(page + 1)} rel="next">Next</a>}
    </nav>
  );
}

export function NewsPage({ site, page }: { site: SiteContext; page: number }) {
  const pages = newsPages(site.content);
  return (
    <Layout site={site} current="news">
      <section class="news-archive">
        <h1>News</h1>
        <p class="meta" role="status" data-news-status>{site.content.news.length} entries, newest first{pages.length > 1 && ` · Page ${page} of ${pages.length}`}</p>
        <ul class="entries">{pages[page - 1]!.map((item) => <NewsEntry key={item.id} item={item} anchor />)}</ul>
        <Pagination page={page} count={pages.length} href={(n) => site.base + newsPath(n)} />
      </section>
    </Layout>
  );
}

export function BlogPage({ site }: { site: SiteContext }) {
  return (
    <Layout site={site} current="blog">
      <section>
        <h1>Blog</h1>
        <ul class="entries">{site.content.posts.map((item) => <PostEntry key={item.id} item={item} />)}</ul>
      </section>
    </Layout>
  );
}

export function PostPage({ site, post }: { site: SiteContext; post: Post }) {
  return (
    <Layout site={site} current="blog">
      <article class="article">
        <Breadcrumbs trail={[{ label: 'Home', path: '' }, { label: 'Blog', path: 'blog/' }]} />
        <h1>{post.title}</h1>
        <p class="meta">
          {post.date && <time dateTime={post.date}>{formatDate(post.date)}</time>}
          {post.category && ` · ${post.category}`} · {readingMinutes(post.body)} min read
        </p>
        <Image id={post.cover} sizes="(min-width: 800px) 720px, 92vw" class="hero" eager />
        <RichText doc={post.body} />
        {post.tags.length > 0 && <p class="meta tags">Tags: {post.tags.join(', ')}</p>}
      </article>
    </Layout>
  );
}

/** Each picture opens in full. */
function Gallery({ ids }: { ids: string[] }) {
  const media = useMedia();
  return (
    <ul class="gallery">
      {ids.map((id) => {
        const item = media.item(id);
        const largest = item && stills(item).at(-1);
        return largest && (
          <li key={id}>
            <figure>
              <a href={media.url(id, largest.name)} aria-label={`Open in full: ${item.alt || item.filename}`}><Image id={id} sizes="(min-width: 800px) 350px, 92vw" /></a>
              {item.caption && <figcaption>{item.caption}</figcaption>}
            </figure>
          </li>
        );
      })}
    </ul>
  );
}

export function ProjectPage({ site, project }: { site: SiteContext; project: Project }) {
  const papers = site.content.publications.filter((item) => item.id === project.publicationId);
  const facts = [
    ['Category', project.category], ['Status', project.state], ['Dates', formatRange(project.startDate, project.endDate, false)], ['Technologies', project.technologies.join(', ')],
  ] as const;
  const parts = [['Overview', project.description], ['Problem and motivation', project.problem], ['Implementation', project.implementation]] as const;
  return (
    <Layout site={site} current="projects">
      <article class="article project-page">
        <Breadcrumbs trail={[{ label: 'Home', path: '' }, { label: 'Projects', path: 'projects/' }]} />
        <h1>{project.name}</h1>
        <p class="standfirst">{project.summary}</p>
        <ProjectLinks item={project} />
        <div class="hero" data-morph={`project-${project.slug}`}><Cover of={project.id} image={project.thumbnail} sizes="(min-width: 800px) 720px, 92vw" eager /></div>
        <dl class="skills facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {parts.map(([title, doc]) => doc && <Fragment key={title}><h2>{title}</h2><RichText doc={doc} /></Fragment>)}
        {project.images.length > 0 && <><h2>Screenshots</h2><Gallery ids={project.images} /></>}
        {papers.length > 0 && <><h2>Related publication</h2><ol class="publications">{papers.map((item) => <PublicationEntry key={item.id} item={item} />)}</ol></>}
        <ViewAll href={`${site.base}projects/`}>View All Projects</ViewAll>
      </article>
    </Layout>
  );
}

const HomeCrumb = () => <Breadcrumbs trail={[{ label: 'Home', path: '' }]} />;

export function AboutPage({ site }: { site: SiteContext }) {
  const { content, base } = site;
  const { profile, settings } = content;
  const others = otherNames(profile);
  const facts: [string, ComponentChildren][] = [
    ['Name', [profile.fullName, ...others.length ? [`also written ${others.join(', ')}`] : []].join('; ')],
    ['Position', [profile.academicStatus, profile.department].filter(Boolean).join(', ')],
    ['University', profile.university],
    ['Interests', profile.researchInterests.map((item) => item.label).join(', ')],
    ['Work', <><a href={`${base}publications/`}>Publications</a>, <a href={`${base}projects/`}>projects</a>, <a href={`${base}experience/`}>experience</a>{cvLinks(content) && <>, <a href={`${base}cv/`}>CV</a></>}</>],
    ['Profiles', <Profiles />],
    ['Email', emailsOf(profile).map((email, i) => <>{i > 0 && ', '}<a href={`mailto:${email}`}>{email}</a></>)],
  ];
  return (
    <Layout site={site} current="about">
      <section>
        <HomeCrumb />
        <h1>About {profile.fullName}</h1>
        <RichText doc={profile.shortBio} class="lead" />
        <RichText doc={profile.longBio} />
        <dl class="skills facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      {profile.professionalInterests.length > 0 && <Section id="interests" title="Professional interests"><p>{profile.professionalInterests.join(', ')}</p></Section>}
      {settings.showSkills && profile.skills.length > 0 && <Section id="skills" title="Technical skills"><Skills groups={profile.skills} /></Section>}
      {content.experience.length > 0 && (
        <Section id="experience" title="Experience">
          <ol class="entries">{content.experience.map((item) => <ExperienceEntry key={item.id} item={item} brief />)}</ol>
          <ViewAll href={`${base}experience/`}>View All Experience</ViewAll>
        </Section>
      )}
      {content.education.length > 0 && <Section id="education" title="Education"><ol class="entries">{content.education.map((item) => <EducationEntry key={item.id} item={item} />)}</ol></Section>}
      {content.achievements.length > 0 && <Section id="achievements" title="Achievements"><Achievements items={content.achievements} /></Section>}
      {settings.showReferences && profile.referees.length > 0 && (
        <Section id="references" title="References">
          <ul class="referees">
            {profile.referees.map((person) => (
              <li key={person.name}>
                <p class="headline">{person.url ? <a href={person.url}>{person.name}</a> : person.name}</p>
                <p>{person.role}</p>
                {person.email && <p><a href={`mailto:${person.email}`}>{person.email}</a></p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Layout>
  );
}

/** Works on the list that follows. Without JavaScript it stays hidden and the page shows everything. */
function Filters({ noun, types, years = [], hint }: { noun: string; types: string[]; years?: string[]; hint: string }) {
  return (
    <form class="filters" role="search" data-filters data-noun={noun}>
      <label class="search"><span class="visually-hidden">Search {noun}</span><input type="search" name="q" placeholder={hint} autoComplete="off" /></label>
      {years.length > 1 && <label><span class="visually-hidden">Year</span><select name="year"><option value="">All years</option>{years.map((year) => <option key={year}>{year}</option>)}</select></label>}
      {types.length > 1 && (
        <fieldset>
          <legend class="visually-hidden">Category</legend>
          {['', ...types].map((type) => <label key={type}><input type="radio" name="type" value={type} checked={!type} />{type || 'All'}</label>)}
        </fieldset>
      )}
      <p class="meta"><span role="status" data-count /> <button type="reset" hidden>Clear filters</button></p>
    </form>
  );
}

const usedTypes = (options: string[], items: { category: string }[]) => options.filter((option) => items.some((item) => item.category === option));

export function PublicationsPage({ site }: { site: SiteContext }) {
  const { publications, profile } = site.content;
  const years = [...new Set(publications.map((item) => item.date.slice(0, 4)))].sort().reverse();
  return (
    <Layout site={site} current="publications">
      <section>
        <HomeCrumb />
        <h1>Publications</h1>
        <p>Papers and preprints by {profile.fullName}, newest year first.{profile.scholarUrl && <> Citation counts are on <a href={profile.scholarUrl}>Google Scholar</a>.</>}</p>
        <Filters noun="publications" types={usedTypes(publicationCategories, publications)} years={years} hint="Search title, author or keyword" />
      </section>
      {years.map((year) => (
        <Section key={year} id={`year-${year}`} title={year}>
          <ol class="publications">{publications.filter((item) => item.date.startsWith(year)).map((item) => <PublicationEntry key={item.id} item={item} />)}</ol>
        </Section>
      ))}
      <FigureCredit />
    </Layout>
  );
}

export function PublicationPage({ site, item }: { site: SiteContext; item: Publication }) {
  const { base, content } = site;
  const projects = content.projects.filter((project) => project.publicationId === item.id);
  const news = content.news.filter(({ url }) => url && [item.paperUrl, item.doi && `https://doi.org/${item.doi}`].includes(url));
  return (
    <Layout site={site} current="publications">
      <article class="article publication-page">
        <Breadcrumbs trail={[{ label: 'Home', path: '' }, { label: 'Publications', path: 'publications/' }]} />
        <h1>{item.title}</h1>
        <PublicationFacts item={item} />
        <div class="hero"><Cover of={item.id} image={item.image} sizes="(min-width: 800px) 720px, 92vw" eager /></div>
        {item.abstract && <><h2>Abstract</h2><p>{item.abstract}</p></>}
        {item.bibtex && <><h2>Citation</h2><pre tabIndex={0}>{item.bibtex}</pre></>}
        {projects.length > 0 && <><h2>Related projects</h2><ul class="projects">{projects.map((project) => <ProjectEntry key={project.id} item={project} />)}</ul></>}
        {news.length > 0 && <><h2>News</h2><ul class="entries">{news.map((entry) => <NewsEntry key={entry.id} item={entry} />)}</ul></>}
        <p class="more"><a href={`${base}publications/`}>All publications by {content.profile.fullName}</a></p>
      </article>
    </Layout>
  );
}

export function ProjectsPage({ site }: { site: SiteContext }) {
  const { projects, profile } = site.content;
  return (
    <Layout site={site} current="projects">
      <section class="wide">
        <HomeCrumb />
        <h1>Projects</h1>
        <p>Software and research projects by {profile.fullName}. {profile.githubUrl && <>More code is on <a href={profile.githubUrl}>GitHub</a>.</>}</p>
        <Filters noun="projects" types={usedTypes(projectCategories, projects)} hint="Search name, technology or keyword" />
        <ul class="project-grid">{featuredFirst(projects).map((item) => <ProjectCard key={item.id} item={item} />)}</ul>
      </section>
    </Layout>
  );
}

export function ExperiencePage({ site }: { site: SiteContext }) {
  const { experience, education, profile } = site.content;
  const universities = new Set([profile.university, ...education.map((item) => item.institution)]);
  const isAcademic = (item: Experience) => item.employmentType === 'Assistantship' || universities.has(item.organization);
  const groups: [string, string, Experience[]][] = [
    ['academic', 'Academic appointments', experience.filter(isAcademic)],
    ['industry', 'Industry experience', experience.filter((item) => !isAcademic(item))],
  ];
  return (
    <Layout site={site} current="experience">
      <section>
        <HomeCrumb />
        <h1>Experience</h1>
        <p>Positions held by {profile.fullName}, newest first.{cvLinks(site.content) && <> The full record is in the <a href={`${site.base}cv/`}>CV</a>.</>}</p>
      </section>
      {groups.map(([id, title, items]) => items.length > 0 && (
        <Section key={id} id={id} title={title}><ol class="entries timeline">{items.map((item) => <ExperienceEntry key={item.id} item={item} />)}</ol></Section>
      ))}
    </Layout>
  );
}

export function CvPage({ site }: { site: SiteContext }) {
  const { fullName } = site.content.profile;
  const cv = cvLinks(site.content)!;
  return (
    <Layout site={site} current="cv">
      <section class="cv">
        <h1>Curriculum vitae</h1>
        <p class="tools">
          <a class="button" href={cv.download} rel="noopener"><Icon name="download" />Download PDF</a>
          <a href={cv.view} target="_blank" rel="noopener">Open in a new tab</a>
        </p>
        <iframe src={cv.view} title={`CV of ${fullName}`} />
      </section>
    </Layout>
  );
}

export function NotFoundPage({ site }: { site: SiteContext }) {
  return (
    <Layout site={site}>
      <section><h1>Page not found</h1><p>This page does not exist or has moved. <a href={site.base}>Go to the home page</a>.</p></section>
    </Layout>
  );
}
