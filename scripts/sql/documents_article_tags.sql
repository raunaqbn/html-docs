-- Add tags column for articles (text array, default empty).
-- Allows users to categorize articles when sharing to the feed.
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS article_tags text[] NOT NULL DEFAULT '{}'::text[];
