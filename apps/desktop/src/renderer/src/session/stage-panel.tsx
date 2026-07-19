import { useEffect, useMemo, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { StageContent } from '../../../shared/ipc-contract'

export type StageAction = { action: string; text: string }

/** One artifact in the session canvas: a live Status doc, a (preserved) Plan,
 *  or final Results — each a self-contained HTML document. The canvas shows
 *  these as tabs so no artifact ever overwrites another (the original plan
 *  stays visible while a live Status tab tracks execution). */
export type StageTab = {
  id: string
  kind: 'status' | 'plan' | 'summary' | 'diff'
  label: string
  html: string
  /** True (default) when html is a complete document; false for a hook
   *  fragment that needs the shared shell CSS wrapped around it. */
  fullDocument?: boolean
}

const TAB_DOT: Record<StageTab['kind'], string> = {
  status: 'bg-moss',
  plan: 'bg-accent',
  summary: 'bg-amber-500',
  diff: 'bg-sky-500',
}

/**
 * The deliverable hero. When `tabs` is provided it renders the tabbed canvas
 * (Status / Plan / Results artifacts). Otherwise it falls back to a single
 * source, best first:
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
  onAction,
  tabs,
  activeTabId,
  onTabChange,
}: {
  stage: StageContent | null
  planMarkdown: string | null
  /** Full vault-doc HTML (in-app sessions' plans/debriefs) — rendered as-is. */
  docHtml?: string | null
  docLabel?: string
  /** Fired when the user clicks a generative-UI button (data-hd-action). */
  onAction?: (a: StageAction) => void
  /** When present, render the tabbed canvas instead of a single source. */
  tabs?: StageTab[]
  activeTabId?: string
  onTabChange?: (id: string) => void
}) {
  if (tabs && tabs.length > 0) {
    const active = tabs.find((t) => t.id === activeTabId) ?? tabs[0]
    const visibleTabs = active.id === 'status'
      ? [active]
      : tabs.filter((tab) => tab.id === 'status' || tab.id === active.id)
    return (
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-1 border-b border-hairline bg-surface px-3 pt-2">
          {visibleTabs.map((t) => {
            const on = t.id === active.id
            return (
              <button
                key={t.id}
                onClick={() => onTabChange?.(t.id)}
                className={`flex items-center gap-2 rounded-t-md border border-b-0 px-3.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                  on
                    ? 'border-hairline bg-card text-ink'
                    : 'border-transparent text-ink-3 hover:text-ink-2'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${TAB_DOT[t.kind]}`} />
                {t.label}
              </button>
            )
          })}
        </div>
        <div className="min-h-0 flex-1">
          <StageFrame
            key={active.id}
            html={active.html}
            fullDocument={active.fullDocument !== false}
            label={active.label}
            showLabel={false}
            onAction={onAction}
          />
        </div>
      </div>
    )
  }
  if (docHtml) {
    return <StageFrame html={docHtml} fullDocument label={docLabel ?? 'Deliverable'} onAction={onAction} />
  }
  if (stage?.html) {
    return (
      <StageFrame
        html={stage.html}
        label={stage.source === 'debrief' ? 'Debrief' : 'Deliverable'}
        onAction={onAction}
      />
    )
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
    --line-soft:#E8E3D8;--accent:#9A7D00;--accent-light:#F4EFC0;--green:#3B8456;--green-light:#E2EFE8}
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
  figure{margin:18px 0 22px}figure img{display:block;width:100%;max-height:440px;object-fit:cover;
    border:1px solid var(--line-soft);border-radius:10px;background:var(--surface)}
  figcaption{margin-top:7px;font-size:11px;color:var(--ink-3);text-align:center}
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
  @keyframes glow{0%{transform:scale(.6);opacity:1}100%{transform:scale(1.5);opacity:0}}
  @keyframes ring{0%{box-shadow:0 0 0 0 rgba(154,125,0,.4)}60%{box-shadow:0 0 0 5px rgba(154,125,0,0)}100%{box-shadow:0 0 0 0 rgba(154,125,0,0)}}
  @media(prefers-reduced-motion:reduce){.cv-track-now .dot::after,.cv-tk-dot.doing{animation:none}}
  /* live stage tracker (hero) */
  .cv-track{margin:6px 0 4px}
  .cv-track-now{display:flex;align-items:center;gap:11px;margin-bottom:22px;background:var(--accent-light);
    border:1px solid rgba(154,125,0,.3);border-radius:8px;padding:11px 15px}
  .cv-track-now .dot{width:9px;height:9px;border-radius:50%;background:var(--accent);flex-shrink:0;position:relative}
  .cv-track-now .dot::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:1.5px solid rgba(154,125,0,.4);animation:glow 1.9s ease-out infinite}
  .cv-track-now .lbl{font-size:9.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);flex-shrink:0}
  .cv-track-now .txt{font-size:12.5px;color:var(--ink-2);font-family:ui-monospace,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cv-track-step{display:flex;gap:14px}
  .cv-tk-mcol{display:flex;flex-direction:column;align-items:center;flex-shrink:0;width:22px}
  .cv-tk-dot{width:22px;height:22px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center}
  .cv-tk-dot.done{background:var(--green)}
  .cv-tk-dot.doing{border:2.5px solid var(--accent);animation:ring 2s ease-out infinite}
  .cv-tk-dot.todo{border:2px solid var(--line)}
  .cv-tk-line{flex:1;width:2px;background:var(--line);min-height:14px;margin:4px 0}
  .cv-tk-body{padding:1px 0 20px;min-width:0}
  .cv-tk-text{font-size:15px;font-weight:600;color:var(--ink);line-height:1.4}
  .cv-tk-text.done{color:var(--ink-3);text-decoration:line-through;font-weight:400}
  .cv-tk-text.todo{color:var(--ink-3);font-weight:400}
  .cv-tk-sub{font-size:12px;color:var(--accent);margin-top:3px;font-family:ui-monospace,Menlo,monospace}
  /* report: stat tiles + Report/Diff tabs */
  .cv-tiles{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0 24px}
  .cv-tile{flex:1;min-width:92px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:14px 16px}
  .cv-tile-n{font-family:Georgia,serif;font-size:26px;color:var(--ink);line-height:1}
  .cv-tile-n.add{color:var(--green)}
  .cv-tile-n.del{color:var(--accent)}
  .cv-tile-l{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);margin-top:7px}
  .cv-report{max-width:100%}
  .cv-tab-in{position:absolute;width:0;height:0;opacity:0;pointer-events:none}
  .cv-tabs{display:inline-flex;gap:4px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:4px;margin:4px 0 20px}
  .cv-tab{font-size:12px;font-weight:600;color:var(--ink-3);padding:6px 16px;border-radius:6px;cursor:pointer;user-select:none}
  .cv-tab-panel{display:none}
  #rpt-report:checked~.cv-tabs .t-report,#rpt-diff:checked~.cv-tabs .t-diff{background:#fff;color:var(--accent);box-shadow:0 1px 3px rgba(0,0,0,.06)}
  #rpt-report:checked~.cv-panel-report,#rpt-diff:checked~.cv-panel-diff{display:block}
  /* rich per-file code diff */
  .cv-codediff{font-family:ui-monospace,Menlo,monospace;font-size:12px;border:1px solid var(--line);border-radius:8px;overflow:hidden}
  .cv-df-file{border-top:1px solid var(--line-soft)}
  .cv-df-file:first-child{border-top:none}
  .cv-df-head{display:flex;align-items:center;gap:10px;background:var(--surface);padding:8px 12px;border-bottom:1px solid var(--line-soft)}
  .cv-df-path{font-weight:700;color:var(--ink);font-size:12px;word-break:break-all}
  .cv-df-stat{margin-left:auto;font-size:11px;white-space:nowrap}
  .cv-df-stat .add{color:var(--green);font-weight:700}
  .cv-df-stat .del{color:var(--accent);font-weight:700}
  .cv-df-body{overflow-x:auto}
  .cv-dl{display:block;white-space:pre;padding:0 12px;line-height:1.6}
  .cv-dl.add{background:var(--green-light);color:#1F5C39}
  .cv-dl.del{background:var(--accent-light);color:#9A4025}
  .cv-dl.meta{color:var(--ink-3);background:var(--surface)}
  .cv-dl.ctx{color:var(--ink-2)}
  .cv-df-more{color:var(--ink-3);font-size:11px;padding:7px 12px;font-style:italic}
`

/** Injected into the stage iframe: turns data-hd-action button clicks into
 *  postMessages to the parent, and gives those buttons a default citron look.
 *  Runs under sandbox="allow-scripts" WITHOUT allow-same-origin, so it can
 *  only postMessage — it cannot touch the app's DOM, storage, or cookies. */
/** Screenshot-harness escape hatch: capturePage composites cross-origin
 *  OOPIFs as blank, so screenshot runs relax the stage sandbox to
 *  same-origin. Set once at boot from debug.flags(); false in normal runs. */
let SCREENSHOT_MODE = false
void window.htmldocs?.debug.flags().then((f) => {
  SCREENSHOT_MODE = f.screenshotMode
})

const STAGE_BRIDGE = `<style>
  [data-hd-action]{background:#E5CF3A;color:#1E1B16;border:none;border-radius:6px;
    padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;margin:4px 8px 4px 0}
  [data-hd-action="message"],[data-hd-action="refine"]{background:#fff;color:#4A4540;border:1px solid #D8D3C7}
  [data-hd-action]:hover{filter:brightness(0.96)}
</style>
<script>
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-hd-action]');
    if(!b)return;
    e.preventDefault();
    parent.postMessage({source:'hd-stage',action:b.getAttribute('data-hd-action'),
      text:b.getAttribute('data-hd-text')||''},'*');
  });
