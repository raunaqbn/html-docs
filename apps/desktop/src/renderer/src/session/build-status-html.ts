import type { PlanStep, DiffStat, ActivityEntry } from '../../../shared/ipc-contract'

/**
 * Synthesise a beautiful, self-contained "current state" HTML doc for a
 * session from live data — todos, working diff, recent activity. This is the
 * always-current Status artifact of the canvas: it works for ANY session
 * (app or terminal) with zero hooks, because it's derived from data we
 * already have. Rendered in the stage iframe like any other artifact.
 */

export type StatusPhase = 'drafting' | 'reviewing' | 'executing' | 'idle' | 'done'

const DOC_STYLE = `<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:#4A4540;background:#fff;
    line-height:1.65;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:720px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#9A7D00;margin-bottom:14px}
  h1{font-family:Georgia,serif;font-weight:400;font-size:30px;color:#1E1B16;line-height:1.18;margin:0 0 6px}
  h2{font-family:Georgia,serif;font-weight:400;font-size:20px;color:#1E1B16;margin:26px 0 8px}
  h3{font-size:15px;font-weight:600;color:#1E1B16;margin:18px 0 4px}
  p{margin:0 0 11px}ul,ol{margin:8px 0 14px;padding-left:22px}li{margin:4px 0}
  strong{font-weight:600;color:#1E1B16}
  code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;background:#F2EEE6;padding:1px 5px;border-radius:3px}
  pre{background:#1A1714;color:#DDD9D1;font-family:ui-monospace,Menlo,monospace;font-size:12px;
    padding:14px 18px;border-radius:8px;overflow-x:auto;margin:12px 0}
  pre code{background:none;padding:0;color:inherit}
  hr{border:none;border-top:1px solid #E8E3D8;margin:20px 0}
</style>`

/**
 * Minimal, dependency-free Markdown → styled HTML doc. Good enough for the
 * plan-mode markdown a terminal Claude session emits (headings, lists, bold,
 * inline + fenced code) so it can render as a canvas artifact like any other.
 */
export function markdownToDocHtml(md: string, eyebrow = 'Plan'): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/g, '<em>$1</em>')

  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  let listType: 'ul' | 'ol' | null = null
  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }
  while (i < lines.length) {
    const line = lines[i]
    if (line.startsWith('```')) {
      closeList()
      const buf: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++])
      i++
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`)
      continue
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/)
    if (h) {
      closeList()
      const lvl = Math.min(h[1].length, 3)
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`)
      i++
      continue
    }
    const ul = line.match(/^\s*[-*]\s+(.*)$/)
    const ol = line.match(/^\s*\d+\.\s+(.*)$/)
    if (ul || ol) {
      const want = ul ? 'ul' : 'ol'
      if (listType !== want) {
        closeList()
        out.push(`<${want}>`)
        listType = want
      }
      out.push(`<li>${inline((ul ? ul[1] : ol![1]))}</li>`)
      i++
      continue
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      closeList()
      out.push('<hr>')
      i++
      continue
    }
    if (line.trim() === '') {
      closeList()
      i++
      continue
    }
    closeList()
    out.push(`<p>${inline(line)}</p>`)
    i++
  }
  closeList()
  return `<!doctype html><html><head><meta charset="utf-8">${DOC_STYLE}</head><body><div class="wrap"><p class="eyebrow">${esc(eyebrow)}</p>${out.join('\n')}</div></body></html>`
}

