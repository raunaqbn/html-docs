-- Add column to track whether a published doc is shared to the public Articles feed.
-- Independent of published_slug/published_at — a doc must be published first,
-- then the owner can optionally promote it to the Articles feed.
-- Default false so existing published docs don't appear on the feed without opt-in.
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS shared_to_articles boolean NOT NULL DEFAULT false;

-- Partial index for the Articles feed query: only rows that are both
-- published AND shared to articles need to be scanned.
CREATE INDEX IF NOT EXISTS idx_documents_articles_feed
  ON documents (published_at DESC)
  WHERE published_slug IS NOT NULL
    AND published_at IS NOT NULL
    AND shared_to_articles = true;
