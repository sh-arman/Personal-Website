import { stills, type MediaItem, type SiteContent } from '../../shared/content.ts';
import { collections, type CollectionName, type FieldErrors } from '../../shared/schema.ts';

export type Values = Record<string, unknown>;
export type Status = 'draft' | 'published' | 'changed';
export interface Item { id: string; slug: string; version: number; status: Status; values: Values; updatedAt: string; deletedAt: string | null }
export interface ListRow { id: string; title: string; status: Status; date: string; filter: string; featured: boolean; updatedAt: string }
export interface Media extends MediaItem { isPublic: boolean; createdAt: string }
export interface Resume { id: string; label: string; filename: string; size: number; isActive: boolean; createdAt: string; activatedAt: string | null }
export interface Usage { collection: CollectionName; id: string; title: string; trashed: boolean }
export interface UsedMedia extends Media { usage: Usage[] }
export interface Storage { used: number; limit: number; name: string; pending: number; media: UsedMedia[]; resumes: Resume[] }
export type BulkAction = 'publish' | 'unpublish' | 'remove' | 'restore' | 'purge';
export interface Message { id: string; name: string; email: string; subject: string; message: string; isRead: boolean; createdAt: string }
export interface PublishResult { status: 'committed' | 'unchanged' | 'failed'; commitSha: string | null; error: string | null }
export interface PublishState { state: 'never' | 'failed' | 'live' | 'unknown' | 'building' | 'build_failed'; error?: string; at?: string; url?: string }
export interface OverviewRow { collection: CollectionName; id: string; title: string; status: Status; updatedAt: string; publishedAt: string | null }
export interface Overview {
  counts: { collection: CollectionName; published: number; drafts: number; changed: number }[];
  recent: OverviewRow[]; waiting: OverviewRow[]; published: OverviewRow[];
  history: { id: string; action: string; status: string; commitSha: string | null; error: string | null; createdAt: string }[];
  unreadMessages: number;
  storage: { used: number; limit: number; name: string };
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string, readonly fields: FieldErrors = {}) { super(message); }
}

const toError = (status: number, body: { error?: { message?: string; fields?: FieldErrors } } | null) =>
  new RequestError(status, body?.error?.message ?? 'The request failed. Try again.', body?.error?.fields);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, 'No connection. Your changes are still on this page.');
  }
  if (response.status === 401) dispatchEvent(new Event('signed-out'));
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw toError(response.status, data);
  return data as T;
}

function sendForm<T>(path: string, form: FormData, onProgress: (part: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin${path}`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    xhr.onload = () => (xhr.status < 300 ? resolve(xhr.response as T) : reject(toError(xhr.status, xhr.response)));
    xhr.onerror = () => reject(new RequestError(0, 'The upload was interrupted. Try again.'));
    xhr.send(form);
  });
}

const item = (name: CollectionName, id: string) => `/items/${name}/${id}`;

export const api = {
  session: () => request<{ email: string; siteUrl: string }>('GET', '/session'),
  overview: () => request<Overview>('GET', '/overview'),
  status: () => request<PublishState>('GET', '/status'),
  sync: () => request<PublishResult>('POST', '/sync'),
  preview: () => request<SiteContent>('GET', '/preview'),
  content: () => request<SiteContent>('GET', '/content'),
  labels: () => request<{ categories: string[]; tags: string[] }>('GET', '/categories'),
  logout: () => fetch('/auth/logout', { method: 'POST' }),

  list: (name: CollectionName, trash = false) => request<ListRow[]>('GET', `/items/${name}${trash ? '?trash=1' : ''}`),
  get: (name: CollectionName, id: string) => request<Item>('GET', item(name, id)),
  save: (name: CollectionName, id: string, version: number, values: Values) => request<Item>('PUT', item(name, id), { version, values }),
  act: (name: CollectionName, id: string, action: 'publish' | 'unpublish' | 'restore') => request<PublishResult>('POST', `${item(name, id)}/${action}`),
  remove: (name: CollectionName, id: string, forever = false) => request<PublishResult>('DELETE', `${item(name, id)}${forever ? '?forever=1' : ''}`),
  bulk: (name: CollectionName, action: BulkAction, ids: string[]) => request<PublishResult & { failed: { id: string; message: string }[] }>('POST', `/items/${name}/bulk`, { action, ids }),
  reorder: (name: CollectionName, ids: string[]) => request<PublishResult>('POST', `/items/${name}/order`, { ids }),

  media: () => request<Media[]>('GET', '/media'),
  describeMedia: (id: string, alt: string, caption: string) => request<PublishResult>('PATCH', `/media/${id}`, { alt, caption }),
  deleteMedia: (id: string) => request<null>('DELETE', `/media/${id}`),
  uploadMedia: (form: FormData, onProgress: (part: number) => void) => sendForm<MediaItem>('/media', form, onProgress),

  resumes: () => request<Resume[]>('GET', '/resumes'),
  uploadResume: (form: FormData, onProgress: (part: number) => void) => sendForm<PublishResult & { id: string; pending: number }>('/resumes', form, onProgress),
  activateResume: (id: string) => request<PublishResult>('POST', `/resumes/${id}/activate`),
  deleteResume: (id: string) => request<null>('DELETE', `/resumes/${id}`),

  storage: () => request<Storage>('GET', '/storage'),
  deleteFiles: (ids: string[]) => request<{ deleted: string[]; pending: number }>('POST', '/storage/delete', { ids }),
  retryDeletes: () => request<{ pending: number }>('POST', '/storage/retry'),
  leftovers: () => request<{ count: number; size: number }>('GET', '/storage/leftovers'),
  deleteLeftovers: () => request<{ deleted: number; pending: number }>('POST', '/storage/leftovers/delete'),

  messages: () => request<Message[]>('GET', '/messages'),
  markMessage: (id: string, isRead: boolean) => request<null>('PATCH', `/messages/${id}`, { isRead }),
  deleteMessage: (id: string) => request<null>('DELETE', `/messages/${id}`),
};

export const itemUrl = (name: CollectionName, id: string) => (collections[name].singleton ? `#/${name}` : `#/${name}/${id}`);
export const mediaUrl = (id: string, name: string) => `/api/admin/media/${id}/${name}`;
export const thumbnail = (media: MediaItem) => mediaUrl(media.id, stills(media)[0]?.name ?? '');
export const formatSize = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`);
export const formatTime = (time: string) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const units: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
/** "3 hours ago" for the last week, then the date. */
export function timeAgo(time: string) {
  const seconds = (Date.now() - Date.parse(time)) / 1000;
  if (seconds < 60) return 'Just now';
  if (seconds > 7 * 86400) return new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' });
  const [unit, size] = units.find(([, length]) => seconds >= length)!;
  return relative.format(-Math.floor(seconds / size), unit);
}
