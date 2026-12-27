export interface Env {
  DB: D1Database;
  FILES_KV: KVNamespace;
  /** Present only when R2 has been turned on. */
  FILES_R2?: R2Bucket;
  LOGIN_LIMIT: RateLimit;
  CONTACT_LIMIT: RateLimit;
  ASSETS: Fetcher;
  SITE_URL: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  GITHUB_API_URL: string;
  ADMIN_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_TOKEN?: string;
}

export type App = { Bindings: Env; Variables: { requestId: string; adminEmail: string } };
