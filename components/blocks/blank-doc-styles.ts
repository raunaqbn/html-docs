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
:host, .shadow-content {
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI",
    Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #1f1f1f;
  background: #ffffff;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

article[data-blank-doc] {
  max-width: 740px;
  margin: 0 auto;
  padding: 64px 56px 200px;
  font-size: 16px;
  line-height: 1.6;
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

article[data-blank-doc] h1 {
  font-size: 2.25em;
  line-height: 1.2;
  font-weight: 700;
  margin-top: 32px;
  margin-bottom: 4px;
  letter-spacing: -0.02em;
}
article[data-blank-doc] h2 {
  font-size: 1.625em;
  line-height: 1.25;
  font-weight: 600;
  margin-top: 28px;
  margin-bottom: 2px;
  letter-spacing: -0.01em;
}
article[data-blank-doc] h3 {
  font-size: 1.25em;
  line-height: 1.3;
  font-weight: 600;
  margin-top: 20px;
  margin-bottom: 2px;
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
  border-left: 3px solid currentColor;
  padding: 4px 0 4px 14px;
  margin: 4px 0;
  font-style: normal;
  color: #1f1f1f;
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

article[data-blank-doc] aside.callout {
  display: flex;
  gap: 10px;
  background: rgb(247, 246, 243);
  border-radius: 6px;
  padding: 16px 18px;
  margin: 4px 0;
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
