import { cleanRichDoc, isRichTextEmpty, isSafeUrl, type RichDoc } from './richText.ts';

/**
 * One definition per content type. The API builds its queries and validation from this,
 * and the dashboard builds its lists and forms from it.
 */
export type FieldKind =
  | 'text' | 'textarea' | 'richtext' | 'slug' | 'url' | 'email' | 'number' | 'select' | 'boolean' | 'date'
  | 'list' | 'links' | 'notes' | 'groups' | 'people' | 'image' | 'images' | 'pdf' | 'publication' | 'category' | 'tags';

export interface Field {
  name: string;
  label: string;
  kind: FieldKind;
  help?: string;
  /** Needed even to save a draft. */
  required?: boolean;
  /** Needed only to publish. */
  requiredToPublish?: boolean;
  options?: string[];
  max?: number;
  /** Heading that starts a new group in the form. */
  group?: string;
  /** Rich text with headings, code, images and galleries. */
  article?: boolean;
}

export interface Collection {
  name: CollectionName;
  label: string;
  singular: string;
  titleField: string;
  fields: Field[];
  singleton?: boolean;
  /** Can be put in a hand-picked order. Others are sorted by date. */
  orderable?: boolean;
  dateField?: string;
  filterField?: string;
}

export const collectionNames = [
  'profile', 'settings', 'news', 'publications', 'projects', 'experience', 'education', 'achievements', 'posts',
] as const;
export type CollectionName = (typeof collectionNames)[number];

const featured: Field = { name: 'featured', label: 'Featured', kind: 'boolean' };
const slug: Field = { name: 'slug', label: 'Web address', kind: 'slug', help: 'Leave blank to create it from the title.' };

const search: Field[] = [
  { name: 'seoTitle', label: 'Search title', kind: 'text', max: 120, group: 'Search and sharing', help: 'Leave blank to use the title and your name.' },
  { name: 'seoDescription', label: 'Search description', kind: 'textarea', max: 320, help: 'One or two sentences. Leave blank to use the summary or abstract.' },
  { name: 'canonicalUrl', label: 'Main address, if first published elsewhere', kind: 'url', help: 'Almost always blank. Search engines then show that address in place of this page.' },
  { name: 'noIndex', label: 'Hide from search engines', kind: 'boolean' },
];

export const publicationCategories = [
  'Journal article', 'Conference paper', 'Workshop paper', 'Preprint', 'Under review', 'Other',
];
export const projectCategories = [
  'Research project', 'Machine learning project', 'Software application', 'Web application', 'Independent product',
];
export const achievementCategories = [
  'Award', 'Scholarship', 'Academic achievement', 'Research recognition', 'Certification', 'Competition', 'Professional milestone',
];

