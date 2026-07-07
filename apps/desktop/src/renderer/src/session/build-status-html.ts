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
  dark?: boolean
}): string {
  const { title, done, outcome, diff, todos, dark } = opts
  const T = dark
    ? { scheme: 'dark', bg: '#191916', ink: '#F0EEE6', text: '#C9C6BA', dim: '#8F8C81', hair: '#2E2D27', soft: '#22211C', green: '#7FBF95', gold: '#E5CF3A' }
    : { scheme: 'light', bg: '#fff', ink: '#1E1B16', text: '#4A4540', dim: '#8A857C', hair: '#E8E3D8', soft: '#FAF8F3', green: '#3B8456', gold: '#9A7D00' }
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
  :root{color-scheme:${T.scheme}}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:${T.text};background:${T.bg};
    line-height:1.65;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:720px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
    color:${done ? T.green : T.gold};margin-bottom:14px}
  h1{font-family:Georgia,serif;font-weight:400;font-size:32px;color:${T.ink};line-height:1.15;margin-bottom:20px}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${T.dim};
    margin:26px 0 10px;border-bottom:1px solid ${T.hair};padding-bottom:6px}
  p{margin:0 0 11px}.none{color:${T.dim};font-style:italic;font-size:13px}
  .outcome{font-size:15px;color:${T.ink};border-left:3px solid ${done ? T.green : T.gold};padding-left:16px}
  .tiles{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}
  .tile{flex:1;min-width:88px;background:${T.soft};border:1px solid ${T.hair};border-radius:8px;padding:14px 16px}
  .tile .n{font-family:Georgia,serif;font-size:26px;color:${T.ink};line-height:1}
  .tile .n.add{color:${T.green}}.tile .n.del{color:${T.gold}}
  .tile .l{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${T.dim};margin-top:7px}
  ul{list-style:none;margin:6px 0}li{padding:5px 0 5px 22px;position:relative;font-size:14px}
  li::before{content:"✓";position:absolute;left:0;color:${T.green};font-weight:700}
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

/** Trailing-path → { name, dir } for the focus map. Accepts bare basenames
 *  (terminal mirror) and full paths (app sessions). */
function fileParts(detail: string): { name: string; dir: string } | null {
  const token = detail.trim().split(/\s+/)[0] ?? ''
  if (!token || token.length > 260) return null
  const clean = token.replace(/[…,;:]+$/, '')
  const segs = clean.split('/').filter(Boolean)
  const name = segs.at(-1) ?? ''
  if (!name || !name.includes('.')) return null
  // Keep the last two dirs as the "where in the stack" hint.
  const dir = segs.slice(-3, -1).join('/')
  return { name, dir }
}

/**
 * The live Status doc — a visual explanation of what the session is doing
 * right now, not a log. A moving progress bar (half-credit for the step in
 * flight; indeterminate sweep while working with no checklist yet), the plan
 * as a PIPELINE with the active block animating, and a "building now" map of
 * the files under the cursor. Raw activity stays in the app's activity strip;
 * it is deliberately NOT repeated here.
 */
