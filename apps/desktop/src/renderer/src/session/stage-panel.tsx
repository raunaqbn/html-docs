import { useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { StageContent } from '../../../shared/ipc-contract'

/**
 * The deliverable hero. Sources, best first:
 * 1. Hook-written canvas mirror HTML (the exact fragment the cloud canvas
 *    shows — agent-authored SVG diagrams included), rendered in a sandboxed
 *    iframe so scripts never run and styles never leak.
 * 2. Plan-mode markdown captured from the transcript, rendered natively.
 * 3. An empty state.
 */
export function StagePanel({
  stage,
  planMarkdown,
  docHtml,
  docLabel,
}: {
  stage: StageContent | null
  planMarkdown: string | null
  /** Full vault-doc HTML (in-app sessions' plans/debriefs) — rendered as-is. */
  docHtml?: string | null
  docLabel?: string
}) {
  if (docHtml) {
    return <StageFrame html={docHtml} fullDocument label={docLabel ?? 'Deliverable'} />
  }
  if (stage?.html) {
    return <StageFrame html={stage.html} label={stage.source === 'debrief' ? 'Debrief' : 'Deliverable'} />
  }
  if (planMarkdown) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-2xl px-8 py-7">
          <p className="mb-4 border-b border-hairline-soft pb-3 text-[9.5px] font-bold uppercase tracking-[0.15em] text-clay">
            Plan mode
          </p>
          <div className="stage-prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{planMarkdown}</ReactMarkdown>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="flex h-full items-center justify-center">
      <p className="max-w-xs text-center text-sm italic leading-relaxed text-ink-3">
        The agent's current deliverable — a plan, an architecture sketch, findings — renders here as
        it works.
      </p>
    </div>
  )
}

/** Quiet-system shell CSS injected around hook-written fragments so they
 *  render exactly like the cloud canvas stage (cv-* helpers, pf-* rail,
 *  serif headings). Kept in sync with .claude/canvas/template.html. */
const STAGE_SHELL_CSS = `
  :root{--surface:#FAF8F3;--ink:#1E1B16;--ink-2:#4A4540;--ink-3:#8A857C;--line:#D8D3C7;
    --line-soft:#E8E3D8;--accent:#BC5B3C;--accent-light:#F4E8E3;--green:#3B8456;--green-light:#E2EFE8}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14.5px;
    line-height:1.65;color:var(--ink-2);background:#fff;padding:28px 32px}
  h2{font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:24px;color:var(--ink);margin:0 0 14px;line-height:1.2}
  h3{font-size:10.5px;font-weight:700;letter-spacing:.13em;text-transform:uppercase;color:var(--ink-3);margin:22px 0 8px}
  h4{font-size:14.5px;font-weight:600;color:var(--ink);margin:16px 0 4px}
  p{margin:0 0 10px}
  ul,ol{padding-left:20px;margin:8px 0 14px}
  li{margin:4px 0}
  strong{font-weight:600;color:var(--ink)}
  code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;background:var(--line-soft);padding:1px 5px;border-radius:3px}
  pre{background:#1A1714;color:#DDD9D1;font-family:ui-monospace,Menlo,monospace;font-size:12px;
    padding:16px 20px;border-radius:8px;overflow-x:auto;margin:14px 0}
  pre code{background:none;padding:0;color:inherit}
  hr{border:none;border-top:1px solid var(--line);margin:20px 0}
  svg{display:block;max-width:100%}
  .cv-eyebrow{font-size:9.5px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:var(--accent);
    display:block;margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--line-soft)}
  .cv-flow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:16px 0}
  .cv-fbox{border:1.5px solid var(--ink-3);border-radius:6px;padding:7px 14px;font-size:12.5px;
    font-weight:600;color:var(--ink-2);background:var(--surface)}
  .cv-fbox.hot{border-color:var(--accent);color:var(--accent);background:var(--accent-light)}
  .cv-fbox.done{border-color:var(--green);color:var(--green);background:var(--green-light)}
  .cv-farrow{color:var(--ink-3);font-size:16px;flex-shrink:0}
  .cv-flabel{display:block;font-size:9.5px;color:var(--ink-3);text-align:center;margin-top:3px}
  .cv-stack{border-left:2px solid var(--line);margin:14px 0 14px 4px;padding-left:16px;display:flex;flex-direction:column;gap:6px}
  .cv-stack .cv-fbox{display:inline-block}
`

function StageFrame({
  html,
  label,
  fullDocument = false,
}: {
  html: string
  label: string
  /** True when html is already a complete document (vault docs). */
  fullDocument?: boolean
}) {
  const srcDoc = useMemo(
    () =>
      fullDocument
        ? html
        : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${STAGE_SHELL_CSS}</style></head><body>${html}</body></html>`,
    [html, fullDocument],
  )
  return (
    <div className="flex h-full flex-col">
      <p className="px-6 pt-4 text-[9.5px] font-bold uppercase tracking-[0.15em] text-clay">
        {label}
      </p>
      <iframe
        // sandbox with no allowances: scripts, forms, and navigation are all
        // blocked — agent-authored HTML renders as inert content.
        sandbox=""
        srcDoc={srcDoc}
        title="Session deliverable"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  )
}