export const collections: Record<CollectionName, Collection> = {
  profile: {
    name: 'profile', label: 'Profile', singular: 'profile', titleField: 'fullName', singleton: true,
    fields: [
      { name: 'fullName', label: 'Full name', kind: 'text', required: true, group: 'Sidebar' },
      { name: 'photo', label: 'Profile photo', kind: 'image', help: 'Shown in a circle, so a square photo with your face in the middle works best. The current photo stays until you choose another.' },
      { name: 'title', label: 'Professional title', kind: 'text' },
      { name: 'academicStatus', label: 'Degree and academic status', kind: 'text' },
      { name: 'department', label: 'Department', kind: 'text' },
      { name: 'university', label: 'University', kind: 'text' },
      { name: 'universityUrl', label: 'University website', kind: 'url' },
      { name: 'tagline', label: 'Tagline', kind: 'textarea', max: 240 },
      { name: 'location', label: 'Location', kind: 'text' },
      { name: 'showLocation', label: 'Show my location on the site', kind: 'boolean' },
      { name: 'email', label: 'Email', kind: 'email', group: 'Links' },
      { name: 'personalEmail', label: 'Second email', kind: 'email' },
      { name: 'linkedinUrl', label: 'LinkedIn', kind: 'url' },
      { name: 'githubUrl', label: 'GitHub', kind: 'url' },
      { name: 'scholarUrl', label: 'Google Scholar', kind: 'url' },
      { name: 'orcidUrl', label: 'ORCID', kind: 'url' },
      { name: 'researchgateUrl', label: 'ResearchGate', kind: 'url' },
      { name: 'extraLinks', label: 'Other links', kind: 'links' },
      { name: 'externalCvUrl', label: 'External CV link', kind: 'url', help: 'Used only while no resume is active in the Resume Manager.' },
      { name: 'shortBio', label: 'Short biography', kind: 'richtext', group: 'Biography' },
      { name: 'longBio', label: 'Detailed biography', kind: 'richtext' },
      { name: 'researchInterests', label: 'Research interests', kind: 'notes' },
      { name: 'professionalInterests', label: 'Professional interests', kind: 'list' },
      { name: 'skills', label: 'Technical skills', kind: 'groups' },
      { name: 'contactIntro', label: 'Contact section text', kind: 'richtext', group: 'Contact and references' },
      { name: 'referees', label: 'References', kind: 'people' },
      { name: 'alternateNames', label: 'Other forms of your name', kind: 'list', help: 'Used by search engines, and to set your name in bold in author lists.' },
    ],
  },
  settings: {
    name: 'settings', label: 'Website settings', singular: 'settings', titleField: 'siteTitle', singleton: true,
    fields: [
      { name: 'siteTitle', label: 'Site title, also the search title of the home page', kind: 'text', required: true, max: 120, group: 'Search and sharing' },
      { name: 'seoDescription', label: 'Search description of the home page', kind: 'textarea', max: 320, requiredToPublish: true },
      { name: 'shareImage', label: 'Sharing image', kind: 'image', help: 'Shown when the site is shared, for example on LinkedIn. Without one, the site draws an image with your name and photo.' },
      { name: 'googleVerification', label: 'Google Search Console code', kind: 'text', max: 300, help: 'From the “HTML tag” method. Paste the code or the whole tag. It is public, not a secret.' },
      { name: 'bingVerification', label: 'Bing Webmaster Tools code', kind: 'text', max: 300, help: 'From the “HTML Meta Tag” method. Paste the code or the whole tag.' },
      { name: 'recentNewsCount', label: 'News entries on the home page', kind: 'number', max: 50, group: 'Sections', help: 'The list scrolls. 0 means 10.' },
      { name: 'newsPageSize', label: 'News entries per page', kind: 'number', max: 50, help: 'On the News page. 0 means 10.' },
      { name: 'showContactForm', label: 'Show the contact form', kind: 'boolean' },
      { name: 'showSkills', label: 'Show technical skills', kind: 'boolean' },
      { name: 'showReferences', label: 'Show references', kind: 'boolean' },
    ],
  },
  news: {
    name: 'news', label: 'News', singular: 'news item', titleField: 'title', dateField: 'date',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true, max: 300 },
      { name: 'date', label: 'Date', kind: 'date', requiredToPublish: true },
      { name: 'description', label: 'Short description', kind: 'richtext' },
      { name: 'url', label: 'External link', kind: 'url' },
      { name: 'image', label: 'Image', kind: 'image' },
      featured,
    ],
  },
  publications: {
    name: 'publications', label: 'Publications', singular: 'publication', titleField: 'title',
    orderable: true, dateField: 'date', filterField: 'category',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true, max: 400 },
      { name: 'authors', label: 'Authors, in order', kind: 'list' },
      { name: 'venue', label: 'Venue, journal or conference', kind: 'text', max: 300 },
      { name: 'date', label: 'Publication date', kind: 'date', requiredToPublish: true, help: 'The year alone is enough.' },
      { name: 'category', label: 'Category', kind: 'select', options: publicationCategories, requiredToPublish: true },
      { name: 'state', label: 'Publication status', kind: 'select', options: ['Published', 'Accepted', 'Under review', 'In preparation'] },
      { name: 'topic', label: 'Research topic', kind: 'text' },
      { name: 'abstract', label: 'Abstract', kind: 'textarea', max: 6000 },
      { name: 'doi', label: 'DOI', kind: 'text', help: 'For example 10.1039/D5MA01427A', group: 'Links and files' },
      { name: 'paperUrl', label: 'Paper link', kind: 'url' },
      { name: 'pdf', label: 'PDF', kind: 'pdf' },
      { name: 'image', label: 'Cover image', kind: 'image' },
      { name: 'links', label: 'Code, dataset and other links', kind: 'links' },
      { name: 'bibtex', label: 'BibTeX', kind: 'textarea', max: 6000 },
      featured, slug, ...search,
    ],
  },
  projects: {
    name: 'projects', label: 'Projects', singular: 'project', titleField: 'name', orderable: true, filterField: 'category',
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      { name: 'summary', label: 'Short description', kind: 'textarea', max: 400, requiredToPublish: true },
      { name: 'category', label: 'Category', kind: 'select', options: projectCategories, requiredToPublish: true },
      { name: 'state', label: 'Current status', kind: 'select', options: ['In development', 'Active', 'Completed', 'Archived'] },
      { name: 'startDate', label: 'Start date', kind: 'date' },
      { name: 'endDate', label: 'End date', kind: 'date' },
      { name: 'technologies', label: 'Technologies and tools', kind: 'list' },
      { name: 'description', label: 'Detailed description', kind: 'richtext', article: true, help: 'Adding this gives the project its own page.' },
      { name: 'problem', label: 'Problem and motivation', kind: 'richtext', article: true, help: 'Optional. Shown under its own heading on the project page.' },
      { name: 'implementation', label: 'Implementation', kind: 'richtext', article: true, help: 'Optional. How it was built.' },
      { name: 'thumbnail', label: 'Image, GIF or video', kind: 'image', group: 'Images and links' },
      { name: 'images', label: 'More images', kind: 'images' },
      { name: 'githubUrl', label: 'GitHub repository', kind: 'url' },
      { name: 'demoUrl', label: 'Live demo or product page', kind: 'url' },
      { name: 'links', label: 'Download, video and other links', kind: 'links' },
      { name: 'publicationId', label: 'Related publication', kind: 'publication' },
      featured, slug, ...search,
    ],
  },
  experience: {
    name: 'experience', label: 'Experience', singular: 'position', titleField: 'title', dateField: 'startDate', filterField: 'employmentType',
    fields: [
      { name: 'title', label: 'Job title', kind: 'text', required: true },
      { name: 'organization', label: 'Organization', kind: 'text', requiredToPublish: true },
      { name: 'organizationUrl', label: 'Organization website', kind: 'url' },
      { name: 'employmentType', label: 'Employment type', kind: 'select', options: ['Full-time', 'Part-time', 'Assistantship', 'Internship', 'Contract', 'Volunteer'] },
      { name: 'location', label: 'Location', kind: 'text' },
      { name: 'startDate', label: 'Start date', kind: 'date', requiredToPublish: true },
      { name: 'endDate', label: 'End date', kind: 'date' },
      { name: 'current', label: 'I work here now', kind: 'boolean' },
      { name: 'dateLabel', label: 'Date label', kind: 'text', help: 'Shown in place of the dates, for example "Fall 2025".' },
      { name: 'description', label: 'Description', kind: 'richtext' },
      { name: 'responsibilities', label: 'Responsibilities', kind: 'list', max: 600 },
      { name: 'technologies', label: 'Technologies', kind: 'list' },
      { name: 'logo', label: 'Organization logo', kind: 'image' },
    ],
  },
  education: {
    name: 'education', label: 'Education', singular: 'degree', titleField: 'degree', dateField: 'endDate',
    fields: [
      { name: 'degree', label: 'Degree', kind: 'text', required: true },
      { name: 'institution', label: 'Institution', kind: 'text', requiredToPublish: true },
      { name: 'institutionUrl', label: 'Institution website', kind: 'url' },
      { name: 'department', label: 'Department', kind: 'text' },
      { name: 'location', label: 'Location', kind: 'text' },
      { name: 'startDate', label: 'Start date', kind: 'date' },
      { name: 'endDate', label: 'End date', kind: 'date' },
      { name: 'current', label: 'In progress', kind: 'boolean' },
      { name: 'description', label: 'Description', kind: 'richtext' },
      { name: 'details', label: 'Academic details', kind: 'list', max: 600 },
      { name: 'logo', label: 'Institution logo', kind: 'image' },
    ],
  },
  achievements: {
    name: 'achievements', label: 'Achievements', singular: 'achievement', titleField: 'title',
    orderable: true, dateField: 'date', filterField: 'category',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true },
      { name: 'category', label: 'Type', kind: 'select', options: achievementCategories, requiredToPublish: true },
      { name: 'issuer', label: 'Awarded by', kind: 'text' },
      { name: 'date', label: 'Date', kind: 'date' },
      { name: 'description', label: 'Description', kind: 'richtext' },
      { name: 'image', label: 'Image', kind: 'image' },
      { name: 'url', label: 'External link', kind: 'url' },
    ],
  },
  posts: {
    name: 'posts', label: 'Blog', singular: 'article', titleField: 'title', dateField: 'date', filterField: 'category',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true },
      { name: 'body', label: 'Article', kind: 'richtext', article: true, requiredToPublish: true },
      { name: 'excerpt', label: 'Summary', kind: 'textarea', max: 400, group: 'Details' },
      { name: 'date', label: 'Publication date', kind: 'date', requiredToPublish: true },
      { name: 'category', label: 'Category', kind: 'category', help: 'Pick one or type a new one.' },
      { name: 'tags', label: 'Tags', kind: 'tags' },
      { name: 'cover', label: 'Cover image', kind: 'image' },
      featured, slug, ...search,
    ],
  },
};

