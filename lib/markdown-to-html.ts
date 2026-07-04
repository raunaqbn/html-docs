import { marked } from 'marked'

/**
 * Convert a markdown string into a complete, self-contained HTML document.
 *
 * The agent-facing import endpoint and the site-sync pipeline accept
 * markdown for convenience (agents and repos emit markdown), but HTML-Docs
 * renders documents as HTML. We wrap the converted body in an HTML5 shell
 * whose styles are entirely inline — no CDN dependency — so the result
 * renders consistently and `parseHtml` can carve it into editable regions
 * like any other import.
 *
 * The shell ships the product design system (paper / ink / citron — the
 * same tokens as app/globals.css and the injected site chrome) as STATIC
 * CSS. Deliberately deterministic: no LLM beautify pass here, because this
 * is also the CI-sync path where hash-idempotence, speed, and
 * reproducibility matter. Styling is a stylesheet's job; AI restyling
 * stays an explicit opt-in (Beautify / /api/convert).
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
    /* Paper, Ink & Citron — mirrors app/globals.css + the site chrome */
    --bg: #fafaf7;
    --ink: #151513;
    --soft: #55514b;
    --muted: #8b867d;
    --hairline: rgba(21, 21, 19, 0.10);
    --surface: #f1f1ea;
    --wash: #f2edc0;
    --mark: #f0dc55;
    --display: "Source Serif 4", "Iowan Old Style", Charter, Georgia, "Times New Roman", serif;
    --body: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    --mono: "JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body {
    font-family: var(--body);
    line-height: 1.65;
    color: var(--ink);
    background: var(--bg);
    max-width: 860px;
    margin: 0 auto;
    padding: 64px 32px 112px;
    font-size: 16px;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4, h5, h6 {
    font-family: var(--display);
    line-height: 1.18;
    margin: 1.8em 0 0.5em;
    font-weight: 400;
    letter-spacing: -0.01em;
  }
  h1 { font-size: 2.5em; margin-top: 0; line-height: 1.1; }
  h2 {
    font-size: 1.65em;
    border-bottom: 1px solid var(--hairline);
    padding-bottom: 0.3em;
  }
  h3 { font-size: 1.28em; }
  h4 { font-size: 1.05em; font-family: var(--body); font-weight: 600; }
  p, ul, ol, blockquote, table, pre { margin: 0 0 1.15em; }
  p, li { color: var(--soft); }
  p { max-width: 68ch; }
  h1 + p:first-of-type { font-size: 1.08em; }
  a {
    color: var(--ink);
    font-weight: 500;
    text-decoration-line: underline;
    text-decoration-color: var(--mark);
    text-decoration-thickness: 2px;
    text-underline-offset: 3px;
  }
  a:hover { background: var(--wash); }
  ul, ol { padding-left: 1.5em; }
  li { margin: 0.3em 0; }
  li::marker { color: var(--muted); }
  mark { background: var(--mark); padding: 0 2px; }
  blockquote {
    margin-left: 0;
    padding: 0.5em 1.2em;
    color: var(--soft);
    border-left: 3px solid var(--mark);
    background: var(--wash);
    border-radius: 0 8px 8px 0;
  }
  blockquote p:last-child { margin-bottom: 0; }
  code {
    font-family: var(--mono);
    font-size: 0.85em;
    background: var(--surface);
    padding: 0.16em 0.4em;
    border-radius: 4px;
    border: 1px solid var(--hairline);
    color: var(--ink);
  }
  pre {
    background: #232320;
    color: #e8e8e2;
    padding: 18px 20px;
    border-radius: 10px;
    overflow: auto;
    line-height: 1.55;
  }
  pre code { background: none; padding: 0; border: none; font-size: 0.85em; color: inherit; }
  table { border-collapse: collapse; width: 100%; font-size: 0.95em; }
  th, td { border-bottom: 1px solid var(--hairline); padding: 9px 14px; text-align: left; vertical-align: top; }
  td { color: var(--soft); }
  th {
    font-weight: 600;
    font-family: var(--body);
    text-transform: uppercase;
    letter-spacing: 0.07em;
    font-size: 0.76em;
    color: var(--muted);
    border-bottom: 1px solid rgba(21, 21, 19, 0.22);
  }
  tr:hover td { background: rgba(21, 21, 19, 0.02); }
  img { max-width: 100%; border-radius: 8px; border: 1px solid var(--hairline); }
  hr { border: none; border-top: 1px solid var(--hairline); margin: 2.4em 0; }
  strong { font-weight: 600; color: var(--ink); }
  kbd {
    font-family: var(--mono);
    font-size: 0.8em;
    background: var(--surface);
    border: 1px solid rgba(21, 21, 19, 0.22);
    border-bottom-width: 2px;
    border-radius: 5px;
    padding: 0.1em 0.45em;
  }
  @media (max-width: 720px) {
    body { padding: 40px 20px 80px; font-size: 15px; }
    h1 { font-size: 2em; }
    h2 { font-size: 1.4em; }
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
