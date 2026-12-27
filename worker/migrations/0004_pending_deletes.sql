-- Stored files that are no longer needed. A file is listed here in the same step that drops its record,
-- so a removal that fails is remembered and can be tried again.
CREATE TABLE pending_deletes (
  storage_key TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
