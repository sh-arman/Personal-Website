import type { ComponentChildren } from 'preact';
import type { News, Post, Project, SiteContent } from '../../../shared/content.ts';
import { achievementCategories } from '../../../shared/schema.ts';
import { readingMinutes } from '../../../shared/richText.ts';
import type { SiteContext } from './context.ts';
import {
  AchievementEntry, EducationEntry, ExperienceEntry, NewsEntry, PostEntry, ProjectEntry, ProjectMeta, PublicationEntry,
} from './entries.tsx';
import { formatDate } from './format.ts';
import { Layout } from './Layout.tsx';
import { Icon } from './Icon.tsx';
import { Cover, Image } from './Media.tsx';
import { RichText } from './RichText.tsx';
import { cvLinks, emailsOf } from './Sidebar.tsx';

const plural: Record<string, string> = {
  Award: 'Awards', Scholarship: 'Scholarships', 'Academic achievement': 'Academic achievements', 'Research recognition': 'Research recognition',
  Certification: 'Certifications', Competition: 'Competitions', 'Professional milestone': 'Professional milestones',
};
const postsOnHome = 5;

/** The published news, newest first, split into the pages of the archive. */
export function newsPages({ news, settings }: SiteContent): News[][] {
  const size = settings.newsPageSize || 10;
  return Array.from({ length: Math.ceil(news.length / size) }, (_, i) => news.slice(i * size, (i + 1) * size));
}

function Section({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return <section id={id} aria-labelledby={`${id}-title`}><h2 id={`${id}-title`}>{title}</h2>{children}</section>;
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
        <h1 id="about-title"><span class="visually-hidden">{profile.fullName}: </span>About</h1>
        <RichText doc={profile.shortBio} class="lead" />
        <RichText doc={profile.longBio} />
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
          <p class="credit">
            Figures are from the papers, resized, under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> (3D U-Net paper: <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>).
          </p>
        </Section>
      )}

      {content.projects.length > 0 && (
        <Section id="projects" title="Projects">
          <ul class="projects">{[...content.projects].sort((a, b) => Number(b.featured) - Number(a.featured)).map((item) => <ProjectEntry key={item.id} item={item} />)}</ul>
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
          {achievementCategories.map((category) => {
            const items = content.achievements.filter((item) => item.category === category);
            return items.length > 0 && (
              <div key={category} class="achievement-group">
                <h3>{items.length > 1 ? plural[category] : category}</h3>
                <ul>{items.map((item) => <AchievementEntry key={item.id} item={item} />)}</ul>
              </div>
            );
          })}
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
        <Pagination page={page} count={pages.length} href={(n) => `${site.base}news/${n > 1 ? `${n}/` : ''}`} />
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
        <p class="back"><a href={`${site.base}blog/`}>Blog</a></p>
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
    <Layout site={site}>
      <article class="article">
        <p class="back"><a href={`${site.base}#projects`}>Projects</a></p>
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