export const isCollectionName = (value: string): value is CollectionName =>
  (collectionNames as readonly string[]).includes(value);

const listKinds = new Set<FieldKind>(['list', 'links', 'notes', 'groups', 'people', 'images', 'tags']);
const referenceKinds = new Set<FieldKind>(['image', 'pdf', 'publication', 'richtext']);
export const isJsonKind = (kind: FieldKind) => kind === 'richtext' || (listKinds.has(kind) && kind !== 'tags');

export function emptyValue(field: Field): unknown {
  if (listKinds.has(field.kind)) return [];
  if (referenceKinds.has(field.kind)) return null;
  if (field.kind === 'boolean') return false;
  if (field.kind === 'number') return 0;
  return '';
}

export const emptyItem = (collection: Collection): Record<string, unknown> =>
  Object.fromEntries(collection.fields.map((field) => [field.name, emptyValue(field)]));

/** Database column for a field: `startDate` is stored in `start_date`. */
export const toColumn = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** Fields kept in a column of their own table. Tags, categories and slugs are handled separately. */
export const storedFields = (collection: Collection) =>
  collection.fields.filter((field) => !['slug', 'tags', 'category'].includes(field.kind));

export function encodeValue(field: Field, value: unknown) {
  if (field.kind === 'boolean') return value ? 1 : 0;
  if (isJsonKind(field.kind)) return value === null ? null : JSON.stringify(value);
  return value as string | number | null;
}

