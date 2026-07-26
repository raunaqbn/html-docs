/**
 * Default prose stylesheet for blank Notion-style documents.
 *
 * Imported HTML brings its own CSS so we stay out of its way; blank docs
 * have no CSS of their own, so without this they'd render as
 * browser-default Times-New-Roman with cramped spacing — which is jarring
 * next to the rest of the app's design.
 *
 * Exported as a string (not a CSS module / file) because the consumer is
 * the shadow-DOM viewer, which inlines the stylesheet inside the shadow
 * root. Style modules / Next.js CSS pipelines emit class names that won't
 * resolve once we're past the shadow boundary.
 *
 * Selectors are intentionally generic (p, h1, ul) so they apply to every
 * region the user types into, regardless of which block-type
 * convertRegionType() lands on.
 *
 * Two canvas flavors ship in one combined stylesheet (see
 * BLANK_DOC_STYLESHEET at the bottom): the Notion-style base below, and
 * a Google-Docs-style override layer keyed on data-canvas="gdoc". The
 * override rules are inert unless the article carries that attribute, so
 * every consumer can inject the combined sheet unconditionally.
 */
const NOTION_BASE = `
/* Match the app's --background (#faf9f5) so a blank doc reads as one
   continuous canvas with the editor chrome instead of a stark white
   card sitting inside it. The hex is duplicated (not via var(--background))
   because custom properties don't cross the shadow DOM boundary —
   font-family is inheritable, but custom props are not. Update both
   here AND in app/globals.css if the palette ever changes. */
:host, .shadow-content {
  font-family: var(--font-inter), 'Inter', ui-sans-serif, -apple-system,
    BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: #1a1915;
  background: #faf9f5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  cursor: text;
}

.shadow-content {
  min-height: calc(100vh - 150px);
}

article[data-blank-doc] {
  max-width: 740px;
  min-height: calc(100vh - 150px);
  margin: 0 auto;
  padding: 64px 56px 200px;
  font-size: 16px;
  line-height: 1.65;
  background: #faf9f5;
  cursor: text;
}

/* Page-level typography and width controls mirror Notion's page menu.
   The attributes live in the persisted shell, so collaborators and
   exports render the same page instead of relying on client-only state. */
article[data-blank-doc][data-notion-font="serif"] {
  font-family: var(--font-source-serif), 'Source Serif 4', Georgia, serif;
}
article[data-blank-doc][data-notion-font="serif"] h1,
article[data-blank-doc][data-notion-font="serif"] h2,
article[data-blank-doc][data-notion-font="serif"] h3 {
  font-family: inherit;
}
article[data-blank-doc][data-notion-font="mono"] {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
}
article[data-blank-doc][data-notion-font="mono"] h1,
article[data-blank-doc][data-notion-font="mono"] h2,
article[data-blank-doc][data-notion-font="mono"] h3 {
  font-family: inherit;
}
article[data-blank-doc][data-small-text="true"] {
  font-size: 14px;
}
article[data-blank-doc][data-full-width="true"] {
  max-width: none;
  padding-left: clamp(24px, 6vw, 96px);
  padding-right: clamp(24px, 6vw, 96px);
}

@media (max-width: 640px) {
  article[data-blank-doc] {
    padding: 32px 20px 120px;
  }
}

article[data-blank-doc] > * {
  margin: 0;
  padding: 3px 2px;
  min-height: 1.6em;
}

article[data-blank-doc] > * + * {
  margin-top: 2px;
}

/* Headings use the app's Source Serif 4 stack — same family as the
   editor's eyebrow / titles in app/globals.css. font-family inherits
   across shadow boundaries so the next/font-loaded family is reachable
   here even though the CSS variable wouldn't be. */
article[data-blank-doc] h1,
article[data-blank-doc] h2,
article[data-blank-doc] h3 {
  font-family: var(--font-source-serif), 'Source Serif 4', Georgia, serif;
}
/* Heading spacing — symmetric top/bottom to avoid the visually-jarring
   "more space above than below" the user reported. Notion-tight values
   so the heading hugs its surrounding context rather than carving out
   a section break. */
article[data-blank-doc] h1 {
  font-size: 2em;
  line-height: 1.2;
  font-weight: 700;
  margin-top: 0.6em;
  margin-bottom: 0.3em;
  letter-spacing: -0.02em;
}
article[data-blank-doc] h2 {
  font-size: 1.5em;
  line-height: 1.25;
  font-weight: 600;
  margin-top: 0.5em;
  margin-bottom: 0.25em;
  letter-spacing: -0.01em;
}
article[data-blank-doc] h3 {
  font-size: 1.2em;
  line-height: 1.3;
  font-weight: 600;
  margin-top: 0.4em;
  margin-bottom: 0.2em;
}

article[data-blank-doc] p {
  margin-top: 1px;
  margin-bottom: 1px;
}

article[data-blank-doc] ul,
article[data-blank-doc] ol {
  padding-left: 1.6em;
}
article[data-blank-doc] li {
  padding: 2px 0;
}
article[data-blank-doc] ul > li {
  list-style-type: disc;
}
article[data-blank-doc] ol > li {
  list-style-type: decimal;
}

/* Indented list items + todos. Persisted via data-indent on the element
   in the shell HTML (set by indentRegion server action). Only one nested
   level for v1 — beyond that the visual stops being useful at 740px max
   width and Notion's 6-level deep behavior isn't worth the structural
   restructuring of nesting <ul> inside <li>. */
article[data-blank-doc] li[data-indent="1"] { margin-left: 24px; }
article[data-blank-doc] li[data-indent="2"] { margin-left: 48px; }
article[data-blank-doc] li[data-indent="3"] { margin-left: 72px; }
article[data-blank-doc] div.todo[data-indent="1"] { margin-left: 24px; }
article[data-blank-doc] div.todo[data-indent="2"] { margin-left: 48px; }
article[data-blank-doc] div.todo[data-indent="3"] { margin-left: 72px; }

article[data-blank-doc] blockquote {
  border-left: 3px solid #c96442;
  padding: 6px 0 6px 16px;
  margin: 8px 0;
  font-style: italic;
  color: #1a1915;
  background: rgba(244, 233, 212, 0.4);
  border-radius: 0 4px 4px 0;
}

article[data-blank-doc] hr {
  border: none;
  border-top: 1px solid rgba(55, 53, 47, 0.16);
  margin: 12px 0;
  padding: 0;
  min-height: 0;
}

article[data-blank-doc] pre {
  background: rgb(247, 246, 243);
  border-radius: 6px;
  padding: 16px 18px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
  font-size: 0.85em;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre;
}

article[data-blank-doc] :not(pre) > code {
  background: rgba(135, 131, 120, 0.15);
  color: #eb5757;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
  font-size: 0.86em;
  padding: 2px 5px;
  border-radius: 3px;
}

/* Callout — uses the app's --callout-amber-bg (#f4e9d4) so it matches
   the orange-tinged accent palette used elsewhere (admin badges,
   accent-soft pills). Border on the leading edge is the same Source-
   Serif-style emphasis used by the editor's blockquote. */
article[data-blank-doc] aside.callout {
  display: flex;
  gap: 12px;
  background: #f4e9d4;
  border-left: 3px solid #c96442;
  border-radius: 4px;
  padding: 14px 16px;
  margin: 8px 0;
}
article[data-blank-doc] aside.callout::before {
  content: "💡";
  font-size: 1.2em;
  line-height: 1.2;
  flex-shrink: 0;
}

/* Todo blocks. The checkbox is a contenteditable=false widget so the
   user's cursor naturally lands in the trailing <span>. The span gets
   most of the row width via flex:1 so clicks anywhere on the line drop
   into the editable text. */
article[data-blank-doc] div.todo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 2px 0;
}
article[data-blank-doc] div.todo > input[type="checkbox"] {
  margin-top: 0.4em;
  flex-shrink: 0;
  cursor: pointer;
  /* user-select:none keeps the browser from including the checkbox in
     a click-drag text selection, and -webkit-user-modify:read-only is
     an extra belt for Safari which sometimes ignores contenteditable=
     "false" on void elements inside an editable parent. */
  user-select: none;
  -webkit-user-modify: read-only;
}
article[data-blank-doc] div.todo > span {
  flex: 1;
  min-width: 0;
  outline: none;
}
/* Strikethrough fired by the checkbox's :checked state — the click
   handler in shadow-dom-viewer mirrors the .checked property to the
   "checked" attribute so the state persists across shell rebuilds and
   reloads. CSS sibling selector picks it up without any data-attribute
   plumbing. */
article[data-blank-doc] div.todo > input[type="checkbox"]:checked + span {
  color: rgba(55, 53, 47, 0.4);
  text-decoration: line-through;
}

article[data-blank-doc] figure {
  margin: 8px 0;
}
article[data-blank-doc] figure img {
  max-width: 100%;
  height: auto;
  border-radius: 4px;
}
article[data-blank-doc] figure video {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
  background: #111;
}
/* Upload-in-progress pulse. The optimistic image render uses a
   data: URL so the user sees the image in <50ms; the background
   upload swaps the src to a Supabase public URL once it completes.
   While the data: URL is still showing, animate a faint opacity
   pulse so the user has feedback that something is in flight.
   Selector: img with a src starting with "data:" — public URLs
   from Supabase never match this. */
@keyframes html-docs-upload-pulse {
  0%, 100% { opacity: 1; }
  50%      { opacity: 0.7; }
}
article[data-blank-doc] figure img[src^="data:"] {
  animation: html-docs-upload-pulse 1.4s ease-in-out infinite;
}
/* Empty figure (image block awaiting URL) — show a hint so the slot
   isn't a confusingly-blank line. Disappears the moment img has a src. */
article[data-blank-doc] figure:has(img:not([src])),
article[data-blank-doc] figure:has(img[src=""]) {
  border: 1px dashed rgba(55, 53, 47, 0.18);
  border-radius: 6px;
  padding: 28px 16px;
  text-align: center;
  color: rgba(55, 53, 47, 0.45);
}
article[data-blank-doc] figure:has(img:not([src]))::before,
article[data-blank-doc] figure:has(img[src=""])::before {
  content: "Image — paste a URL via the ⋮ menu";
  font-size: 0.9em;
}

/* Tables */
article[data-blank-doc] table {
  width: 100%;
  border-collapse: collapse;
  table-layout: auto;
  margin: 12px 0;
  font-size: 0.92em;
}
article[data-blank-doc] th,
article[data-blank-doc] td {
  padding: 10px 14px;
  border: 1px solid rgba(55, 53, 47, 0.12);
  vertical-align: top;
  min-width: 80px;
  text-align: left;
}
article[data-blank-doc] th {
  font-weight: 600;
  background: rgba(55, 53, 47, 0.04);
}
article[data-blank-doc] tr:hover td {
  background: rgba(55, 53, 47, 0.02);
}
article[data-blank-doc] iframe {
  width: 100%;
  border: 1px solid rgba(55, 53, 47, 0.12);
  border-radius: 6px;
  min-height: 360px;
  background: #fff;
}
/* Empty embed (iframe with no/about:blank src) — same dashed-placeholder
   treatment as image. */
article[data-blank-doc] iframe[src="about:blank"],
article[data-blank-doc] iframe:not([src]) {
  border-style: dashed;
  border-color: rgba(55, 53, 47, 0.18);
  background: transparent;
  min-height: 80px;
}

article[data-blank-doc] a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: rgba(55, 53, 47, 0.35);
  text-underline-offset: 2px;
}

article[data-blank-doc] strong {
  font-weight: 600;
}

/* ─── Editable region chrome ────────────────────────────────────────
   Blank docs read as a clean canvas — no background tint or border on
   hover/focus the way the imported-doc renderer needs. The base
   shadow-dom-viewer.tsx adds those for imported HTML; here we override
   them back to invisible. */
article[data-blank-doc] [data-editable-region]:hover,
article[data-blank-doc] [data-editable-region]:focus,
article[data-blank-doc] [data-editable-region].active {
  background-color: transparent;
  outline: none;
}

/* ─── Empty-block placeholders ──────────────────────────────────────
   Two strategies live side by side here:
     • Plain paragraphs: hide the placeholder until the block is
       focused. The "Type '/' for commands" hint is useful when the
       user means to start typing, but lining the doc with placeholders
       on every empty block feels noisy and breaks the "blank space"
       expectation new blocks should have.
     • Typed blocks (heading, quote, list, todo, callout, code): always
       show the type label when empty. Without it the user can't tell a
       blank H1 from a blank paragraph.
   pointer-events:none on every placeholder so a click on the empty
   block targets the contenteditable region itself, not the pseudo-
   element. */
article[data-blank-doc] [data-editable-region]:empty::before {
  pointer-events: none;
  font-style: normal;
  color: rgba(55, 53, 47, 0.35);
}

/* Plain paragraph: only on focus. */
article[data-blank-doc] p[data-editable-region]:empty::before {
  content: "";
}
article[data-blank-doc] p[data-editable-region]:empty:focus::before {
  content: "Start typing, or press '/' to add headings, lists, images, tables, and tools";
}
/* Discoverability (issues #2 & #3): the FIRST empty paragraph of a fresh
   blank doc shows a starter hint even before focus, so a new document is
   never a blank canvas with no guidance. Other empty paragraphs stay
   quiet (hint only on focus, above). */
article[data-blank-doc] > p[data-editable-region]:first-child:empty::before {
  content: "Start typing, or press '/' to add headings, lists, images, tables, and tools";
}

/* Typed blocks: show the type label always (when empty). */
article[data-blank-doc] h1[data-editable-region]:empty::before { content: "Heading 1"; }
article[data-blank-doc] h2[data-editable-region]:empty::before { content: "Heading 2"; }
article[data-blank-doc] h3[data-editable-region]:empty::before { content: "Heading 3"; }
article[data-blank-doc] blockquote[data-editable-region]:empty::before { content: "Quote"; }
article[data-blank-doc] li[data-editable-region]:empty::before { content: "List"; }
article[data-blank-doc] aside.callout[data-editable-region]:empty::before { content: "Callout"; }
article[data-blank-doc] pre[data-editable-region]:empty::before { content: "Code"; }
/* Todo: the placeholder should hint inside the inner span (the
   editable surface), not the wrapping div which always has children
   (the checkbox + span). */
article[data-blank-doc] div.todo > span:empty::before {
  content: "To-do";
  color: rgba(55, 53, 47, 0.35);
  pointer-events: none;
  font-style: normal;
}

/* Divider, image, embed: no placeholder. <hr> is a void element and
   the user can't click into it anyway; a "Click to edit..." prompt
   is misleading. The figure / iframe rules above already handle
   their own empty-state hints. */
article[data-blank-doc] hr[data-editable-region]:empty::before,
article[data-blank-doc] figure[data-editable-region]:empty::before,
article[data-blank-doc] iframe[data-editable-region]:empty::before,
article[data-blank-doc] table[data-editable-region]:empty::before {
  content: none;
  display: none;
}

/* ─── Table editable region chrome ──────────────────────────────────
   Tables are insertOnly regions — the whole <table> element is the
   region, with its innerHTML (thead + tbody) stored as region content.
   Individual th/td cells are contenteditable so the user can type in
   each cell, but the region key sits on the <table> wrapper. */
article[data-blank-doc] table[data-editable-region] th,
article[data-blank-doc] table[data-editable-region] td {
  outline: none;
}
article[data-blank-doc] table[data-editable-region] th:focus,
article[data-blank-doc] table[data-editable-region] td:focus {
  background: rgba(201, 100, 66, 0.06);
}
article[data-blank-doc] table[data-editable-region] th:empty::before,
article[data-blank-doc] table[data-editable-region] td:empty::before {
  content: "\\00a0";
  color: rgba(55, 53, 47, 0.25);
}
`

