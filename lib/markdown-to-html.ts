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
  :root {
    color-scheme: light;
    --bg: #faf8f3;
    --ink: #1f1b16;
    --muted: #6b6259;
    --accent: #9a3b2e;
    --hairline: #e3ddd1;
    --surface: #f4efe5;
    --display: "Iowan Old Style", "Source Serif Pro", Charter, Georgia, "Times New Roman", serif;
    --body: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    --mono: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body {
    font-family: var(--body);
    line-height: 1.65;
    color: var(--ink);
    background: var(--bg);
    max-width: 1040px;
    margin: 0 auto;
    padding: 72px 32px 112px;
    font-size: 16px;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4, h5, h6 {
    font-family: var(--display);
    line-height: 1.18;
    margin: 1.8em 0 0.5em;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  h1 { font-size: 2.6em; margin-top: 0; line-height: 1.08; }
  h2 {
    font-size: 1.7em;
    border-bottom: 1px solid var(--hairline);
    padding-bottom: 0.28em;
  }
  h3 { font-size: 1.3em; }
  h4 { font-size: 1.08em; }
  p, ul, ol, blockquote, table, pre { margin: 0 0 1.15em; }
  p { max-width: 72ch; }
  a {
    color: var(--accent);
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
  }
  ul, ol { padding-left: 1.5em; }
  li { margin: 0.3em 0; }
  li::marker { color: var(--muted); }
  blockquote {
    margin-left: 0;
    padding: 0.4em 1.2em;
    color: var(--muted);
    border-left: 3px solid var(--accent);
    background: var(--surface);
    font-style: italic;
  }
  code {
    font-family: var(--mono);
    font-size: 0.86em;
    background: var(--surface);
    padding: 0.18em 0.42em;
    border-radius: 5px;
    border: 1px solid var(--hairline);
  }
  pre {
    background: #211d18;
    color: #f3ede1;
    padding: 18px 20px;
    border-radius: 10px;
    overflow: auto;
    line-height: 1.5;
  }
  pre code { background: none; padding: 0; border: none; font-size: 0.86em; color: inherit; }
  table { border-collapse: collapse; width: 100%; font-size: 0.95em; }
  th, td { border: 1px solid var(--hairline); padding: 9px 14px; text-align: left; }
  th {
    background: var(--surface);
    font-weight: 600;
    font-family: var(--body);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-size: 0.82em;
    color: var(--muted);
  }
  img { max-width: 100%; border-radius: 8px; }
  hr { border: none; border-top: 1px solid var(--hairline); margin: 2.4em 0; }
  strong { font-weight: 650; }
  @media (max-width: 720px) {
    body { padding: 44px 20px 80px; font-size: 15px; }
    h1 { font-size: 2.1em; }
    h2 { font-size: 1.45em; }
  }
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
