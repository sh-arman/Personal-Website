import type { SiteContent } from '../../shared/content.ts';
import { hasProjectPage, otherNames, publicationPath, type PageInfo } from '../../shared/seo.ts';
import { richTextToPlain } from '../../shared/richText.ts';
import { cvLinks, emailsOf } from './components/Sidebar.tsx';
import { profileLinks } from './components/Profiles.tsx';

type Data = Record<string, unknown>;
const omitEmpty = (object: Data) => Object.fromEntries(Object.entries(object).filter(([, value]) => value && !(Array.isArray(value) && !value.length)));

/** Says only what the page itself shows. `home` is the full address of the home page and `image` that of the page's picture. */
export function structuredData(content: SiteContent, page: PageInfo, home: string, image: string, portrait: string): Data {
  const { profile, settings, publications, projects, posts, education, experience } = content;
  const url = home + page.path;
  const personId = `${home}#person`;
  const me = { '@type': 'Person', '@id': personId, name: profile.fullName, url: home };
  const place = (name: string, address: string) => omitEmpty({ '@type': 'CollegeOrUniversity', name, url: address });
  const own = new Set([profile.fullName, ...profile.alternateNames].map((name) => name.toLowerCase()));
  const listOf = (paths: [string, string][]) => ({
    '@type': 'ItemList', numberOfItems: paths.length,
    itemListElement: paths.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, url: home + path })),
  });
  const about = (type: string, extra: Data = {}) => omitEmpty({
    '@type': type, '@id': `${url}#page`, url, name: page.title, description: page.description, inLanguage: 'en', dateModified: page.updated, isPartOf: { '@id': `${home}#website` }, ...extra,
  });
  const person = omitEmpty({
    ...me, alternateName: otherNames(profile), image: portrait, description: settings.seoDescription || richTextToPlain(profile.shortBio),
    email: emailsOf(profile).map((email) => `mailto:${email}`),
    jobTitle: [...new Set([[profile.academicStatus, profile.department].filter(Boolean).join(', '), ...experience.filter((item) => item.current).map((item) => item.title)])].filter(Boolean),
    affiliation: profile.university && place(profile.university, profile.universityUrl),
    alumniOf: education.filter((item) => !item.current).map((item) => place(item.institution, item.institutionUrl)),
    knowsAbout: profile.researchInterests.map((item) => item.label),
    sameAs: profileLinks(profile).map(([, address]) => address),
  });
  const website = omitEmpty({ '@type': 'WebSite', '@id': `${home}#website`, url: home, name: profile.fullName, alternateName: settings.siteTitle, inLanguage: 'en', publisher: { '@id': personId } });

  const [section, slug] = page.path.split('/');
  const paper = slug && section === 'publications' ? publications.find((item) => item.slug === slug) : undefined;
  const project = slug && section === 'projects' ? projects.find((item) => item.slug === slug) : undefined;
  const post = slug && section === 'blog' ? posts.find((item) => item.slug === slug) : undefined;
  let main: Data[];
  if (!page.path) main = [about('ProfilePage', { mainEntity: { '@id': personId } }), person, website];
  else if (section === 'about') main = [about('AboutPage', { mainEntity: { '@id': personId } }), person];
  else if (paper) {
    main = [omitEmpty({
      '@type': 'ScholarlyArticle', '@id': `${url}#article`, url, mainEntityOfPage: url, name: paper.title, headline: paper.title, abstract: paper.abstract, image, datePublished: paper.date,
      author: paper.authors.map((name) => (own.has(name.toLowerCase()) ? me : { '@type': 'Person', name })),
      isPartOf: paper.venue && { '@type': paper.category === 'Journal article' ? 'Periodical' : 'CreativeWork', name: paper.venue },
      identifier: paper.doi && { '@type': 'PropertyValue', propertyID: 'DOI', value: paper.doi },
      sameAs: [paper.doi && `https://doi.org/${paper.doi}`, paper.paperUrl].filter(Boolean),
      encoding: paper.pdf && { '@type': 'MediaObject', encodingFormat: 'application/pdf', contentUrl: `${content.apiOrigin}/media/${paper.pdf}/file.pdf` },
      creativeWorkStatus: paper.state,
    })];
  } else if (project) {
    const source = publications.find((item) => item.id === project.publicationId);
    main = [omitEmpty({
      '@type': project.githubUrl ? 'SoftwareSourceCode' : 'CreativeWork', '@id': `${url}#project`, url, name: project.name, description: project.summary, image,
      dateCreated: project.startDate, keywords: project.technologies, codeRepository: project.githubUrl, sameAs: project.demoUrl, creator: me,
      citation: source && { '@id': `${home}${publicationPath(source)}#article` },
    })];
  } else if (post) {
    main = [omitEmpty({
      '@type': 'BlogPosting', '@id': `${url}#post`, url, mainEntityOfPage: url, headline: post.title, description: page.description, image, datePublished: post.date, dateModified: post.publishedAt,
      keywords: post.tags, articleSection: post.category, author: me, publisher: me,
    })];
  } else if (section === 'publications') main = [about('CollectionPage', { about: me, mainEntity: listOf(publications.map((item) => [item.title, publicationPath(item)])) })];
  else if (section === 'projects') main = [about('CollectionPage', { about: me, mainEntity: listOf(projects.filter(hasProjectPage).map((item) => [item.name, `projects/${item.slug}/`])) })];
  else if (section === 'blog') main = [about('Blog', { author: me })];
  else main = [about(section === 'cv' && cvLinks(content) ? 'WebPage' : 'CollectionPage', { about: me })];
  return { '@graph': [...main, ...(page.path ? [breadcrumbs(page, home)] : [])] };
}

const sections: Record<string, string> = { publications: 'Publications', projects: 'Projects', blog: 'Blog', news: 'News' };

/** The same trail that the page shows, ending with the page itself. */
function breadcrumbs(page: PageInfo, home: string) {
  const [section = '', slug] = page.path.split('/');
  const trail = [['Home', ''], ...(slug && sections[section] ? [[sections[section], `${section}/`]] : []), [page.label, page.path]];
  return { '@type': 'BreadcrumbList', itemListElement: trail.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: home + path })) };
}
