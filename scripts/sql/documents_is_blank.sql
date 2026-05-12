-- Marks a document as "blank" (Notion-style page created from scratch via
-- the + New blank page button) rather than imported HTML.
--
-- Why we need the flag (and not just heuristics on html_content):
-- 1. Renderer routing — blank docs default to ShadowDomViewer because that's
--    where the BlockControls scaffold (hover handles, slash menu, etc.)
--    lives. Imported docs default to IframeDocViewer because shadow-DOM
--    can't reliably render arbitrary third-party HTML (Tailwind CDN,
--    Chart.js, SPAs).
-- 2. Default stylesheet injection — blank docs get a Notion-like prose
--    stylesheet (typography, list markers, hr). Imported docs bring
--    their own CSS and shouldn't have ours fighting it.
-- 3. Eligibility for advanced block types — image / embed / code blocks
--    can be inserted into blank docs without conflicting with whatever
--    the imported doc had going on.
--
-- NULL/false default is correct for every existing row: pre-existing docs
-- all originated from importDocument() and should keep iframe rendering.
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists is_blank boolean not null default false;

comment on column documents.is_blank is
  'True when the document was created blank via createBlankDocument (Notion-style). False (default) for imported HTML. Used by document-viewer to pick renderer + apply default styling.';