export function buildStatusHtml(opts: {
  title: string
  goal?: string | null
  phase: StatusPhase
  active: boolean
  todos: PlanStep[]
  diff: DiffStat | null
  activity: ActivityEntry[]
  dark?: boolean
}): string {
  const { title, goal, phase, active, todos, diff, activity, dark } = opts

  // Palette — follows the app theme (this is a status surface, not a doc).
  const P = dark
    ? {
        scheme: 'dark',
        bg: '#191916',
        ink: '#F0EEE6',
        text: '#C9C6BA',
        dim: '#8F8C81',
        hair: '#2E2D27',
        soft: '#22211C',
        accent: '#E5CF3A',
        accentInk: '#171714',
        accentSoft: 'rgba(229,207,58,.14)',
        green: '#7FBF95',
        greenSoft: 'rgba(127,191,149,.14)',
      }
    : {
        scheme: 'light',
        bg: '#fff',
        ink: '#1E1B16',
        text: '#4A4540',
        dim: '#8A857C',
        hair: '#E8E3D8',
        soft: '#FAF8F3',
        accent: '#9A7D00',
        accentInk: '#fff',
        accentSoft: 'rgba(154,125,0,.12)',
        green: '#3B8456',
        greenSoft: 'rgba(59,132,86,.12)',
      }

  const doneN = todos.filter((t) => t.status === 'done').length
  const doingN = todos.filter((t) => t.status === 'doing').length
  const total = todos.length
  // The bar MOVES: a step in flight earns half its width, so starting a step
  // advances the bar — not only finishing it.
  const pct =
    phase === 'done'
      ? 100
      : total
        ? Math.round(((doneN + doingN * 0.5) / total) * 100)
        : 0
  const indeterminate = active && total === 0 && phase !== 'done'

  const bar = indeterminate
    ? `<div class="bar"><i class="sweep"></i></div>
       <div class="pct">working — steps appear once the agent plans</div>`
    : `<div class="bar"><i class="fill${active ? ' hot' : ''}" style="width:${pct}%"></i></div>
       <div class="pct">${total ? `${doneN} of ${total} steps${doingN ? ` · 1 in flight` : ''} · ${pct}%` : `${pct}%`}</div>`

  // ── Pipeline: the plan as blocks, the active one animating ────────────
  const MAX_BLOCKS = 8
  const shown = todos.slice(0, MAX_BLOCKS)
  const extra = total - shown.length
  const doingIdx = todos.findIndex((t) => t.status === 'doing')
  const pipeline = total
    ? `<h2>Pipeline</h2><div class="pipe">${shown
        .map((t, i) => {
          const cls = t.status === 'done' ? 'done' : t.status === 'doing' ? 'doing' : 'todo'
          const badge =
            t.status === 'doing'
              ? `<span class="badge">step ${i + 1}/${total} · ~${pct}%</span>`
              : t.status === 'done'
                ? `<span class="mark">✓</span>`
                : ''
          return `<div class="blk ${cls}">${badge}<span class="btx">${esc(t.text)}</span></div>`
        })
        .join('')}${extra > 0 ? `<div class="blk more">+${extra} more</div>` : ''}</div>${
        doingIdx >= 0
          ? `<p class="nowline"><span class="nowdot"></span>now: <b>${esc(todos[doingIdx].text)}</b></p>`
          : ''
      }`
    : ''

  // ── Building now: which files are under the cursor ────────────────────
  const FILE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit'])
  const touches = new Map<string, { name: string; dir: string; n: number; last: number }>()
  activity.slice(-24).forEach((a, i) => {
    if (!FILE_TOOLS.has(a.tool)) return
    const f = fileParts(a.detail || '')
    if (!f) return
    const cur = touches.get(f.name) ?? { ...f, n: 0, last: -1 }
    cur.n++
    cur.last = i
    touches.set(f.name, cur)
  })
  const files = [...touches.values()].sort((a, b) => b.last - a.last).slice(0, 5)
  const hotIdx = active ? 0 : -1
  const focus = files.length
    ? `<h2>Building now</h2><div class="files">${files
        .map(
          (f, i) =>
            `<div class="fblk${i === hotIdx ? ' hot' : ''}">
              ${i === hotIdx ? `<span class="fnow">editing</span>` : `<span class="fn">×${f.n}</span>`}
              <span class="fname">${esc(f.name)}</span>
              ${f.dir ? `<span class="fdir">${esc(f.dir)}</span>` : ''}
            </div>`,
        )
        .join('')}</div>`
    : ''

  const diffLine =
    diff && diff.isRepo
      ? diff.files === 0
        ? `<span class="dim">working tree clean</span>`
        : `<b>${diff.files}</b> file${diff.files === 1 ? '' : 's'} touched · <span class="ins">+${diff.insertions}</span> <span class="del">−${diff.deletions}</span>`
      : ''

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  :root{color-scheme:${P.scheme}}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:${P.text};background:${P.bg};
    line-height:1.6;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:760px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${P.accent};
    display:flex;align-items:center;gap:9px;margin-bottom:16px}
  .eyebrow .dot{width:8px;height:8px;border-radius:50%;background:${P.dim}}
  .eyebrow .dot.live{background:${P.accent};animation:pulse 1.1s ease-in-out infinite}
  @keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.3;transform:scale(.55)}}
  h1{font-family:Georgia,serif;font-weight:400;font-size:32px;color:${P.ink};line-height:1.15;margin-bottom:8px}
  .goal{font-size:15px;border-left:3px solid ${P.hair};padding-left:16px;margin:14px 0 24px}
  .goal.none{display:none}
  .bar{height:9px;border-radius:6px;background:${P.soft};border:1px solid ${P.hair};overflow:hidden;max-width:420px}
  .bar .fill{display:block;height:100%;background:linear-gradient(90deg,${P.green},${P.accent});border-radius:6px}
  .bar .fill.hot{background:repeating-linear-gradient(-45deg,${P.accent},${P.accent} 8px,${P.green} 8px,${P.green} 16px);
    background-size:200% 100%;animation:crawl 1.2s linear infinite}
  .bar .sweep{display:block;height:100%;width:34%;border-radius:6px;background:${P.accent};
    animation:sweep 1.4s ease-in-out infinite}
  @keyframes crawl{to{background-position:-32px 0}}
  @keyframes sweep{0%{transform:translateX(-110%)}100%{transform:translateX(320%)}}
  .pct{font-size:12px;color:${P.dim};margin:5px 0 4px}
  .meta{font-size:12.5px;font-family:ui-monospace,Menlo,monospace;color:${P.dim};margin-bottom:8px}
  .meta b{color:${P.ink}}.meta .ins{color:${P.green}}.meta .del{color:${P.accent}}.dim{color:${P.dim}}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${P.dim};
    margin:26px 0 12px;border-bottom:1px solid ${P.hair};padding-bottom:6px}
  .pipe{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
  .blk{position:relative;flex:1 1 150px;min-width:130px;max-width:230px;border-radius:9px;padding:11px 13px 10px;
    font-size:12.5px;line-height:1.45;border:1.5px solid ${P.hair};color:${P.dim};background:${P.bg}}
  .blk.done{border-color:${P.green};background:${P.greenSoft};color:${P.text}}
  .blk.done .mark{position:absolute;top:7px;right:9px;color:${P.green};font-weight:700}
  .blk.doing{border-color:${P.accent};background:${P.accentSoft};color:${P.ink};font-weight:600;
    box-shadow:0 0 0 3px ${P.accentSoft};animation:breathe 1.6s ease-in-out infinite}
  .blk.doing .badge{display:inline-block;font-size:9.5px;font-weight:700;letter-spacing:.06em;
    text-transform:uppercase;background:${P.accent};color:${P.accentInk};border-radius:4px;
    padding:1.5px 7px;margin-bottom:6px}
  .blk.todo{border-style:dashed}
  .blk.more{display:grid;place-items:center;border-style:dotted;font-size:12px;flex:0 0 84px;min-width:84px}
  @keyframes breathe{0%,100%{box-shadow:0 0 0 3px ${P.accentSoft}}50%{box-shadow:0 0 0 7px ${P.accentSoft}}}
  .btx{display:block}
  .nowline{font-size:12.5px;color:${P.dim};margin-top:10px;display:flex;align-items:center;gap:7px}
  .nowline b{color:${P.ink}}
  .nowdot{width:7px;height:7px;border-radius:50%;background:${P.accent};animation:pulse 1.1s ease-in-out infinite;flex:none}
  .files{display:flex;flex-wrap:wrap;gap:8px}
  .fblk{border:1.5px solid ${P.hair};border-radius:9px;padding:9px 13px;background:${P.soft};min-width:130px}
  .fblk .fname{display:block;font-family:ui-monospace,Menlo,monospace;font-size:12.5px;color:${P.ink};font-weight:600}
  .fblk .fdir{display:block;font-family:ui-monospace,Menlo,monospace;font-size:10px;color:${P.dim};margin-top:1px}
  .fblk .fn{font-size:10px;color:${P.dim}}
  .fblk.hot{border-color:${P.accent};background:${P.accentSoft};animation:breathe 1.6s ease-in-out infinite}
  .fblk.hot .fnow{display:inline-block;font-size:9.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
    background:${P.accent};color:${P.accentInk};border-radius:4px;padding:1px 7px;margin-bottom:4px;
    animation:pulse 1.3s ease-in-out infinite}
  </style></head><body><div class="wrap">
  <div class="eyebrow"><span class="dot ${active ? 'live' : ''}"></span>Live status · ${esc(PHASE_LABEL[phase])}</div>
  <h1>${esc(title)}</h1>
  <p class="goal ${goal ? '' : 'none'}">${esc(goal || '')}</p>
  ${bar}
  ${diffLine ? `<p class="meta">${diffLine}</p>` : ''}
  ${pipeline}
  ${focus}
  </div></body></html>`
}
