-- Uploaded files live in the owner's Google Drive.
CREATE TABLE drive_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  folder_id TEXT NOT NULL,
  refresh_token TEXT NOT NULL, -- encrypted
  is_lost INTEGER NOT NULL DEFAULT 0 CHECK (is_lost IN (0, 1)),
  connected_at TEXT NOT NULL
);

CREATE TABLE drive_files (
  key TEXT PRIMARY KEY,
  drive_id TEXT NOT NULL UNIQUE
);