</script>`

function StageFrame({
  html,
  label,
  fullDocument = false,
  showLabel = true,
  onAction,
}: {
  html: string
  label: string
  /** True when html is already a complete document (vault docs). */
  fullDocument?: boolean
  /** Suppress the clay label header (the tab strip already names the artifact). */
  showLabel?: boolean
  onAction?: (a: StageAction) => void
}) {
  const srcDoc = useMemo(() => {
    let body = fullDocument
      ? html
      : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${STAGE_SHELL_CSS}</style></head><body>${html}</body></html>`
    // Artifact docs are light-canvas by design (quiet system). When the app
    // chrome runs dark, its color-scheme propagates into the sandboxed
    // srcdoc frame and Chromium paints the canvas dark unless the document
    // declares its own scheme — so pin it to light when the doc doesn't.
    if (!body.includes('color-scheme')) {
      const pin = '<style>:root{color-scheme:light}</style>'
      body = body.includes('<head>') ? body.replace('<head>', `<head>${pin}`) : pin + body
    }
    // Append the bridge so data-hd-action buttons work regardless of source.
    return body.includes('</body>')
      ? body.replace('</body>', `${STAGE_BRIDGE}</body>`)
      : body + STAGE_BRIDGE
  }, [html, fullDocument])

  const onActionRef = useRef(onAction)
  onActionRef.current = onAction
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const d = e.data
      if (d && d.source === 'hd-stage' && typeof d.action === 'string') {
        onActionRef.current?.({ action: d.action, text: typeof d.text === 'string' ? d.text : '' })
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  return (
    <div className="flex h-full flex-col">
      {showLabel && (
        <p className="px-6 pt-4 text-[9.5px] font-bold uppercase tracking-[0.15em] text-clay">
          {label}
        </p>
      )}
      <iframe
        // allow-scripts only (no allow-same-origin): the injected bridge can
        // postMessage to us but is otherwise fully isolated from the app.
        // Screenshot harness runs add same-origin so capturePage composites
        // the frame (cross-origin OOPIFs capture as a blank pane).
        sandbox={SCREENSHOT_MODE ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
        srcDoc={srcDoc}
        title="Session deliverable"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  )
}
