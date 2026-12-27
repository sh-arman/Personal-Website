export interface Env {
  DB: D1Database;
  /** Copies of public files. The originals are in Google Drive. */
  FILES_KV: KVNamespace;
  LOGIN_LIMIT: RateLimit;
  CONTACT_LIMIT: RateLimit;
  ASSETS: Fetcher;
  SITE_URL: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  GITHUB_API_URL: string;
  GOOGLE_API_URL: string;
  GOOGLE_TOKEN_URL: string;
  ADMIN_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_TOKEN?: string;
}

export type App = { Bindings: Env; Variables: { requestId: string; adminEmail: string } };
