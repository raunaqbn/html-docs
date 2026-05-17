import { marked } from 'marked'

/**
 * Convert a markdown string into a complete, self-contained HTML document.
 *
 * The agent-facing import endpoint accepts markdown for convenience (agents
 * often emit markdown), but HTML-Docs renders documents as HTML. We wrap the
 * converted body in a minimal HTML5 shell whose styles are entirely inline —
 * no CDN dependency — so the result renders consistently and `parseHtml` can
 * carve it into editable regions like any other import.
 */
export function markdownToHtmlDoc(markdown: string, title: string): string {
  const body = marked.parse(markdown, { async: false }) as string
  const safeTitle = escapeHtml(title)

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
  :root { color-scheme: light; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.65;
    color: #1f2328;
    background: #ffffff;
    max-width: 760px;
    margin: 0 auto;
    padding: 56px 24px 96px;
    font-size: 16px;
  }
  h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.6em 0 0.6em; font-weight: 600; }
  h1 { font-size: 2em; margin-top: 0; }
  h2 { font-size: 1.5em; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.3em; }
  h3 { font-size: 1.25em; }
  p, ul, ol, blockquote, table, pre { margin: 0 0 1em; }
  a { color: #0969da; }
  ul, ol { padding-left: 1.6em; }
  li { margin: 0.25em 0; }
  blockquote {
    margin-left: 0;
    padding: 0.2em 1em;
    color: #57606a;
    border-left: 4px solid #d0d7de;
  }
  code {
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 0.875em;
    background: #f6f8fa;
    padding: 0.2em 0.4em;
    border-radius: 6px;
  }
  pre {
    background: #f6f8fa;
    padding: 16px;
    border-radius: 8px;
    overflow: auto;
  }
  pre code { background: none; padding: 0; font-size: 0.875em; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #d0d7de; padding: 6px 13px; text-align: left; }
  th { background: #f6f8fa; font-weight: 600; }
  img { max-width: 100%; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 2em 0; }
</style>
</head>
<body>
${body}
</body>
</html>`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
