-- Add custom_author_name to documents for API-published docs
-- where the author should display differently from the account owner.
-- Run in Supabase SQL Editor.

ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS custom_author_name text DEFAULT NULL;

-- Set the robot personalization doc to shared + authored by Amika
UPDATE documents
SET shared_to_articles = true,
    custom_author_name = 'Amika'
WHERE published_slug = 'robot-personalization-data-layer';
