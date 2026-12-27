-- The home page shows the newest entries in a scrolling list, and the News page shows this many entries at a time.
ALTER TABLE settings ADD COLUMN news_page_size INTEGER NOT NULL DEFAULT 10;

UPDATE settings SET recent_news_count = 10 WHERE recent_news_count = 7;
UPDATE settings SET published_data = json_set(published_data, '$.recentNewsCount', 10) WHERE json_extract(published_data, '$.recentNewsCount') = 7;
UPDATE settings SET published_data = json_set(published_data, '$.newsPageSize', 10) WHERE published_data IS NOT NULL;
