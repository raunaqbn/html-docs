-- Preserves the ORIGINAL script-generated HTML for auto-snapshotted docs.
--
-- Script-generated documents (React/Vue/Svelte SPAs, vanilla-JS DOM
-- builders) render their content at runtime, so at import time parseHtml()
-- sees an empty root <div> + a <script> bundle and produces zero editable
-- regions — leaving edit and comment inert.
--
-- The SPA snapshot pipeline (lib/spa-snapshot.ts) fixes this: it renders the
-- doc in headless Chromium, captures the rendered DOM as static HTML, and
-- re-parses THAT into real regions. When a snapshot happens:
--   * html_content  = the snapshotted shell (with real regions)
--   * source_html   = the original script-containing HTML (preserved here)
--
-- Keeping the original is non-destructive and enables:
--   * re-snapshotting when the user updates the scripts (redetectRegions)
--   * a future "view interactive version" that renders the live scripts
--
-- NULL default is correct for every existing row and for every document
-- without DOM-generating scripts — those never get snapshotted, so their
-- source IS their html_content and there is nothing extra to store.
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists source_html text null;

comment on column documents.source_html is
  'Original script-generated HTML for auto-snapshotted SPA docs. NULL for normal docs. When set, html_content holds the headless-rendered snapshot (with editable regions) and source_html holds the pre-render source for re-snapshotting. See lib/spa-snapshot.ts.';