export const slugify = (text: string) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^(.{0,80})(?:-.*)$/, (all, start) => (all.length > 80 ? start : all)).slice(0, 80);

const datePattern = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
export function isPartialDate(value: string) {
  if (!datePattern.test(value)) return false;
  if (value.length < 10) return true;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

const idPattern = /^[0-9a-f-]{36}$/;
export type FieldErrors = Record<string, string>;

class InvalidValue extends Error {}
const fail = (message: string): never => { throw new InvalidValue(message); };

function text(value: unknown, max: number): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return fail('This must be text.');
  const trimmed = value.trim();
  return trimmed.length > max ? fail(`Use at most ${max} characters.`) : trimmed;
}

function link(value: unknown): string {
  const url = text(value, 2048);
  return !url || (isSafeUrl(url) && !url.startsWith('mailto:')) ? url : fail('Enter a full web address that starts with https://');
}

function email(value: unknown): string {
  const address = text(value, 254);
  return !address || /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(address) ? address : fail('Enter a valid email address.');
}

function rows<T>(value: unknown, parse: (row: Record<string, unknown>) => T | null): T[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) return fail('This list is not valid.');
  return value.map((row) => parse(row && typeof row === 'object' ? row : fail('This list is not valid.'))).filter((row) => row !== null);
}

const strings = (value: unknown, max: number): string[] => {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) return fail('This list is not valid.');
  return value.map((entry) => text(entry, max)).filter(Boolean);
};

const id = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null
    : typeof value === 'string' && idPattern.test(value) ? value : fail('This choice is not valid.');

