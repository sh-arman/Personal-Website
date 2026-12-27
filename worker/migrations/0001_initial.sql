-- Content tables hold the working copy in columns. `published_data` holds the exact copy that is public.
-- Saving never changes `published_data`, so an edit stays private until it is published.

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'pdf')),
  filename TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  width INTEGER,
  height INTEGER,
  variants TEXT NOT NULL CHECK (json_valid(variants)),
  alt TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX media_created ON media (created_at DESC);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE profile (
  id TEXT PRIMARY KEY CHECK (id = 'profile'),
  slug TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (full_name <> ''),
  photo TEXT REFERENCES media(id) ON DELETE RESTRICT,
  title TEXT NOT NULL DEFAULT '',
  academic_status TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  university TEXT NOT NULL DEFAULT '',
  university_url TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  show_location INTEGER NOT NULL DEFAULT 0 CHECK (show_location IN (0, 1)),
  email TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL DEFAULT '',
  scholar_url TEXT NOT NULL DEFAULT '',
  orcid_url TEXT NOT NULL DEFAULT '',
  researchgate_url TEXT NOT NULL DEFAULT '',
  extra_links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(extra_links)),
  external_cv_url TEXT NOT NULL DEFAULT '',
  short_bio TEXT CHECK (short_bio IS NULL OR json_valid(short_bio)),
  long_bio TEXT CHECK (long_bio IS NULL OR json_valid(long_bio)),
  research_interests TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(research_interests)),
  professional_interests TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(professional_interests)),
  skills TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(skills)),
  contact_intro TEXT CHECK (contact_intro IS NULL OR json_valid(contact_intro)),
  referees TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(referees)),
  alternate_names TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(alternate_names)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);

CREATE TABLE settings (
  id TEXT PRIMARY KEY CHECK (id = 'settings'),
  slug TEXT NOT NULL UNIQUE,
  site_title TEXT NOT NULL CHECK (site_title <> ''),
  seo_description TEXT NOT NULL DEFAULT '',
  share_image TEXT REFERENCES media(id) ON DELETE RESTRICT,
  recent_news_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_news_count >= 0),
  show_contact_form INTEGER NOT NULL DEFAULT 0 CHECK (show_contact_form IN (0, 1)),
  show_skills INTEGER NOT NULL DEFAULT 0 CHECK (show_skills IN (0, 1)),
  show_references INTEGER NOT NULL DEFAULT 0 CHECK (show_references IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);

CREATE TABLE news (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (title <> ''),
  date TEXT NOT NULL DEFAULT '',
  description TEXT CHECK (description IS NULL OR json_valid(description)),
  url TEXT NOT NULL DEFAULT '',
  image TEXT REFERENCES media(id) ON DELETE RESTRICT,
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX news_list ON news (deleted_at, date DESC);

CREATE TABLE publications (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (title <> ''),
  authors TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(authors)),
  venue TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  abstract TEXT NOT NULL DEFAULT '',
  doi TEXT NOT NULL DEFAULT '',
  paper_url TEXT NOT NULL DEFAULT '',
  pdf TEXT REFERENCES media(id) ON DELETE RESTRICT,
  image TEXT REFERENCES media(id) ON DELETE RESTRICT,
  links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links)),
  bibtex TEXT NOT NULL DEFAULT '',
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  year INTEGER GENERATED ALWAYS AS (CAST(substr(date, 1, 4) AS INTEGER)) VIRTUAL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX publications_list ON publications (deleted_at, sort_order);
CREATE INDEX publications_year ON publications (year, category);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (name <> ''),
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  technologies TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(technologies)),
  description TEXT CHECK (description IS NULL OR json_valid(description)),
  thumbnail TEXT REFERENCES media(id) ON DELETE RESTRICT,
  images TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(images)),
  github_url TEXT NOT NULL DEFAULT '',
  demo_url TEXT NOT NULL DEFAULT '',
  publication_id TEXT REFERENCES publications(id) ON DELETE SET NULL,
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX projects_list ON projects (deleted_at, sort_order);

CREATE TABLE experience (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (title <> ''),
  organization TEXT NOT NULL DEFAULT '',
  organization_url TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  current INTEGER NOT NULL DEFAULT 0 CHECK (current IN (0, 1)),
  date_label TEXT NOT NULL DEFAULT '',
  description TEXT CHECK (description IS NULL OR json_valid(description)),
  responsibilities TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(responsibilities)),
  technologies TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(technologies)),
  logo TEXT REFERENCES media(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX experience_list ON experience (deleted_at, start_date DESC);

CREATE TABLE education (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  degree TEXT NOT NULL CHECK (degree <> ''),
  institution TEXT NOT NULL DEFAULT '',
  institution_url TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  current INTEGER NOT NULL DEFAULT 0 CHECK (current IN (0, 1)),
  description TEXT CHECK (description IS NULL OR json_valid(description)),
  details TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(details)),
  logo TEXT REFERENCES media(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX education_list ON education (deleted_at, end_date DESC);

CREATE TABLE achievements (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (title <> ''),
  category TEXT NOT NULL DEFAULT '',
  issuer TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  description TEXT CHECK (description IS NULL OR json_valid(description)),
  image TEXT REFERENCES media(id) ON DELETE RESTRICT,
  url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX achievements_list ON achievements (deleted_at, sort_order);

CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (title <> ''),
  body TEXT CHECK (body IS NULL OR json_valid(body)),
  excerpt TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  cover TEXT REFERENCES media(id) ON DELETE RESTRICT,
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  published_data TEXT CHECK (published_data IS NULL OR json_valid(published_data)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((published_data IS NULL) = (published_at IS NULL) AND (published_data IS NULL) = (published_version IS NULL))
);
CREATE INDEX posts_list ON posts (deleted_at, date DESC);

CREATE TABLE post_tags (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (post_id, tag_id)
);
CREATE INDEX post_tags_tag ON post_tags (tag_id);

CREATE TABLE resumes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  filename TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  sha256 TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  activated_at TEXT
);
CREATE UNIQUE INDEX resumes_one_active ON resumes (is_active) WHERE is_active = 1;

CREATE TABLE contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX contact_messages_created ON contact_messages (created_at DESC);

CREATE TABLE publish_history (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'committed', 'unchanged', 'failed')),
  content_hash TEXT,
  commit_sha TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX publish_history_created ON publish_history (created_at DESC);

-- Only a hash of the session token is stored, so a copy of the database cannot be used to sign in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expires ON sessions (expires_at);