/**
 * Google-Docs-style canvas ("Docs style") — override layer for blank docs
 * created with data-canvas="gdoc" on the article. Every selector includes
 * the attribute, so these rules are inert for Notion-style docs; ordering
 * (after the base) plus the extra attribute selector means they win the
 * cascade where both match. A continuous white paper sheet — deliberately
 * NO pagination.
 */
const GDOC_CANVAS_OVERRIDES = `
/* ─── Backdrop: gray workspace behind the sheet ─────────────────────
   :has() is already a dependency of this stylesheet (empty-figure rules
   above). The body variant covers iframe/export/beautify-source
   contexts where the sheet is injected into a full page instead of a
   shadow root — body:has() (0-1-1) outranks the element-selector
   body{} fallback appended by wrapBlankDocStylesIfNeeded. */
:host:has(article[data-blank-doc][data-canvas="gdoc"]),
.shadow-content:has(article[data-blank-doc][data-canvas="gdoc"]) {
  background: #f8f9fa;
}
body:has(article[data-blank-doc][data-canvas="gdoc"]) {
  background: #f8f9fa;
  color: #000;
}

/* ─── Paper sheet: continuous 8.5in-wide white page ─────────────────
   816px = 8.5in @ 96dpi; 96px padding = 1in margins. Font sizes in pt
   to mirror Google Docs' defaults (11pt body). */
article[data-blank-doc][data-canvas="gdoc"] {
  max-width: 816px;
  margin: 16px auto 0;
  padding: 96px 96px 200px;
  background: #fff;
  box-shadow: 0 1px 3px 1px rgba(60, 64, 67, 0.15);
  font-family: Arial, Helvetica, sans-serif;
  font-size: 11pt;
  line-height: 1.15;
  color: #000;
}
@media (max-width: 640px) {
  article[data-blank-doc][data-canvas="gdoc"] {
    margin: 0;
    padding: 32px 24px 120px;
    box-shadow: none;
  }
}
@media print {
  article[data-blank-doc][data-canvas="gdoc"] {
    margin: 0;
    box-shadow: none;
  }
}

/* Block rhythm — Google's tight defaults. */
article[data-blank-doc][data-canvas="gdoc"] > * {
  padding: 1px 2px;
  min-height: 1.15em;
}
article[data-blank-doc][data-canvas="gdoc"] > * + * {
  margin-top: 0;
}

/* Headings: Arial regular weight, Google Docs scale (H1 20pt / H2 16pt /
   H3 14pt gray). Undo the base's serif family + negative tracking. */
article[data-blank-doc][data-canvas="gdoc"] h1,
article[data-blank-doc][data-canvas="gdoc"] h2,
article[data-blank-doc][data-canvas="gdoc"] h3 {
  font-family: Arial, Helvetica, sans-serif;
  font-weight: 400;
  letter-spacing: normal;
  line-height: 1.15;
}
article[data-blank-doc][data-canvas="gdoc"] h1 {
  font-size: 20pt;
  margin-top: 20pt;
  margin-bottom: 6pt;
}
article[data-blank-doc][data-canvas="gdoc"] h2 {
  font-size: 16pt;
  margin-top: 18pt;
  margin-bottom: 6pt;
}
article[data-blank-doc][data-canvas="gdoc"] h3 {
  font-size: 14pt;
  color: #434343;
  margin-top: 16pt;
  margin-bottom: 4pt;
}

/* Links: Google blue, full-strength underline. */
article[data-blank-doc][data-canvas="gdoc"] a {
  color: #1155cc;
  text-decoration-color: currentColor;
}

/* Warm-palette blocks re-tinted neutral / Google-blue for white paper. */
article[data-blank-doc][data-canvas="gdoc"] blockquote {
  border-left: 3px solid #dadce0;
  background: #f8f9fa;
  color: #444746;
}
article[data-blank-doc][data-canvas="gdoc"] hr {
  border-top: 1px solid #dadce0;
}
article[data-blank-doc][data-canvas="gdoc"] pre {
  background: #f8f9fa;
  border: 1px solid #e8eaed;
}
article[data-blank-doc][data-canvas="gdoc"] :not(pre) > code {
  background: #f1f3f4;
  color: #c5221f;
}
article[data-blank-doc][data-canvas="gdoc"] aside.callout {
  background: #e8f0fe;
  border-left-color: #1a73e8;
}
article[data-blank-doc][data-canvas="gdoc"] th,
article[data-blank-doc][data-canvas="gdoc"] td {
  border-color: #dadce0;
}
article[data-blank-doc][data-canvas="gdoc"] th {
  background: #f8f9fa;
}
article[data-blank-doc][data-canvas="gdoc"] tr:hover td {
  background: rgba(60, 64, 67, 0.03);
}
article[data-blank-doc][data-canvas="gdoc"] table[data-editable-region] th:focus,
article[data-blank-doc][data-canvas="gdoc"] table[data-editable-region] td:focus {
  background: rgba(26, 115, 232, 0.06);
}
article[data-blank-doc][data-canvas="gdoc"] div.todo > input[type="checkbox"]:checked + span {
  color: rgba(0, 0, 0, 0.4);
}

/* Placeholders: neutral gray on white (content: rules inherit from the
   base layer unchanged). */
article[data-blank-doc][data-canvas="gdoc"] [data-editable-region]:empty::before,
article[data-blank-doc][data-canvas="gdoc"] div.todo > span:empty::before {
  color: rgba(0, 0, 0, 0.35);
}
`

export const BLANK_DOC_STYLESHEET = NOTION_BASE + GDOC_CANVAS_OVERRIDES
