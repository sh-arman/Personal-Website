import type { Post, Project, SiteContent } from '../../shared/content.ts';
import { emailsOf } from './components/Sidebar.tsx';

const omitEmpty = (object: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value && !(Array.isArray(value) && !value.length)));

export function personData({ profile, education }: SiteContent, url: string) {
  return omitEmpty({
    '@type': 'Person', '@id': `${url}#person`, name: profile.fullName, alternateName: profile.alternateNames, url,
    email: emailsOf(profile).map((email) => `mailto:${email}`),
    jobTitle: [profile.academicStatus, profile.department].filter(Boolean).join(', '),
    description: profile.tagline,
    affiliation: profile.university && omitEmpty({ '@type': 'CollegeOrUniversity', name: profile.university, url: profile.universityUrl }),
    alumniOf: education.filter((item) => !item.current).map((item) => omitEmpty({ '@type': 'CollegeOrUniversity', name: item.institution, url: item.institutionUrl })),
    knowsAbout: profile.researchInterests.map((item) => item.label),
    sameAs: [profile.linkedinUrl, profile.githubUrl, profile.scholarUrl, profile.orcidUrl, profile.researchgateUrl].filter(Boolean),
  });
}

export function homeData(content: SiteContent, url: string) {
  const papers = content.publications.map((item) => omitEmpty({
    '@type': 'ScholarlyArticle', name: item.title, headline: item.title, datePublished: item.date, abstract: item.abstract,
    author: item.authors.map((name) => ({ '@type': 'Person', name })),
    isPartOf: item.venue && { '@type': 'CreativeWork', name: item.venue },
    sameAs: item.doi ? `https://doi.org/${item.doi}` : item.paperUrl,
  }));
  return { '@graph': [
    { '@type': 'ProfilePage', url, name: content.settings.siteTitle, mainEntity: { '@id': `${url}#person` } },
    personData(content, url), ...papers,
  ] };
}

export const postData = (post: Post, content: SiteContent, url: string, home: string) => omitEmpty({
  '@type': 'BlogPosting', headline: post.title, description: post.excerpt, datePublished: post.date, dateModified: post.publishedAt,
  url, keywords: post.tags, author: { '@type': 'Person', name: content.profile.fullName, url: home },
});

export const projectData = (project: Project, content: SiteContent, url: string) => omitEmpty({
  '@type': 'CreativeWork', name: project.name, description: project.summary, url, dateCreated: project.startDate,
  creator: { '@type': 'Person', name: content.profile.fullName },
});