const PHASE_LABEL: Record<StatusPhase, string> = {
  drafting: 'Drafting the plan',
  reviewing: 'Plan under review',
  executing: 'Executing',
  idle: 'Idle — awaiting input',
  done: 'Complete',
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * A final status report for a session — the Summary artifact. Frames the
 * outcome (the agent's own wrap-up), the working-tree diff, and the completed
 * checklist as a report rather than a live dashboard. Appears once execution
 * is underway/done.
 */
export function buildSummaryHtml(opts: {
  title: string
  done: boolean
  outcome?: string | null
  diff: DiffStat | null
  todos: PlanStep[]
}): string {
  const { title, done, outcome, diff, todos } = opts
  const completed = todos.filter((t) => t.status === 'done')
  const total = todos.length
  const changed = diff && diff.isRepo && diff.files > 0
  const tiles = changed
    ? `<div class="tiles">
        <div class="tile"><div class="n">${diff!.files}</div><div class="l">files</div></div>
        <div class="tile"><div class="n add">+${diff!.insertions}</div><div class="l">added</div></div>
        <div class="tile"><div class="n del">−${diff!.deletions}</div><div class="l">removed</div></div>
        ${total ? `<div class="tile"><div class="n">${completed.length}/${total}</div><div class="l">steps</div></div>` : ''}
       </div>`
    : `<p class="none">No file changes recorded yet.</p>`
  const doneList = completed.length
    ? `<ul>${completed.map((t) => `<li>${esc(t.text)}</li>`).join('')}</ul>`
    : `<p class="none">No completed steps recorded.</p>`

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:#4A4540;background:#fff;
    line-height:1.65;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:720px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
    color:${done ? '#3B8456' : '#9A7D00'};margin-bottom:14px}
  h1{font-family:Georgia,serif;font-weight:400;font-size:32px;color:#1E1B16;line-height:1.15;margin-bottom:20px}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8A857C;
    margin:26px 0 10px;border-bottom:1px solid #E8E3D8;padding-bottom:6px}
  p{margin:0 0 11px}.none{color:#8A857C;font-style:italic;font-size:13px}
  .outcome{font-size:15px;color:#1E1B16;border-left:3px solid ${done ? '#3B8456' : '#9A7D00'};padding-left:16px}
  .tiles{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}
  .tile{flex:1;min-width:88px;background:#FAF8F3;border:1px solid #E8E3D8;border-radius:8px;padding:14px 16px}
  .tile .n{font-family:Georgia,serif;font-size:26px;color:#1E1B16;line-height:1}
  .tile .n.add{color:#3B8456}.tile .n.del{color:#9A7D00}
  .tile .l{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#8A857C;margin-top:7px}
  ul{list-style:none;margin:6px 0}li{padding:5px 0 5px 22px;position:relative;font-size:14px}
  li::before{content:"✓";position:absolute;left:0;color:#3B8456;font-weight:700}
  </style></head><body><div class="wrap">
  <div class="eyebrow">Session summary · ${done ? 'complete' : 'in progress'}</div>
  <h1>${esc(title)}</h1>
  <h2>Outcome</h2>
  ${outcome ? `<p class="outcome">${esc(outcome).slice(0, 900)}</p>` : `<p class="none">The agent's wrap-up appears here when the turn completes.</p>`}
  <h2>Changes</h2>
  ${tiles}
  <h2>Completed</h2>
  ${doneList}
  </div></body></html>`
}

export function buildStatusHtml(opts: {
  title: string
  goal?: string | null
  phase: StatusPhase
  active: boolean
  todos: PlanStep[]
  diff: DiffStat | null
  activity: ActivityEntry[]
}): string {
  const { title, goal, phase, active, todos, diff, activity } = opts
  const done = todos.filter((t) => t.status === 'done').length
  const total = todos.length
  const pct = total ? Math.round((done / total) * 100) : phase === 'done' ? 100 : 0

  const todoRows = todos.length
    ? todos
        .map((t) => {
          const cls = t.status === 'done' ? 'done' : t.status === 'doing' ? 'doing' : 'todo'
          const mark = t.status === 'done' ? '✓' : ''
          return `<li class="t ${cls}"><span class="tick">${mark}</span><span class="tx">${esc(t.text)}</span></li>`
        })
        .join('')
    : `<li class="t empty">No checklist yet — appears when the agent plans its steps.</li>`

  const acts = activity.slice(-7).reverse()
  const actRows = acts.length
    ? acts
        .map(
          (a) =>
            `<div class="act"><span class="tool">${esc(a.tool)}</span><span class="detail">${esc(a.detail || '')}</span></div>`,
        )
        .join('')
    : `<div class="act empty">Tool activity appears here as the agent works.</div>`

  const diffLine =
    diff && diff.isRepo
      ? diff.files === 0
        ? `<span class="clean">working tree clean</span>`
        : `<b>${diff.files}</b> file${diff.files === 1 ? '' : 's'} · <span class="ins">+${diff.insertions}</span> <span class="del">−${diff.deletions}</span>`
      : `<span class="clean">not a git repo</span>`

  const dotClass = active ? 'live' : ''

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:#4A4540;background:#fff;
    line-height:1.6;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:720px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#9A7D00;
    display:flex;align-items:center;gap:9px;margin-bottom:16px}
  .eyebrow .dot{width:8px;height:8px;border-radius:50%;background:#8A857C}
  .eyebrow .dot.live{background:#9A7D00;animation:pulse 1.1s ease-in-out infinite}
  @keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.3;transform:scale(.55)}}
  h1{font-family:Georgia,serif;font-weight:400;font-size:32px;color:#1E1B16;line-height:1.15;margin-bottom:8px}
  .goal{font-size:15px;color:#4A4540;border-left:3px solid #E8E3D8;padding-left:16px;margin:14px 0 26px}
  .goal.none{display:none}
  .bar{height:8px;border-radius:6px;background:#Eee9df;overflow:hidden;margin:6px 0 4px;max-width:360px}
  .bar>i{display:block;height:100%;background:linear-gradient(90deg,#3B8456,#5BB37E);transition:width .4s}
  .pct{font-size:12px;color:#8A857C;margin-bottom:26px}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8A857C;
    margin:24px 0 10px;border-bottom:1px solid #E8E3D8;padding-bottom:6px}
  ul{list-style:none}
  .t{display:flex;align-items:flex-start;gap:11px;padding:5px 0;font-size:14px}
  .tick{width:17px;height:17px;border-radius:5px;border:1.5px solid #D8D3C7;flex:none;margin-top:1px;
    display:grid;place-items:center;font-size:11px;color:#fff}
  .t.done .tick{background:#3B8456;border-color:#3B8456}
  .t.done .tx{color:#8A857C;text-decoration:line-through;text-decoration-color:#D8D3C7}
  .t.doing .tick{border-color:#9A7D00;box-shadow:0 0 0 3px rgba(154,125,0,.18)}
  .t.doing .tx{color:#1E1B16;font-weight:600}
  .t.empty,.act.empty{color:#8A857C;font-style:italic;font-size:13px}
  .diff{font-size:14px;font-family:ui-monospace,Menlo,monospace;color:#4A4540}
  .diff .ins{color:#3B8456}.diff .del{color:#9A7D00}.diff .clean{color:#8A857C}
  .act{display:flex;gap:12px;padding:5px 0;font-family:ui-monospace,Menlo,monospace;font-size:12px;
    border-bottom:1px solid #F2EEE6}
  .act .tool{color:#9A7D00;font-weight:600;flex:none;min-width:74px}
  .act .detail{color:#8A857C;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  </style></head><body><div class="wrap">
  <div class="eyebrow"><span class="dot ${dotClass}"></span>Live status · ${esc(PHASE_LABEL[phase])}</div>
  <h1>${esc(title)}</h1>
  <p class="goal ${goal ? '' : 'none'}">${esc(goal || '')}</p>
  <div class="bar"><i style="width:${pct}%"></i></div>
  <div class="pct">${total ? `${done} of ${total} steps · ${pct}%` : `${pct}% complete`}</div>
  <h2>Checklist</h2>
  <ul>${todoRows}</ul>
  <h2>Working tree</h2>
  <p class="diff">${diffLine}</p>
  <h2>Recent activity</h2>
  <div class="acts">${actRows}</div>
  </div></body></html>`
}