function parseField(field: Field, value: unknown): unknown {
  switch (field.kind) {
    case 'text': case 'category': return text(value, field.max ?? 200);
    case 'textarea': return text(value, field.max ?? 2000);
    case 'slug': return slugify(text(value, 200));
    case 'url': return link(value);
    case 'email': return email(value);
    case 'boolean': return value === true;
    case 'number': {
      const number = Number(value ?? 0);
      return Number.isInteger(number) && number >= 0 && number <= (field.max ?? 1000) ? number : fail(`Enter a number from 0 to ${field.max ?? 1000}.`);
    }
    case 'select': {
      const choice = text(value, 100);
      return !choice || field.options?.includes(choice) ? choice : fail('Pick one of the listed options.');
    }
    case 'date': {
      const date = text(value, 10);
      return !date || isPartialDate(date) ? date : fail('Enter a valid date.');
    }
    case 'list': return strings(value, field.max ?? 200);
    case 'tags': return [...new Map(strings(value, 40).map((tag) => [slugify(tag), tag])).entries()].filter(([key]) => key).map(([, tag]) => tag);
    case 'images': return strings(value, 36).map((entry) => id(entry));
    case 'links': return rows(value, (row) => {
      const item = { label: text(row.label, 80), url: link(row.url) };
      if (!item.label && !item.url) return null;
      return item.label && item.url ? item : fail('Each link needs a label and an address.');
    });
    case 'notes': return rows(value, (row) => {
      const item = { label: text(row.label, 120), note: text(row.note, 200) };
      return item.label ? item : null;
    });
    case 'groups': return rows(value, (row) => {
      const item = { label: text(row.label, 80), items: strings(row.items, 80) };
      return item.label || item.items.length ? item : null;
    });
    case 'people': return rows(value, (row) => {
      const item = { name: text(row.name, 120), role: text(row.role, 300), email: email(row.email), url: link(row.url) };
      return item.name ? item : null;
    });
    case 'image': case 'pdf': case 'publication': return id(value);
    case 'richtext': {
      if (value === null || value === undefined) return null;
      if (JSON.stringify(value).length > 400_000) return fail('This text is too long.');
      const doc = cleanRichDoc(value) ?? fail('This text could not be read.');
      return isRichTextEmpty(doc) ? null : doc;
    }
  }
}

const isBlank = (value: unknown) => value === '' || value === null || (Array.isArray(value) && !value.length);

/** Keeps only known fields. Drafts may be incomplete; `forPublish` turns on the full set of checks. */
export function parseItem(collection: Collection, input: Record<string, unknown>, forPublish = false) {
  const values: Record<string, unknown> = {};
  const errors: FieldErrors = {};
  for (const field of collection.fields) {
    try {
      values[field.name] = parseField(field, input[field.name]);
      if ((field.required || (forPublish && field.requiredToPublish)) && isBlank(values[field.name])) errors[field.name] = 'This is needed.';
    } catch (error) {
      if (!(error instanceof InvalidValue)) throw error;
      errors[field.name] = error.message;
    }
  }
  const { startDate, endDate } = values as { startDate?: string; endDate?: string };
  if (startDate && endDate && endDate < startDate.slice(0, endDate.length)) errors.endDate = 'The end date is before the start date.';
  return { values, errors, valid: !Object.keys(errors).length };
}

/** Ids of every media file an item points at. */
export function mediaIdsIn(collection: Collection, values: Record<string, unknown>): string[] {
  const found = new Set<string>();
  const walk = (node: RichDoc | RichDoc['content'] | null | undefined) => {
    if (!node) return;
    if (Array.isArray(node)) return node.forEach((child) => walk(child as RichDoc));
    if (node.type === ('figure' as string)) found.add(String(node.attrs?.mediaId));
    if (node.type === ('gallery' as string)) (node.attrs?.mediaIds as string[]).forEach((mediaId) => found.add(mediaId));
    walk(node.content);
  };
  for (const field of collection.fields) {
    const value = values[field.name];
    if (!value) continue;
    if (field.kind === 'image' || field.kind === 'pdf') found.add(value as string);
    if (field.kind === 'images') (value as string[]).forEach((mediaId) => found.add(mediaId));
    if (field.kind === 'richtext') walk(value as RichDoc);
  }
  return [...found];
}
