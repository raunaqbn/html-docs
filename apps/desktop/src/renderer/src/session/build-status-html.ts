import type { PlanStep, DiffStat, ActivityEntry, GitSyncState } from '../../../shared/ipc-contract'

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
  figure{margin:18px 0 22px}figure img{display:block;width:100%;max-height:420px;object-fit:cover;
    border:1px solid #E8E3D8;border-radius:10px;background:#FAF8F3}figcaption{margin-top:7px;
    font-size:11px;color:#8A857C;text-align:center}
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
  const image = (s: string) => {
    const match = s.match(/^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"[^"]*")?\)$/)
    if (!match) return null
    const src = match[2]
    // Plans are often generated from external references. Keep image embeds
    // useful without allowing arbitrary navigation protocols in the iframe.
    if (!/^(https?:\/\/|data:image\/)/i.test(src)) return null
    return `<figure><img src="${esc(src)}" alt="${esc(match[1])}" loading="lazy"/><figcaption>${inline(match[1])}</figcaption></figure>`
  }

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
    const img = image(line.trim())
    if (img) {
      closeList()
      out.push(img)
      i++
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

/**
 * Plans are easier to consume when their sequence is visible before the
 * detail. Derive a small animated roadmap from headings (or list items when
 * a plan has no headings), then place the original readable plan below it.
 */
export function markdownToVisualPlanHtml(md: string, title = 'Plan', dark = false): string {
  const escPlan = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const headings = [...md.matchAll(/^#{1,3}\s+(.+)$/gm)].map((match) => match[1].trim())
  const bullets = [...md.matchAll(/^\s*(?:[-*]|\d+\.)\s+(.+)$/gm)].map((match) => match[1].trim())
  const steps = (headings.length ? headings : bullets).filter(Boolean).slice(0, 5)
  const labels = steps.length ? steps : ['Understand', 'Plan', 'Execute']
  const base = markdownToDocHtml(md, 'Plan details')
  const content = base.match(/<div class="wrap">([\s\S]*)<\/div><\/body>/)?.[1] ?? ''
  const T = dark
    ? { bg: '#191916', card: '#22211c', ink: '#f0eee6', text: '#c9c6ba', dim: '#8f8c81', line: '#35342d', accent: '#ffd84d', wash: '#3a371f' }
    : { bg: '#fff', card: '#faf8f3', ink: '#1e1b16', text: '#4a4540', dim: '#8a857c', line: '#e8e3d8', accent: '#9a7d00', wash: '#f4efc0' }
  const width = 720
  const positions = labels.map((_, index) => 55 + (index * (width - 110)) / Math.max(labels.length - 1, 1))
  const lines = positions.slice(0, -1).map((x, index) =>
    `<line class="flow" x1="${x + 34}" y1="70" x2="${positions[index + 1] - 34}" y2="70" stroke="${T.accent}" stroke-width="2" marker-end="url(#arrow)" style="animation-delay:${index * 140}ms"/>`,
  ).join('')
  const nodes = labels.map((label, index) =>
    `<g class="node" style="animation-delay:${index * 130}ms"><circle cx="${positions[index]}" cy="70" r="29" fill="${index === 0 ? T.wash : T.card}" stroke="${index === 0 ? T.accent : T.line}" stroke-width="2"/><text x="${positions[index]}" y="75" text-anchor="middle" font-size="13" font-weight="700" fill="${T.ink}">${index + 1}</text><text x="${positions[index]}" y="124" text-anchor="middle" font-size="11" fill="${T.text}">${escPlan(label).slice(0, 24)}</text></g>`,
  ).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    :root{color-scheme:${dark ? 'dark' : 'light'}}*{box-sizing:border-box}body{margin:0;background:${T.bg};color:${T.text};font-family:Inter,system-ui,sans-serif;font-size:14.5px;line-height:1.65;padding:38px 46px 64px}.wrap{max-width:780px}.eyebrow{margin:0 0 12px;color:${T.accent};font-size:10px;font-weight:800;letter-spacing:.15em;text-transform:uppercase}h1{margin:0 0 22px;color:${T.ink};font:400 34px/1.14 Georgia,serif}.roadmap{margin:0 0 32px;padding:21px 18px;border:1px solid ${T.line};border-radius:14px;background:${T.card}}.roadmap h2{margin:0 0 7px;font-size:10px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:${T.dim}}svg{width:100%;display:block;overflow:visible}.node{opacity:0;transform-origin:center;animation:pop .45s cubic-bezier(.2,.75,.3,1) forwards}.flow{stroke-dasharray:7 6;animation:dash 1.1s linear infinite}@keyframes pop{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:scale(1)}}@keyframes dash{to{stroke-dashoffset:-26}}.detail{border-top:1px solid ${T.line};padding-top:5px}.detail h2{font:400 23px/1.2 Georgia,serif;color:${T.ink};margin:25px 0 10px}.detail h3{font-size:14px;color:${T.ink};margin:20px 0 5px}.detail p{margin:0 0 11px}.detail ul,.detail ol{padding-left:21px;margin:8px 0 14px}.detail li{margin:4px 0}.detail strong{color:${T.ink}}.detail code{background:${T.wash};color:${T.ink};padding:1px 5px;border-radius:4px;font:12px ui-monospace,monospace}.detail pre{background:#1a1714;color:#ddd9d1;padding:14px 18px;border-radius:8px;overflow:auto}@media(prefers-reduced-motion:reduce){.node{animation-duration:.01ms;opacity:1}.flow{animation:none}}</style></head><body><main class="wrap"><p class="eyebrow">Plan · visual roadmap</p><h1>${escPlan(title)}</h1><section class="roadmap"><h2>Sequence of work</h2><svg viewBox="0 0 ${width} 150" role="img" aria-label="Plan roadmap with ${labels.length} steps"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${T.accent}"/></marker></defs>${lines}${nodes}</svg></section><section class="detail">${content}</section></main></body></html>`
}

/**
 * Turn the complete human/agent exchange into a readable canvas artifact.
 * Status is useful for telemetry, but it must never be the only thing a
 * person can see before an agent has produced a formal plan file.
 */
export function buildTaskBriefHtml(opts: {
  title: string
  goal: string | null
  phase: 'drafting' | 'reviewing' | 'executing' | 'idle' | 'done'
  todos: PlanStep[]
  diff: DiffStat | null
  latestAssistant: string | null
  dark?: boolean
}): string {
  const { title, goal, phase, todos, diff, latestAssistant, dark = false } = opts
  const T = dark
    ? { bg: '#191916', card: '#22211c', ink: '#f0eee6', text: '#c9c6ba', dim: '#8f8c81', line: '#35342d', accent: '#ffd84d', accentSoft: '#3a371f', user: '#7fbf95', userSoft: 'rgba(127,191,149,.13)' }
    : { bg: '#fff', card: '#faf8f3', ink: '#1e1b16', text: '#4a4540', dim: '#8a857c', line: '#e8e3d8', accent: '#9a7d00', accentSoft: '#f4efc0', user: '#3b8456', userSoft: 'rgba(59,132,86,.10)' }
  const escText = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const states = {
    drafting: ['Understanding the work', 'Agent is shaping an approach', 'Review the draft plan'],
    reviewing: ['Plan ready for review', 'Waiting for your decision', 'Approve or request changes'],
    executing: ['Plan in motion', 'Agent is making the approved changes', 'Monitor or steer the work'],
    idle: ['Waiting for direction', 'No active agent turn', 'Send the next instruction'],
    done: ['Work paused or complete', 'Latest turn has finished', 'Review results or start the next step'],
  }[phase]
  const completed = todos.filter((todo) => todo.status === 'done').length
  const inProgress = todos.find((todo) => todo.status === 'doing')?.text ?? states[1]
  const signal = latestAssistant?.replace(/\s+/g, ' ').trim().slice(0, 420) || 'No agent update yet.'
  const evidence = diff?.isRepo && diff.files ? `${diff.files} file${diff.files === 1 ? '' : 's'} changed` : todos.length ? `${completed}/${todos.length} steps complete` : 'No work evidence yet'
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    :root{color-scheme:${dark ? 'dark' : 'light'}}*{box-sizing:border-box}body{margin:0;background:${T.bg};color:${T.text};font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:1.6;padding:38px 46px 64px}.wrap{max-width:820px}.eyebrow{margin:0 0 12px;font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:${T.accent}}h1{margin:0;color:${T.ink};font:400 34px/1.14 Georgia,serif}.goal{margin:13px 0 0;max-width:720px;color:${T.dim};font-size:14px}.map{margin:28px 0 24px;padding:20px;border:1px solid ${T.line};border-radius:14px;background:${T.card}}.map-label,h2{margin:0 0 12px;font-size:10px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:${T.dim}}svg{display:block;width:100%;max-width:700px;margin:auto}.node{opacity:0;transform-origin:center;animation:pop .5s cubic-bezier(.2,.75,.3,1) forwards}.flow{stroke-dasharray:8 7;animation:dash 1.2s linear infinite}.grid{display:grid;grid-template-columns:1.15fr .85fr;gap:14px}.card{border:1px solid ${T.line};border-radius:12px;background:${T.card};padding:16px}.focus{border-left:3px solid ${T.accent}}.card p{margin:0}.focus .big{font:500 21px/1.25 Georgia,serif;color:${T.ink}}.next{background:${T.accentSoft};border-color:${T.accent}}.next b{display:block;color:${T.ink};font-size:15px;margin-bottom:5px}.metric{font:500 25px/1 Georgia,serif;color:${T.ink};margin-bottom:7px!important}.signal{margin-top:14px;border-left:3px solid ${T.user};background:${T.userSoft};padding:14px 16px;border-radius:0 10px 10px 0}.signal p{margin:0}.signal .quote{color:${T.ink};font-size:13px}.empty{color:${T.dim};font-style:italic}@keyframes pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}@keyframes dash{to{stroke-dashoffset:-30}}@media(max-width:580px){.grid{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){.node{animation-duration:.01ms;opacity:1}.flow{animation:none}}</style></head><body><main class="wrap"><p class="eyebrow">Task overview · ${escText(phase)}</p><h1>${escText(title)}</h1><p class="goal">${escText(goal || 'The task goal will appear here as the session begins.')}</p><section class="map"><p class="map-label">What is happening now</p><svg viewBox="0 0 700 150" role="img" aria-label="Task state flows from context through current work to your next action"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${T.dim}"/></marker></defs><line class="flow" x1="190" y1="75" x2="275" y2="75" stroke="${T.accent}" stroke-width="2" marker-end="url(#arrow)"/><line class="flow" x1="425" y1="75" x2="510" y2="75" stroke="${T.accent}" stroke-width="2" marker-end="url(#arrow)"/><g class="node" style="animation-delay:.05s"><rect x="20" y="39" width="168" height="72" rx="12" fill="${T.userSoft}" stroke="${T.user}"/><text x="104" y="69" text-anchor="middle" font-size="13" font-weight="700" fill="${T.ink}">Task context</text><text x="104" y="91" text-anchor="middle" font-size="11" fill="${T.dim}">goal captured</text></g><g class="node" style="animation-delay:.2s"><rect x="278" y="39" width="146" height="72" rx="12" fill="${T.accentSoft}" stroke="${T.accent}"/><text x="351" y="69" text-anchor="middle" font-size="13" font-weight="700" fill="${T.ink}">${escText(states[0])}</text><text x="351" y="91" text-anchor="middle" font-size="11" fill="${T.dim}">${escText(phase)}</text></g><g class="node" style="animation-delay:.35s"><rect x="512" y="39" width="168" height="72" rx="12" fill="${T.card}" stroke="${T.line}"/><text x="596" y="69" text-anchor="middle" font-size="13" font-weight="700" fill="${T.ink}">Your move</text><text x="596" y="91" text-anchor="middle" font-size="11" fill="${T.dim}">${escText(states[2])}</text></g></svg></section><section class="grid"><article class="card focus"><h2>Current focus</h2><p class="big">${escText(inProgress)}</p></article><article class="card next"><h2>Next action</h2><b>${escText(states[2])}</b><p>Use the composer to give direction, or use the plan controls when they appear.</p></article><article class="card"><h2>Evidence</h2><p class="metric">${escText(evidence)}</p><p>Live progress is derived from the agent’s task list and working tree.</p></article><article class="card"><h2>Session state</h2><p class="metric">${phase === 'executing' ? 'Working' : phase === 'reviewing' ? 'Needs review' : phase === 'drafting' ? 'Drafting' : phase === 'done' ? 'Finished' : 'Awaiting input'}</p><p>${escText(states[1])}</p></article></section><section class="signal"><h2>Latest signal</h2><p class="quote">${escText(signal)}</p></section></main></body></html>`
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
 * A final status report for a session — the Results artifact. Frames the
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
  sync?: GitSyncState | null
  dark?: boolean
}): string {
  const { title, done, outcome, diff, todos, sync, dark } = opts
  const T = dark
    ? { scheme: 'dark', bg: '#191916', ink: '#F0EEE6', text: '#C9C6BA', dim: '#8F8C81', hair: '#2E2D27', soft: '#22211C', green: '#7FBF95', greenSoft: 'rgba(127,191,149,.13)', gold: '#E5CF3A', goldSoft: 'rgba(229,207,58,.13)', goldInk: '#171714' }
    : { scheme: 'light', bg: '#fff', ink: '#1E1B16', text: '#4A4540', dim: '#8A857C', hair: '#E8E3D8', soft: '#FAF8F3', green: '#3B8456', greenSoft: 'rgba(59,132,86,.10)', gold: '#9A7D00', goldSoft: 'rgba(154,125,0,.10)', goldInk: '#fff' }
  const completed = todos.filter((t) => t.status === 'done')
  const total = todos.length
  const changed = diff && diff.isRepo && diff.files > 0

  // ── The journey: completed steps cascading in ─────────────────────────
  const MAXJ = 8
  const shown = completed.slice(0, MAXJ)
  const journey = shown.length
    ? `<h2>The journey</h2><div class="jr">${shown
        .map(
          (t, i) =>
            `<div class="jn" style="animation-delay:${140 * i}ms">
               <span class="jnum">${i + 1}</span><span>${esc(t.text)}</span>
             </div>`,
        )
        .join('')}${
        completed.length > MAXJ
          ? `<div class="jn more" style="animation-delay:${140 * MAXJ}ms">+${completed.length - MAXJ} more</div>`
          : ''
      }</div>`
    : ''

  // ── Shipping diagram: work → commits → remote, push state animated ────
  const ship = (() => {
    if (!sync?.isRepo) return ''
    const dirty = sync.dirtyFiles > 0
    const ahead = sync.ahead
    const pushed = !sync.noUpstream && ahead === 0
    const branch = esc(sync.branch)
    const arrow = (x1: number, x2: number, live: boolean, delay: string) =>
      `<line x1="${x1}" y1="62" x2="${x2}" y2="62" stroke="${live ? T.gold : T.hair}"
        stroke-width="2" ${live ? `class="march"` : ''} marker-end="url(#sa)" style="animation-delay:${delay}"/>`
    return `<h2>Shipping</h2>
    <svg class="ship" viewBox="0 0 660 124" xmlns="http://www.w3.org/2000/svg" font-family="Inter,system-ui,sans-serif">
      <defs><marker id="sa" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
        <path d="M0 0L9 4.5L0 9z" fill="${T.dim}"/></marker></defs>
      <g class="pop" style="animation-delay:.05s">
        <rect x="8" y="36" width="180" height="52" rx="10" fill="${T.soft}" stroke="${dirty ? T.gold : T.hair}" stroke-width="1.5"/>
        <text x="98" y="58" font-size="12.5" font-weight="700" fill="${T.ink}" text-anchor="middle">working tree</text>
        <text x="98" y="76" font-size="10.5" fill="${dirty ? T.gold : T.dim}" text-anchor="middle">${dirty ? `${sync.dirtyFiles} file${sync.dirtyFiles === 1 ? '' : 's'} uncommitted` : 'clean'}</text>
      </g>
      ${arrow(190, 232, dirty, '.3s')}
      <g class="pop" style="animation-delay:.35s">
        <rect x="236" y="36" width="180" height="52" rx="10" fill="${ahead > 0 ? T.goldSoft : T.soft}" stroke="${ahead > 0 ? T.gold : T.hair}" stroke-width="1.5"/>
        <text x="326" y="58" font-size="12.5" font-weight="700" fill="${T.ink}" text-anchor="middle">local commits</text>
        <text x="326" y="76" font-size="10.5" fill="${ahead > 0 ? T.gold : T.dim}" text-anchor="middle">${sync.noUpstream ? 'no upstream' : ahead > 0 ? `${ahead} ready to push` : 'in sync'}</text>
      </g>
      ${arrow(418, 460, ahead > 0, '.6s')}
      <g class="pop" style="animation-delay:.65s">
        <rect x="464" y="36" width="188" height="52" rx="10" fill="${pushed ? T.greenSoft : T.soft}" stroke="${pushed ? T.green : T.hair}" stroke-width="1.5" ${ahead > 0 ? 'stroke-dasharray="5 4"' : ''}/>
        <text x="558" y="58" font-size="12.5" font-weight="700" fill="${T.ink}" text-anchor="middle">${branch.length > 22 ? 'remote' : `origin/${branch}`}</text>
        <text x="558" y="76" font-size="10.5" fill="${pushed ? T.green : T.dim}" text-anchor="middle">${pushed ? '✓ everything shipped' : ahead > 0 ? 'awaiting your push' : '—'}</text>
      </g>
      ${ahead > 0 ? `<text x="326" y="118" font-size="11" font-weight="600" fill="${T.gold}" text-anchor="middle" class="pop" style="animation-delay:.9s">nothing leaves this machine until you press Push</text>` : ''}
    </svg>`
  })()

  const tiles = changed
    ? `<div class="tiles">
        <div class="tile pop" style="animation-delay:.1s"><div class="n">${diff!.files}</div><div class="l">files</div></div>
        <div class="tile pop" style="animation-delay:.2s"><div class="n add">+${diff!.insertions}</div><div class="l">added</div></div>
        <div class="tile pop" style="animation-delay:.3s"><div class="n del">−${diff!.deletions}</div><div class="l">removed</div></div>
        ${total ? `<div class="tile pop" style="animation-delay:.4s"><div class="n">${completed.length}/${total}</div><div class="l">steps</div></div>` : ''}
       </div>`
    : `<p class="none">No file changes recorded yet.</p>`

  // This is deliberately a review surface, not a claim that tests passed.
  // It makes the evidence the user can inspect visible in one compact, visual
  // block: planned work, local change, and shipping state.
  const verification = `<h2>Verification cues</h2><div class="verify">
    <div class="vcard ${total > 0 && completed.length === total ? 'good' : ''}">
      <span class="vicon">${total > 0 && completed.length === total ? '✓' : '◌'}</span>
      <span><b>${total ? `${completed.length}/${total}` : '—'}</b><small>plan steps completed</small></span>
    </div>
    <div class="vcard ${changed ? 'good' : ''}">
      <span class="vicon">${changed ? '↗' : '·'}</span>
      <span><b>${changed ? `${diff!.files} files` : 'No diff'}</b><small>change set ready to inspect</small></span>
    </div>
    <div class="vcard ${sync?.isRepo && !sync.noUpstream && sync.ahead === 0 ? 'good' : ''}">
      <span class="vicon">${sync?.isRepo && !sync.noUpstream && sync.ahead === 0 ? '✓' : '→'}</span>
      <span><b>${sync?.isRepo ? (sync.noUpstream ? 'Local only' : sync.ahead ? `${sync.ahead} to push` : 'In sync') : 'Not a git repo'}</b><small>shipping state</small></span>
    </div>
  </div><p class="verify-note">Review the diff and run project checks before declaring this work verified.</p>`

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  :root{color-scheme:${T.scheme}}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,-apple-system,sans-serif;color:${T.text};background:${T.bg};
    line-height:1.65;font-size:14.5px;padding:40px 48px 60px}
  .wrap{max-width:760px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
    color:${done ? T.green : T.gold};margin-bottom:14px}
  h1{font-family:Georgia,serif;font-weight:400;font-size:32px;color:${T.ink};line-height:1.15;margin-bottom:20px}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${T.dim};
    margin:26px 0 12px;border-bottom:1px solid ${T.hair};padding-bottom:6px}
  p{margin:0 0 11px}.none{color:${T.dim};font-style:italic;font-size:13px}
  .outcome{font-size:15px;color:${T.ink};border-left:3px solid ${done ? T.green : T.gold};padding-left:16px}
  @keyframes pop{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
  .pop{opacity:0;animation:pop .5s cubic-bezier(.2,.7,.3,1) forwards}
  @keyframes march{to{stroke-dashoffset:-13}}
  .march{stroke-dasharray:7 6;animation:march .6s linear infinite}
  line.pop,line.march{opacity:1}
  .ship{width:100%;max-width:680px;display:block;margin:2px 0 4px}
  .jr{display:flex;flex-wrap:wrap;gap:8px}
  .jn{opacity:0;animation:pop .5s cubic-bezier(.2,.7,.3,1) forwards;
    display:flex;align-items:flex-start;gap:9px;flex:1 1 200px;min-width:170px;max-width:280px;
    border:1.5px solid ${T.green};background:${T.greenSoft};border-radius:9px;padding:10px 13px;
    font-size:12.5px;line-height:1.45;color:${T.text}}
  .jn.more{border-style:dashed;border-color:${T.hair};background:${T.bg};color:${T.dim};align-items:center;justify-content:center;flex:0 0 92px;min-width:92px}
  .jnum{flex:none;width:19px;height:19px;border-radius:50%;background:${T.green};color:${T.bg};
    display:grid;place-items:center;font-size:10.5px;font-weight:700;margin-top:1px}
  .tiles{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}
  .tile{flex:1;min-width:88px;background:${T.soft};border:1px solid ${T.hair};border-radius:8px;padding:14px 16px}
  .tile .n{font-family:Georgia,serif;font-size:26px;color:${T.ink};line-height:1}
  .tile .n.add{color:${T.green}}.tile .n.del{color:${T.gold}}
  .tile .l{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${T.dim};margin-top:7px}
  .verify{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.vcard{display:flex;gap:9px;
    align-items:center;border:1px solid ${T.hair};border-radius:9px;padding:11px;background:${T.soft};font-size:11px;line-height:1.25}
  .vcard.good{border-color:${T.green};background:${T.greenSoft}}.vicon{display:grid;place-items:center;width:23px;height:23px;
    border-radius:50%;background:${T.bg};color:${T.dim};font-weight:700;font-size:13px}.vcard.good .vicon{background:${T.green};color:${T.bg}}
  .vcard b,.vcard small{display:block}.vcard b{font-size:11.5px;color:${T.ink};margin-bottom:3px}.vcard small{font-size:9.5px;color:${T.dim}}
  .verify-note{font-size:11px;color:${T.dim};margin-top:9px;font-style:italic}
  @media(max-width:570px){.verify{grid-template-columns:1fr}}
  @media (prefers-reduced-motion: reduce){.pop,.jn{animation-duration:.01s}.march{animation:none}}
  </style></head><body><div class="wrap">
  <div class="eyebrow">Results · ${done ? 'complete' : 'in progress'}</div>
  <h1>${esc(title)}</h1>
  <h2>Outcome</h2>
  ${outcome ? `<p class="outcome">${esc(outcome).slice(0, 900)}</p>` : `<p class="none">The agent's wrap-up appears here when the turn completes.</p>`}
  ${ship}
  ${journey}
  <h2>Changes</h2>
  ${tiles}
  ${verification}
  </div></body></html>`
}

/**
 * Pretty, theme-aware rendering of unified diffs — the Diff tab. Two
 * sections: what a push would send (committed, unpushed) and what's still
 * uncommitted. File headers, hunk markers, +/− coloring; no highlighting
 * libraries.
 */
export function buildDiffHtml(opts: {
  working: string
  unpushed: string
  capped: boolean
  sync: GitSyncState | null
  dark?: boolean
}): string {
  const { working, unpushed, capped, sync, dark } = opts
  const P = dark
    ? { scheme: 'dark', bg: '#191916', ink: '#F0EEE6', text: '#C9C6BA', dim: '#8F8C81', hair: '#2E2D27', soft: '#22211C', add: '#7FBF95', addBg: 'rgba(127,191,149,.10)', del: '#E0876C', delBg: 'rgba(224,135,108,.10)', hunk: '#8FA7C9', accent: '#E5CF3A' }
    : { scheme: 'light', bg: '#fff', ink: '#1E1B16', text: '#4A4540', dim: '#8A857C', hair: '#E8E3D8', soft: '#FAF8F3', add: '#2E7147', addBg: 'rgba(59,132,86,.08)', del: '#A4442E', delBg: 'rgba(164,68,46,.08)', hunk: '#4A6285', accent: '#9A7D00' }

  const renderDiff = (text: string): string => {
    if (!text.trim()) return `<p class="none">Nothing here — clean.</p>`
    const out: string[] = []
    let lines = 0
    for (const raw of text.split('\n')) {
      if (++lines > 4000) {
        out.push(`<div class="ln dim">… diff truncated for display …</div>`)
        break
      }
      const l = esc(raw)
      if (raw.startsWith('diff --git')) {
        const file = raw.match(/ b\/(.*)$/)?.[1] ?? raw.slice(11)
        out.push(`<div class="file">${esc(file)}</div>`)
      } else if (
        raw.startsWith('index ') ||
        raw.startsWith('--- ') ||
        raw.startsWith('+++ ') ||
        raw.startsWith('new file') ||
        raw.startsWith('deleted file')
      ) {
        // metadata noise — skip
      } else if (raw.startsWith('@@')) {
        out.push(`<div class="ln hunk">${l}</div>`)
      } else if (raw.startsWith('+')) {
        out.push(`<div class="ln add">${l}</div>`)
      } else if (raw.startsWith('-')) {
        out.push(`<div class="ln del">${l}</div>`)
      } else {
        out.push(`<div class="ln">${l}</div>`)
      }
    }
    return `<div class="diff">${out.join('')}</div>`
  }

  const pushLine = sync?.isRepo
    ? sync.noUpstream
      ? `branch <b>${esc(sync.branch)}</b> has no upstream`
      : `branch <b>${esc(sync.branch)}</b> · <b>${sync.ahead}</b> commit${sync.ahead === 1 ? '' : 's'} ahead${sync.behind ? ` · ${sync.behind} behind` : ''}`
    : ''

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  :root{color-scheme:${P.scheme}}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:Inter,system-ui,sans-serif;color:${P.text};background:${P.bg};font-size:14px;
    line-height:1.6;padding:36px 40px 60px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${P.accent};margin-bottom:10px}
  h1{font-family:Georgia,serif;font-weight:400;font-size:26px;color:${P.ink};margin-bottom:4px}
  .sub{font-size:12.5px;color:${P.dim};margin-bottom:8px}.sub b{color:${P.ink}}
  h2{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${P.dim};
    margin:28px 0 10px;border-bottom:1px solid ${P.hair};padding-bottom:6px}
  .none{color:${P.dim};font-style:italic;font-size:13px}
  .diff{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;line-height:1.5;border:1px solid ${P.hair};
    border-radius:8px;overflow-x:auto;background:${P.soft}}
  .file{position:sticky;top:0;background:${P.bg};color:${P.ink};font-weight:700;font-size:12px;
    padding:7px 12px;border-top:1px solid ${P.hair};border-bottom:1px solid ${P.hair}}
  .diff .file:first-child{border-top:0;border-radius:8px 8px 0 0}
  .ln{padding:0 12px;white-space:pre}
  .ln.add{background:${P.addBg};color:${P.add}}
  .ln.del{background:${P.delBg};color:${P.del}}
  .ln.hunk{color:${P.hunk};padding-top:4px}
  .dim{color:${P.dim}}
  </style></head><body>
  <div class="eyebrow">Review before shipping</div>
  <h1>The diff</h1>
  ${pushLine ? `<p class="sub">${pushLine}</p>` : ''}
  ${capped ? `<p class="sub">⚠ very large diff — display truncated</p>` : ''}
  <h2>Would be pushed (committed, not on the remote)</h2>
  ${renderDiff(unpushed)}
  <h2>Not committed yet (stays local)</h2>
  ${renderDiff(working)}
  </body></html>`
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
  sync?: GitSyncState | null
  latestUpdate?: string | null
  views?: Array<{ id: string; label: string }>
  dark?: boolean
}): string {
  // Session data can briefly be incomplete while it is hydrating (and older
  // saved sessions do not always carry a phase). The status tab must still be
  // a dependable place to orient the user, rather than throwing inside its
  // iframe and becoming blank.
  const active = Boolean(opts.active)
  const phase: StatusPhase = PHASE_LABEL[opts.phase] ? opts.phase : active ? 'executing' : 'idle'
  const title = typeof opts.title === 'string' && opts.title.trim() ? opts.title : 'Task status'
  const goal = typeof opts.goal === 'string' ? opts.goal : null
  const todos = Array.isArray(opts.todos) ? opts.todos : []
  const diff = opts.diff ?? null
  const activity = Array.isArray(opts.activity) ? opts.activity : []
  const sync = opts.sync ?? null
  const latestUpdate = typeof opts.latestUpdate === 'string' ? opts.latestUpdate : null
  const views = Array.isArray(opts.views) ? opts.views : []
  const dark = Boolean(opts.dark)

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

  // This is a snapshot of evidence, not a fictional fixed workflow. In
  // particular, do not reserve a permanent “Verify” lane: most sessions are
  // about showing what was completed, what is happening, and what remains.
  const remainingN = Math.max(0, total - doneN - doingN)
  const currentStep = todos.find((t) => t.status === 'doing')?.text
  const currentLabel = currentStep ?? (active ? 'Agent is working' : PHASE_LABEL[phase])
  const changesLabel = diff?.isRepo && diff.files > 0
    ? `${diff.files} file${diff.files === 1 ? '' : 's'} changed`
    : total
      ? `${remainingN} step${remainingN === 1 ? '' : 's'} remaining`
      : 'Waiting for the first update'
  const visual = `<div class="scene" aria-label="current task progress">
    <div class="scene-copy"><span class="scene-kicker">Progress so far</span><strong>${total ? `${doneN}/${total} complete` : PHASE_LABEL[phase]}</strong><span>${esc(currentLabel)}</span></div>
    <svg viewBox="0 0 440 164" role="img" aria-label="Completed work, current work, and remaining work">
      <defs><linearGradient id="route" x1="0" x2="1"><stop stop-color="${P.green}"/><stop offset=".55" stop-color="${P.accent}"/><stop offset="1" stop-color="${P.hair}"/></linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <path d="M51 83 H388" fill="none" stroke="${P.hair}" stroke-width="2" stroke-dasharray="5 7"/>
      <path d="M51 83 H388" fill="none" stroke="url(#route)" stroke-width="4" pathLength="100" stroke-dasharray="${Math.max(6, pct)} 100" stroke-linecap="round"/>
      <g class="orbit orbit-a"><circle cx="82" cy="83" r="25" fill="${doneN ? P.greenSoft : P.soft}" stroke="${doneN ? P.green : P.hair}" stroke-width="2"/><text x="82" y="89" text-anchor="middle" fill="${doneN ? P.green : P.dim}" font-size="18" font-weight="700">${doneN || '—'}</text></g>
      <g class="orbit orbit-b"><circle cx="221" cy="83" r="31" fill="${P.accentSoft}" stroke="${P.accent}" stroke-width="2"/><path d="M207 83h28M221 69v28" stroke="${P.accent}" stroke-width="2" stroke-linecap="round"/></g>
      <g class="orbit orbit-c"><circle cx="380" cy="83" r="25" fill="${P.soft}" stroke="${P.hair}" stroke-width="2"/><text x="380" y="89" text-anchor="middle" fill="${P.dim}" font-size="18" font-weight="700">${total ? remainingN : '…'}</text></g>
      <text x="82" y="137" text-anchor="middle" fill="${P.dim}" font-size="11" font-weight="700">DONE</text><text x="221" y="137" text-anchor="middle" fill="${P.dim}" font-size="11" font-weight="700">NOW</text><text x="380" y="137" text-anchor="middle" fill="${P.dim}" font-size="11" font-weight="700">NEXT</text>
    </svg>
  </div>`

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
  const shipping = !sync?.isRepo ? '' : sync.noUpstream ? 'Local branch — no upstream' : sync.ahead > 0 ? `${sync.ahead} commit${sync.ahead === 1 ? '' : 's'} still need pushing` : sync.behind > 0 ? `${sync.behind} remote commit${sync.behind === 1 ? '' : 's'} to pull` : '✓ Everything committed here is pushed'
  const update = latestUpdate?.replace(/\s+/g, ' ').trim()
  const viewLinks = views.length ? `<div class="views"><span>Open details</span>${views.map((view) => `<button data-hd-action="open-tab" data-hd-text="${esc(view.id)}">${esc(view.label)}</button>`).join('')}</div>` : ''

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
  .scene{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:16px;
    margin:19px 0 20px;padding:17px 18px;border:1px solid ${P.hair};border-radius:14px;background:linear-gradient(115deg,${P.soft},${P.bg})}
  .scene-copy{display:flex;z-index:1;flex-direction:column;gap:2px;min-width:105px}.scene-kicker{font-size:9.5px;font-weight:700;
    letter-spacing:.14em;text-transform:uppercase;color:${P.dim}}.scene-copy strong{font-family:Georgia,serif;font-size:22px;color:${P.ink};font-weight:400;text-transform:capitalize}.scene-copy span:last-child{font-size:11px;color:${P.dim}}
  .scene svg{width:min(61%,440px);min-width:230px;overflow:visible}.orbit{transform-origin:center;animation:orbit 4.5s ease-in-out infinite}.orbit-b{animation-delay:-1.5s}.orbit-c{animation-delay:-3s}
  @keyframes orbit{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  .bar{height:9px;border-radius:6px;background:${P.soft};border:1px solid ${P.hair};overflow:hidden;max-width:420px}
  .bar .fill{display:block;height:100%;background:linear-gradient(90deg,${P.green},${P.accent});border-radius:6px}
  .bar .fill.hot{background:repeating-linear-gradient(-45deg,${P.accent},${P.accent} 8px,${P.green} 8px,${P.green} 16px);
    background-size:200% 100%;animation:crawl 1.2s linear infinite}
  .bar .sweep{display:block;height:100%;width:34%;border-radius:6px;background:${P.accent};
    animation:sweep 1.4s ease-in-out infinite}
  .state{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:16px 0}.state div{padding:10px 12px;border:1px solid ${P.hair};border-radius:8px;background:${P.soft}}.state span{display:block;font-size:9px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${P.dim};margin-bottom:3px}.state b{font-size:12px;color:${P.ink}}.update{margin:14px 0;padding:10px 12px;border-left:3px solid ${P.accent};background:${P.soft};font-size:13px}.views{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:20px 0}.views span{font-size:9px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${P.dim}}.views button{font:inherit;font-size:12px;font-weight:700;padding:6px 9px;border:1px solid ${P.hair};border-radius:6px;color:${P.ink};background:${P.bg};cursor:pointer}.views button:hover{border-color:${P.accent};color:${P.accent}}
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
  @media(max-width:620px){.scene{align-items:flex-start;flex-direction:column}.scene svg{width:100%;min-width:0}}
  @media(prefers-reduced-motion:reduce){.scene .orbit,.scene .traveler{animation:none}}
  </style></head><body><div class="wrap">
  <div class="eyebrow"><span class="dot ${active ? 'live' : ''}"></span>Live status · ${esc(PHASE_LABEL[phase])}</div>
  <h1>${esc(title)}</h1>
  <p class="goal ${goal ? '' : 'none'}">${esc(goal || '')}</p>
  <div class="state"><div><span>Session</span><b>${active ? 'Working now' : PHASE_LABEL[phase]}</b></div>${shipping ? `<div><span>Shipping</span><b>${esc(shipping)}</b></div>` : ''}</div>
  ${update ? `<p class="update"><b>Latest update:</b> ${esc(update.slice(0, 420))}</p>` : ''}
  ${visual}
  ${bar}
  ${diffLine ? `<p class="meta">${diffLine}</p>` : ''}
  <p class="meta">${esc(changesLabel)}</p>
  ${pipeline}
  ${focus}
  ${viewLinks}
  </div></body></html>`
}
