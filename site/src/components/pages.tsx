import type { ComponentChildren } from 'preact';
import type { Achievement, Post, Project, Publication } from '../../../shared/content.ts';
import { newsPages, newsPath } from '../../../shared/seo.ts';
import { achievementCategories } from '../../../shared/schema.ts';
import { readingMinutes } from '../../../shared/richText.ts';
import type { SiteContext } from './context.ts';
import {
  AchievementEntry, EducationEntry, ExperienceEntry, NewsEntry, PostEntry, ProjectEntry, ProjectMeta, PublicationEntry, PublicationFacts,
} from './entries.tsx';
import { formatDate } from './format.ts';
import { Layout } from './Layout.tsx';
import { Icon } from './Icon.tsx';
import { Cover, Image } from './Media.tsx';
import { Breadcrumbs, Profiles } from './Profiles.tsx';
import { RichText } from './RichText.tsx';
import { cvLinks, emailsOf } from './Sidebar.tsx';

const plural: Record<string, string> = {
  Award: 'Awards', Scholarship: 'Scholarships', 'Academic achievement': 'Academic achievements', 'Research recognition': 'Research recognition',
  Certification: 'Certifications', Competition: 'Competitions', 'Professional milestone': 'Professional milestones',
};
const postsOnHome = 5;

