import type { RichDoc } from './richText.ts';

export interface LinkItem { label: string; url: string }
export interface NoteItem { label: string; note: string }
export interface GroupItem { label: string; items: string[] }
export interface PersonItem { name: string; role: string; email: string; url: string }

export interface Profile {
  fullName: string;
  alternateNames: string[];
  title: string;
  academicStatus: string;
  department: string;
  university: string;
  universityUrl: string;
  tagline: string;
  photo: string | null;
  email: string;
  personalEmail: string;
  location: string;
  showLocation: boolean;
  linkedinUrl: string;
  githubUrl: string;
  scholarUrl: string;
  orcidUrl: string;
  researchgateUrl: string;
  extraLinks: LinkItem[];
  externalCvUrl: string;
  shortBio: RichDoc | null;
  longBio: RichDoc | null;
  researchInterests: NoteItem[];
  professionalInterests: string[];
  skills: GroupItem[];
  referees: PersonItem[];
  contactIntro: RichDoc | null;
}

export interface Settings {
  siteTitle: string;
  seoDescription: string;
  shareImage: string | null;
  googleVerification: string;
  bingVerification: string;
  recentNewsCount: number;
  newsPageSize: number;
  showContactForm: boolean;
  showSkills: boolean;
  showReferences: boolean;
}

interface SearchFields { seoTitle: string; seoDescription: string; canonicalUrl: string; noIndex: boolean }
interface Item { id: string; slug: string; publishedAt: string }

export interface News extends Item {
  title: string; date: string; description: RichDoc | null; url: string; image: string | null; featured: boolean;
}
export interface Publication extends Item, SearchFields {
  title: string; authors: string[]; venue: string; date: string; category: string; state: string; topic: string;
  abstract: string; doi: string; paperUrl: string; pdf: string | null; image: string | null; bibtex: string;
  links: LinkItem[]; featured: boolean;
}
export interface Project extends Item, SearchFields {
  name: string; summary: string; description: RichDoc | null; problem: RichDoc | null; implementation: RichDoc | null; category: string; thumbnail: string | null;
  images: string[]; technologies: string[]; githubUrl: string; demoUrl: string; links: LinkItem[]; publicationId: string | null;
  startDate: string; endDate: string; state: string; featured: boolean;
}
export interface Experience extends Item {
  title: string; organization: string; organizationUrl: string; employmentType: string; location: string;
  startDate: string; endDate: string; current: boolean; dateLabel: string; description: RichDoc | null;
  responsibilities: string[]; technologies: string[]; logo: string | null;
}
export interface Education extends Item {
  degree: string; institution: string; institutionUrl: string; department: string; location: string;
  startDate: string; endDate: string; current: boolean; description: RichDoc | null; details: string[]; logo: string | null;
}
export interface Achievement extends Item {
  title: string; category: string; issuer: string; date: string; description: RichDoc | null; image: string | null; url: string;
}
export interface Post extends Item, SearchFields {
  title: string; excerpt: string; body: RichDoc | null; cover: string | null; category: string; tags: string[];
  date: string; featured: boolean;
}

export interface MediaVariant { name: string; width: number; height: number }
export interface MediaItem {
  id: string; kind: 'image' | 'pdf'; filename: string; size: number;
  width: number | null; height: number | null; alt: string; caption: string; variants: MediaVariant[];
}

/** The picture sizes, smallest first. A GIF or video keeps its first frame here. */
export const stills = (media: Pick<MediaItem, 'variants'>) => media.variants.filter(({ name }) => /^\d/.test(name));
/** The GIF or video itself, for media that moves. */
export const motion = (media: MediaItem) => media.variants.find(({ name }) => /^(animation|video)\./.test(name));

/** Everything the public site is built from. Drafts and private data never enter this object. */
export interface SiteContent {
  apiOrigin: string | null;
  hasResume: boolean;
  profile: Profile;
  settings: Settings;
  news: News[];
  publications: Publication[];
  projects: Project[];
  experience: Experience[];
  education: Education[];
  achievements: Achievement[];
  posts: Post[];
  media: Record<string, MediaItem>;
}
