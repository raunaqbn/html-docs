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
 */
export const BLANK_DOC_STYLESHEET = `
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
}

article[data-blank-doc] {
  max-width: 740px;
  margin: 0 auto;
  padding: 64px 56px 200px;
  font-size: 16px;
  line-height: 1.65;
  background: #faf9f5;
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
/* Heading spacing tuned to Notion. The previous values (mt 36/32/24)
   created a noticeable empty band around every heading; Notion stays
   tight (~1.4em top, almost nothing below) so the heading reads as a
   label for the next block, not a section divider. */
article[data-blank-doc] h1 {
  font-size: 2em;
  line-height: 1.2;
  font-weight: 700;
  margin-top: 1.4em;
  margin-bottom: 0.15em;
  letter-spacing: -0.02em;
}
article[data-blank-doc] h2 {
  font-size: 1.5em;
  line-height: 1.25;
  font-weight: 600;
  margin-top: 1.2em;
  margin-bottom: 0.1em;
  letter-spacing: -0.01em;
}
article[data-blank-doc] h3 {
  font-size: 1.2em;
  line-height: 1.3;
  font-weight: 600;
  margin-top: 1em;
  margin-bottom: 0.1em;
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
}
article[data-blank-doc] div.todo[data-checked="true"] {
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

article[data-blank-doc] iframe {
  width: 100%;
  border: 1px solid rgba(55, 53, 47, 0.12);
  border-radius: 6px;
  min-height: 360px;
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

/* Empty-block placeholder hint. The contenteditable region styles live
   in shadow-dom-viewer.tsx; this just adds the Notion-flavored "type
   '/' for commands" prompt instead of the generic "Click to edit…". */
article[data-blank-doc] [data-editable-region]:empty::before {
  content: "Type '/' for commands";
  color: rgba(55, 53, 47, 0.4);
  font-style: normal;
  pointer-events: none;
}
`