function Section({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return <section id={id} aria-labelledby={`${id}-title`}><h2 id={`${id}-title`}>{title}</h2>{children}</section>;
}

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
  const showSkills = settings.showSkills && profile.skills.length > 0;
  return (
    <Layout site={site} current="home">
      <section id="about" aria-labelledby="about-title">
        <h1 id="about-title">About {profile.fullName}</h1>
        <RichText doc={profile.shortBio} class="lead" />
        <RichText doc={profile.longBio} />
        <p class="more"><a href={`${base}about/`}>More about {profile.fullName}</a></p>
      </section>

      {(profile.researchInterests.length > 0 || profile.professionalInterests.length > 0 || showSkills) && (
        <Section id="research" title="Research interests">
          <ul class="interests">
            {profile.researchInterests.map((item) => <li key={item.label}>{item.label}{item.note && <span>{item.note}</span>}</li>)}
          </ul>
          {profile.professionalInterests.length > 0 && <><h3 class="sub">Professional interests</h3><p>{profile.professionalInterests.join(', ')}</p></>}
          {showSkills && (
            <>
              <h3 class="sub">Technical skills</h3>
              <dl class="skills">{profile.skills.map((group) => <div key={group.label}><dt>{group.label}</dt><dd>{group.items.join(', ')}</dd></div>)}</dl>
            </>
          )}
        </Section>
      )}

      {news.length > 0 && (
        <Section id="news" title="News">
          <div class="news-list" role="region" aria-label="Recent news" tabIndex={0}>
            <ul class="entries">{news.slice(0, settings.recentNewsCount || 10).map((item) => <NewsEntry key={item.id} item={item} />)}</ul>
          </div>
          <p class="more"><a class="forward" href={`${base}news/`}>View All News <span aria-hidden="true">→</span></a></p>
        </Section>
      )}

      {content.publications.length > 0 && (
        <Section id="publications" title="Publications">
          <ol class="publications">{content.publications.map((item) => <PublicationEntry key={item.id} item={item} />)}</ol>
          <p class="more"><a href={`${base}publications/`}>Publications by year</a></p>
          <FigureCredit />
        </Section>
      )}

      {content.projects.length > 0 && (
        <Section id="projects" title="Projects">
          <ul class="projects">{[...content.projects].sort((a, b) => Number(b.featured) - Number(a.featured)).map((item) => <ProjectEntry key={item.id} item={item} />)}</ul>
          <p class="more"><a href={`${base}projects/`}>All projects</a></p>
        </Section>
      )}

      {content.experience.length > 0 && (
        <Section id="experience" title="Experience"><ol class="entries">{content.experience.map((item) => <ExperienceEntry key={item.id} item={item} />)}</ol></Section>
      )}
      {content.education.length > 0 && (
        <Section id="education" title="Education"><ol class="entries">{content.education.map((item) => <EducationEntry key={item.id} item={item} />)}</ol></Section>
      )}

      {content.achievements.length > 0 && (
        <Section id="achievements" title="Achievements">
          <Achievements items={content.achievements} />
        </Section>
      )}

      {content.posts.length > 0 && (
        <Section id="blog" title="Blog">
          <ul class="entries">{content.posts.slice(0, postsOnHome).map((item) => <PostEntry key={item.id} item={item} />)}</ul>
          {content.posts.length > postsOnHome && <p class="more"><a href={`${base}blog/`}>All articles</a></p>}
        </Section>
      )}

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

export function ProjectPage({ site, project }: { site: SiteContext; project: Project }) {
  return (
    <Layout site={site} current="projects">
      <article class="article">
        <Breadcrumbs trail={[{ label: 'Home', path: '' }, { label: 'Projects', path: 'projects/' }]} />
        <h1>{project.name}</h1>
        <p class="standfirst">{project.summary}</p>
        <ProjectMeta item={project} />
        <div class="hero"><Cover of={project.id} image={project.thumbnail} sizes="(min-width: 800px) 720px, 92vw" eager /></div>
        <RichText doc={project.description} />
        {project.images.length > 0 && (
          <div class="gallery">{project.images.map((id) => <Image key={id} id={id} sizes="(min-width: 800px) 350px, 45vw" />)}</div>
        )}
      </article>
    </Layout>
  );
}

const HomeCrumb = () => <Breadcrumbs trail={[{ label: 'Home', path: '' }]} />;

export function AboutPage({ site }: { site: SiteContext }) {
  const { content, base } = site;
  const { profile } = content;
  const facts: [string, ComponentChildren][] = [
    ['Name', [profile.fullName, ...profile.alternateNames.length ? [`also written ${profile.alternateNames.join(', ')}`] : []].join('; ')],
    ['Position', [profile.academicStatus, profile.department].filter(Boolean).join(', ')],
    ['University', profile.university],
    ['Interests', profile.researchInterests.map((item) => item.label).join(', ')],
    ['Work', <><a href={`${base}publications/`}>Publications</a>, <a href={`${base}projects/`}>projects</a>{cvLinks(content) && <>, <a href={`${base}cv/`}>CV</a></>}</>],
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
      {content.experience.length > 0 && <Section id="experience" title="Experience"><ol class="entries">{content.experience.map((item) => <ExperienceEntry key={item.id} item={item} />)}</ol></Section>}
      {content.education.length > 0 && <Section id="education" title="Education"><ol class="entries">{content.education.map((item) => <EducationEntry key={item.id} item={item} />)}</ol></Section>}
      {content.achievements.length > 0 && <Section id="achievements" title="Achievements"><Achievements items={content.achievements} /></Section>}
    </Layout>
  );
}

export function PublicationsPage({ site }: { site: SiteContext }) {
  const { publications, profile } = site.content;
  const years = [...new Set(publications.map((item) => item.date.slice(0, 4)))].sort().reverse();
  return (
    <Layout site={site} current="publications">
      <section>
        <HomeCrumb />
        <h1>Publications</h1>
        <p>Papers and preprints by {profile.fullName}, newest year first.{profile.scholarUrl && <> Citation counts are on <a href={profile.scholarUrl}>Google Scholar</a>.</>}</p>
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
      <section>
        <HomeCrumb />
        <h1>Projects</h1>
        <p>Software and research projects by {profile.fullName}. {profile.githubUrl && <>More code is on <a href={profile.githubUrl}>GitHub</a>.</>}</p>
        <ul class="projects spaced">{projects.map((item) => <ProjectEntry heading="h2" key={item.id} item={item} />)}</ul>
      </section>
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
