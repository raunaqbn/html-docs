import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink, GitFork, UploadCloud } from 'lucide-react'
import type {
  ActivityEntry,
  AgentImageInput,
  AgentUiEvent,
  ChatMessageSummary,
  DiffStat,
  GitSyncState,
  UsageTotals,
  FleetSessionSummary,
  MirrorSnapshot,
  SessionSummary,
  StageContent,
  SteeringMessage,
} from '../../../shared/ipc-contract'
import { PlanRail } from '../session/plan-rail'
import { ActivityFeed } from '../session/activity-feed'
import { DiffMeter } from '../session/diff-meter'
import { StagePanel, type StageTab } from '../session/stage-panel'
import {
  buildDiffHtml,
  buildStatusHtml,
  buildSummaryHtml,
  buildTaskBriefHtml,
  markdownToVisualPlanHtml,
  type StatusPhase,
} from '../session/build-status-html'
import { SessionChat, type ComposerMode, type PlanActions } from '../session/session-chat'
import { useIsDark } from '../theme'
import { fmtTokens } from './settings'

const NO_BRIDGE_REASON =
  'This session runs in your terminal and this repo has no Session Canvas hooks, ' +
  'so the app can only mirror it read-only. Install the hooks (npx @html-docs/canvas init) ' +
  'to steer from here, or fork the session into the app.'

/** Skeleton shown in a Plan tab while its doc HTML is still loading — the tab
 *  keeps its Plan label instead of falling through to a different one. */
const PLAN_LOADING_HTML = `<!doctype html><html><head><style>
  body{font-family:Inter,system-ui,sans-serif;padding:48px;background:#fff}
  .sk{background:linear-gradient(90deg,#F0EDE5 25%,#FAF8F3 50%,#F0EDE5 75%);
    background-size:200% 100%;animation:sh 1.2s infinite;border-radius:6px}
  @keyframes sh{0%{background-position:200% 0}100%{background-position:-200% 0}}
</style></head><body>
  <div class="sk" style="width:140px;height:12px;margin-bottom:18px"></div>
  <div class="sk" style="width:60%;height:34px;margin-bottom:26px"></div>
  <div class="sk" style="width:90%;height:13px;margin-bottom:10px"></div>
  <div class="sk" style="width:82%;height:13px;margin-bottom:10px"></div>
  <div class="sk" style="width:70%;height:13px"></div>
</body></html>`

/** Convert a copied/pasted or chat-sized prompt into a title that scans in a
 * canvas tab. The full request stays in the Goal block below it. */
function conciseTaskTitle(raw: string): string {
  const clean = raw
    .replace(/\[[^\]]{0,80}\]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^draft the plan for:\s*/i, '')
    .trim()
  if (/\b(overall|comprehensive) plan\b.*\b(documents?|articles?|content)\b/i.test(clean)) {
    return 'Create document strategy'
  }
  if (/\bplan\b.*\bworkspace[- ]read\b/i.test(clean)) return 'Plan workspace-read feature'
  if (/\bplan\b.*\b(codex|harness)\b/i.test(clean)) return 'Plan harness integration'
  const sentence = clean.split(/[.!?]/)[0]?.trim() || 'Task overview'
  return sentence.length > 58 ? `${sentence.slice(0, 55).trimEnd()}…` : sentence
}

/** A terminal agent often proposes a detailed plan in its reply before it
 * writes todos or a formal plans/ artifact. Treat that as a first-class plan
 * instead of making people hunt through the conversation rail for it. */
function proposedPlan(messages: ChatMessageSummary[]): string | null {
  const text = [...messages].reverse().find((message) => message.role === 'assistant')?.text?.trim()
  if (!text) return null
  const hasPlanShape =
    /\b(plan|phase|approach|implementation)\b/i.test(text) &&
    (/(^|\n)#{1,3}\s/m.test(text) || /(^|\n)\s*(?:[-*]|\d+\.)\s/m.test(text))
  return hasPlanShape && text.length >= 180 ? text : null
}

/**
 * Live session view: stage hero + activity on the left, plan rail / diff /
 * conversation on the right. Terminal sessions feed from the transcript
 * mirror; in-app sessions feed from AgentManager events.
 */
export function SessionDetail({
  session,
  onBack,
  onFork,
}: {
  session: FleetSessionSummary
  onBack: () => void
  /** Fork a terminal session into an in-app session (clearly a fork),
   *  optionally sending a first message right away. */
  onFork?: (sessionId: string, firstMessage?: string) => void
}) {
  const isTerminal = session.origin === 'terminal'
  const isDark = useIsDark()

  const [mirror, setMirror] = useState<MirrorSnapshot | null>(null)
  const [appSession, setAppSession] = useState<SessionSummary | null>(null)
  const [streamText, setStreamText] = useState('')
  const [stage, setStage] = useState<StageContent | null>(null)
  const [diff, setDiff] = useState<DiffStat | null>(null)
  const [gitSync, setGitSync] = useState<GitSyncState | null>(null)
  const [diffText, setDiffText] = useState<{
    working: string
    unpushed: string
    capped: boolean
  } | null>(null)
  const [pushing, setPushing] = useState(false)
  const [pushResult, setPushResult] = useState<string | null>(null)
  const [usage, setUsage] = useState<UsageTotals | null>(null)
  const [hasBridge, setHasBridge] = useState(false)
  const [steering, setSteering] = useState<SteeringMessage[]>([])
  /** docId → assembled HTML for every plan/deliverable doc this session owns. */
  const [docsHtml, setDocsHtml] = useState<Record<string, string>>({})
  const [publishState, setPublishState] = useState<'idle' | 'publishing' | 'done' | 'error'>('idle')
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null)
  /** User-picked canvas tab; null = follow the smart default. */
  const [pickedTab, setPickedTab] = useState<string | null>(null)
  /** A deliberate tab choice should never be stolen by live agent updates. */
  const [hasManualTabChoice, setHasManualTabChoice] = useState(false)
  const [newPlanOpen, setNewPlanOpen] = useState(false)
  const [newPlanGoal, setNewPlanGoal] = useState('')
  const diffTimer = useRef<NodeJS.Timeout | null>(null)
  const wasWorking = useRef(false)

  // Smoke-test hook: pre-select a canvas tab for screenshot runs.
  useEffect(() => {
    void window.htmldocs.debug.flags().then((f) => {
      if (f.sessionTab) setPickedTab(f.sessionTab)
    })
  }, [])

  const startNewRound = () => {
    if (!appSession || !newPlanGoal.trim()) return
    const goal = newPlanGoal.trim()
    setNewPlanOpen(false)
    setNewPlanGoal('')
    setPickedTab(null) // follow the smart default to the new round's Plan tab
    setHasManualTabChoice(false)
    void window.htmldocs.agents.newPlanRound(appSession.localId, goal).then(setAppSession)
  }

  // In-app sessions: the stage docs are vault files (each plan + the current
  // deliverable). Load them all and live-refresh as the agent edits — a
  // session can own several plans, each a preserved tab.
  const stageDocId = appSession?.stageDocId ?? null
  const docIdsKey = [
    ...new Set(
      [...(appSession?.artifacts ?? []).map((a) => a.docId), stageDocId].filter(Boolean),
    ),
  ].join(',')
  useEffect(() => {
    const ids = docIdsKey ? docIdsKey.split(',') : []
    if (isTerminal || ids.length === 0) {
      setDocsHtml({})
      return
    }
    let cancelled = false
    const loadOne = (id: string) =>
      window.htmldocs.vault.readDoc(id).then((doc) => {
        const html = doc.shellHtml.replace(
          /\{\{(region-[a-z0-9-]+)\}\}/g,
          (_m, key: string) => doc.regions[key] ?? '',
        )
        if (!cancelled) setDocsHtml((prev) => ({ ...prev, [id]: html }))
      })
    ids.forEach((id) => void loadOne(id))
    const unsub = window.htmldocs.vault.onDocChanged((e) => {
      if (ids.includes(e.docId)) void loadOne(e.docId)
    })
    return () => {
      cancelled = true
      unsub()
    }
  }, [isTerminal, docIdsKey])

  const stageDocHtml = stageDocId ? (docsHtml[stageDocId] ?? null) : null

  const refreshSteering = useCallback(() => {
    if (!session.sessionId) return
    void window.htmldocs.agents.listSteering(session.sessionId).then(setSteering)
  }, [session.sessionId])

  const refreshStage = useCallback(() => {
    if (session.sessionId) {
      void window.htmldocs.agents.readStage(session.sessionId).then(setStage)
    }
  }, [session.sessionId])

  const usageSessionId = appSession?.sessionId ?? session.sessionId
  const refreshDiff = useCallback(() => {
    // Throttle: activity bursts shouldn't stack up git invocations.
    if (diffTimer.current) return
    diffTimer.current = setTimeout(() => {
      diffTimer.current = null
      void window.htmldocs.agents.diffStat().then(setDiff)
      void window.htmldocs.agents.gitSync().then(setGitSync)
      if (usageSessionId) void window.htmldocs.agents.sessionUsage(usageSessionId).then(setUsage)
    }, 1500)
  }, [usageSessionId])

  useEffect(() => {
    if (usageSessionId) void window.htmldocs.agents.sessionUsage(usageSessionId).then(setUsage)
  }, [usageSessionId])

  // Terminal sessions: open the transcript mirror.
  useEffect(() => {
    if (!isTerminal || !session.sessionId) return
    const sessionId = session.sessionId
    let closed = false
    void window.htmldocs.agents.openMirror(sessionId).then((snap) => {
      if (!closed) setMirror(snap)
    })
    const unsub = window.htmldocs.agents.onMirrorChanged((snap) => {
      if (snap.sessionId !== sessionId) return
      setMirror(snap)
      refreshStage()
      refreshDiff()
    })
    return () => {
      closed = true
      unsub()
      void window.htmldocs.agents.closeMirror(sessionId)
    }
  }, [isTerminal, session.sessionId, refreshStage, refreshDiff])

  // In-app sessions: poll the record on agent events.
  useEffect(() => {
    if (isTerminal || !session.localId) return
    const localId = session.localId
    void window.htmldocs.agents.get(localId).then(setAppSession)
    return window.htmldocs.agents.onEvent(
      ({ localId: id, event }: { localId: string; event: AgentUiEvent }) => {
        if (id !== localId) return
        if (event.type === 'text-delta') setStreamText((t) => t + event.text)
        if (event.type === 'assistant-message' || event.type === 'turn-complete') setStreamText('')
        void window.htmldocs.agents.get(localId).then(setAppSession)
        refreshDiff()
      },
    )
  }, [isTerminal, session.localId, refreshDiff])

  useEffect(() => {
    refreshStage()
    void window.htmldocs.agents.diffStat().then(setDiff)
    void window.htmldocs.agents.gitSync().then(setGitSync)
    return () => {
      if (diffTimer.current) clearTimeout(diffTimer.current)
    }
  }, [refreshStage])

  // Steering bridge: available when the session's canvas state file exists.
  // Delivery acks land in that state file, whose directory the fleet
  // watcher covers — refresh on fleetChanged.
  useEffect(() => {
    if (!isTerminal || !session.sessionId) return
    void window.htmldocs.agents.hasSteeringBridge(session.sessionId).then(setHasBridge)
    refreshSteering()
    return window.htmldocs.agents.onFleetChanged(refreshSteering)
  }, [isTerminal, session.sessionId, refreshSteering])

  // The stage doc's own <h1>/<title> is the truest name for what's on screen
  // (a concise plan headline), and it sharpens as the agent drafts — prefer
  // it over the session record title so the topbar never shows a run-on goal.
  const docTitle = useMemo(() => {
    if (!stageDocHtml) return null
    try {
      const d = new DOMParser().parseFromString(stageDocHtml, 'text/html')
      const h1 = d.querySelector('h1')?.textContent?.trim()
      const t = d.querySelector('title')?.textContent?.trim()
      return h1 || t || null
    } catch {
      return null
    }
  }, [stageDocHtml])
  const rawTitle = docTitle ?? mirror?.title ?? appSession?.title ?? session.title
  const title = conciseTaskTitle(rawTitle)
  // Terminal sessions are "working" when the transcript's last message shows an
  // in-progress turn — not merely because the file was touched recently. The
  // mtime is only a staleness backstop: a session killed mid-tool would keep
  // turnActive=true forever, so treat a long-silent transcript as idle.
  const working = isTerminal
    ? mirror != null && mirror.turnActive && Date.now() - mirror.mtimeMs < 180_000
    : (appSession?.busy ?? false)

  const messages: ChatMessageSummary[] = isTerminal
    ? (mirror?.messages ?? [])
    : (appSession?.messages ?? [])
  const activity: ActivityEntry[] = isTerminal
    ? (mirror?.activity ?? [])
    : (appSession?.messages ?? [])
        .filter((m) => m.role === 'tool')
        .map((m) => ({ ts: m.ts, tool: m.toolName ?? 'tool', detail: m.text }))

  // Terminal sessions: steering only makes sense mid-turn (hooks fire
  // between tool calls). An idle session would just queue forever and feel
  // hung — there, sending forks the session into the app for a real
  // conversation. No bridge and no fork available → honest disabled state.
  const composer: ComposerMode = isTerminal
    ? working && hasBridge
      ? { kind: 'steering' }
      : onFork && session.sessionId
        ? { kind: 'forkOnSend' }
        : { kind: 'disabled', reason: NO_BRIDGE_REASON }
    : { kind: 'live' }

  const handleSend =
    composer.kind === 'steering'
      ? async (text: string) => {
          await window.htmldocs.agents.sendSteering(session.sessionId!, text)
          refreshSteering()
        }
      : composer.kind === 'forkOnSend'
        ? (text: string) => onFork!(session.sessionId!, text)
        : composer.kind === 'live'
          ? (text: string, images?: AgentImageInput[]) =>
              window.htmldocs.agents.send(session.localId!, text, images)
          : undefined

  const currentPlanDocId = appSession?.planDocId ?? appSession?.planDocIds.at(-1) ?? null
  const currentPlanHtml = currentPlanDocId ? docsHtml[currentPlanDocId] ?? null : null
  const hasReviewablePlan = useMemo(() => {
    if (!currentPlanHtml) return false
    try {
      const doc = new DOMParser().parseFromString(currentPlanHtml, 'text/html')
      // The initial scaffold intentionally contains .plan-ph placeholders;
      // it is context, not something a person may approve for execution.
      if (doc.querySelector('.plan-ph')) return false
      const text = doc.body.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      return doc.querySelectorAll('h2').length >= 2 && text.length >= 240
    } catch {
      return false
    }
  }, [currentPlanHtml])

  const approvePlan = useCallback(() => {
    if (!appSession || appSession.planSubmitted || !hasReviewablePlan) return
    void window.htmldocs.agents
      .submitPlan(appSession.localId)
      .then(() => window.htmldocs.agents.get(appSession.localId).then(setAppSession))
  }, [appSession, hasReviewablePlan])

  // Generative-UI buttons the agent embeds in the plan doc.
  const handleStageAction = useCallback(
    ({ action, text }: { action: string; text: string }) => {
      if (isTerminal || !appSession) return
      if (action === 'approve') {
        if (confirm('Approve the plan? The agent starts executing it.')) approvePlan()
      } else if ((action === 'message' || action === 'refine') && text.trim()) {
        void window.htmldocs.agents.send(appSession.localId, text.trim())
      }
    },
    [isTerminal, appSession, approvePlan],
  )

  // Plan-action bar for the conversation pane: mirror the agent's own
  // data-hd-action buttons out of the plan doc so Approve / Refine live in
  // the chat too, and never look empty before the agent has written any.
  const isPlan = !isTerminal && appSession?.kind === 'plan'
  const sawAssistant = (appSession?.messages ?? []).some((m) => m.role === 'assistant')
  const planActions: PlanActions | null = useMemo(() => {
    if (!isPlan || !appSession) return null
    const suggestions: Array<{ label: string; text: string }> = []
    if (stageDocHtml) {
      try {
        const doc = new DOMParser().parseFromString(stageDocHtml, 'text/html')
        doc.querySelectorAll('[data-hd-action]').forEach((b) => {
          const action = b.getAttribute('data-hd-action')
          if (action === 'message' || action === 'refine') {
            const text = (b.getAttribute('data-hd-text') || b.textContent || '').trim()
            const label = (b.textContent || text).trim()
            if (text && !suggestions.some((s) => s.text === text)) suggestions.push({ label, text })
          }
        })
      } catch {
        // malformed doc mid-write — no suggestions this pass
      }
    }
    return {
      onApprove: approvePlan,
      onRefine: (text: string) => void window.htmldocs.agents.send(appSession.localId, text),
      suggestions: suggestions.slice(0, 4),
      submitted: !!appSession.planSubmitted,
      drafting: !appSession.planSubmitted && !!appSession.busy && !sawAssistant,
      ready: hasReviewablePlan,
    }
  }, [isPlan, appSession, stageDocHtml, sawAssistant, approvePlan, hasReviewablePlan])

  // ── The canvas: tabbed artifacts (Status / Plan / Deliverable). A live
  // Status doc is synthesised from session state (works for ANY session, no
  // hooks) so the original Plan artifact stays put on its own tab even once
  // execution starts — you never lose the plan.
  const goal = useMemo(() => {
    const src = isTerminal ? mirror?.messages : appSession?.messages
    const first = (src ?? []).find((m) => m.role === 'user')?.text ?? ''
    return first.replace(/^Draft the plan for:\s*/i, '').slice(0, 240).trim() || null
  }, [isTerminal, mirror, appSession])

  const phase: StatusPhase = isTerminal
    ? working
      ? 'executing'
      : 'idle'
    : !appSession
      ? 'idle'
      : appSession.kind === 'plan' && !appSession.planSubmitted
        ? working
          ? 'drafting'
          : 'reviewing'
        : working
          ? 'executing'
          : 'idle'

  const tabs: StageTab[] | undefined = useMemo(() => {
    const statusTab = (title: string): StageTab => ({
      id: 'status',
      kind: 'status',
      label: 'Status',
      html: buildStatusHtml({
        title,
        goal,
        phase,
        active: working,
        todos: (isTerminal ? mirror?.todos : appSession?.todos) ?? [],
        diff,
        activity,
        dark: isDark,
      }),
    })

    if (isTerminal) {
      if (!mirror) return undefined
      const out: StageTab[] = [statusTab(title)]
      // Hook-written HTML (exact cloud-canvas fragment) is the richest plan/
      // deliverable; else render the transcript's plan-mode markdown.
      if (stage?.html && stage.source !== 'debrief') {
        out.push({
          id: 'deliverable',
          kind: 'plan',
          label: 'Deliverable',
          html: stage.html,
          fullDocument: false,
        })
      } else if (mirror.planMarkdown) {
        out.push({
          id: 'plan',
          kind: 'plan',
          label: 'Plan',
          html: markdownToVisualPlanHtml(mirror.planMarkdown, 'Plan', isDark),
        })
      } else {
        const proposal = proposedPlan(mirror.messages)
        if (proposal) {
          out.push({
            id: 'agent-plan',
            kind: 'plan',
            label: 'Plan',
            html: markdownToVisualPlanHtml(proposal, 'Agent-proposed plan · ready to review', isDark),
          })
        }
      }
      if (mirror.messages.length > 0) {
        out.push({
          id: 'brief',
          kind: 'plan',
          label: 'Brief',
          html: buildTaskBriefHtml({
            title: mirror.title ?? session.title,
            goal,
            phase,
            todos: mirror.todos,
            diff,
            latestAssistant: [...mirror.messages].reverse().find((m) => m.role === 'assistant')?.text ?? null,
            dark: isDark,
          }),
        })
      }
      // Results: synthesized like app sessions get (theme-aware, tiles,
      // checklist, the agent's own wrap-up) — the hooks' thin auto-debrief
      // ("Turn ended … 2 files changed") reads as broken, so it's replaced;
      // its facts (diff, checklist) live here. A RICH agent-authored debrief
      // is preserved as its own tab.
      const lastAssistant =
        [...mirror.messages].reverse().find((m) => m.role === 'assistant')?.text ?? null
      if (mirror.messages.length > 0) {
        out.push({
          id: 'summary',
          kind: 'summary',
          label: 'Results',
          html: buildSummaryHtml({
            title: mirror.title ?? session.title,
            done: !working,
            outcome: lastAssistant,
            diff,
            todos: mirror.todos,
            sync: gitSync,
            dark: isDark,
          }),
        })
      }
      if (gitSync?.isRepo && ((diff?.files ?? 0) > 0 || gitSync.ahead > 0)) {
        out.push({
          id: 'diff',
          kind: 'diff',
          label: 'Diff',
          html: diffText
            ? buildDiffHtml({ ...diffText, sync: gitSync, dark: isDark })
            : PLAN_LOADING_HTML,
        })
      }
      const thinDebrief =
        stage?.source === 'debrief' &&
        !!stage.html &&
        (stage.html.includes('Turn ended') || stage.html.length < 700)
      if (stage?.html && stage.source === 'debrief' && !thinDebrief) {
        out.push({
          id: 'debrief',
          kind: 'summary',
          label: 'Debrief',
          html: stage.html,
          fullDocument: false,
        })
      }
      return out
    }

    if (!appSession) return undefined
    const out: StageTab[] = [statusTab(title)]
    // Tabs derive 1:1 from the artifact ledger. Labels come from each row's
    // ROLE (a plan is a Plan for any session kind — never a fallback chain);
    // rounds number the plans when there's more than one. A doc whose HTML
    // is still loading renders a skeleton under its own label.
    const ledger = appSession.artifacts ?? []
    const planCount = ledger.filter((a) => a.role === 'plan').length
    const proposal = proposedPlan(appSession.messages)
    if (planCount === 0 && proposal) {
      out.push({
        id: 'agent-plan',
        kind: 'plan',
        label: 'Plan',
        html: markdownToVisualPlanHtml(proposal, 'Agent-proposed plan · ready to review', isDark),
      })
    }
    if (planCount === 0 && appSession.messages.length > 0) {
      out.push({
        id: 'brief',
        kind: 'plan',
        label: 'Brief',
        html: buildTaskBriefHtml({
          title: docTitle ?? appSession.title,
          goal,
          phase,
          todos: appSession.todos ?? [],
          diff,
          latestAssistant: [...appSession.messages].reverse().find((m) => m.role === 'assistant')?.text ?? null,
          dark: isDark,
        }),
      })
    }
    for (const a of ledger) {
      out.push({
        id: `art:${a.id}`,
        kind: a.role === 'plan' ? 'plan' : 'summary',
        label:
          a.role === 'plan'
            ? planCount > 1
              ? `Plan ${a.round}`
              : 'Plan'
            : a.relPath.startsWith('canvas/')
              ? 'Canvas'
              : 'Deliverable',
        html: (a.docId && docsHtml[a.docId]) || PLAN_LOADING_HTML,
      })
    }
    // Once execution is underway (plan approved), a Results report artifact —
    // the 'final status report after the diff' — sits alongside the frozen
    // Plan and the live Status.
    if (appSession.planSubmitted) {
      const outcome =
        [...(appSession.messages ?? [])].reverse().find((m) => m.role === 'assistant')?.text ?? null
      out.push({
        id: 'summary',
        kind: 'summary',
        label: 'Results',
        html: buildSummaryHtml({
          title: docTitle ?? appSession.title,
          done: !working,
          outcome,
          diff,
          todos: appSession.todos ?? [],
          sync: gitSync,
          dark: isDark,
        }),
      })
    }
    if (gitSync?.isRepo && ((diff?.files ?? 0) > 0 || gitSync.ahead > 0)) {
      out.push({
        id: 'diff',
        kind: 'diff',
        label: 'Diff',
        html: diffText
          ? buildDiffHtml({ ...diffText, sync: gitSync, dark: isDark })
          : PLAN_LOADING_HTML,
      })
    }
    return out
  }, [
    isTerminal,
    mirror,
    session.title,
    title,
    stage,
    appSession,
    docTitle,
    goal,
    phase,
    working,
    diff,
    activity,
    stageDocHtml,
    stageDocId,
    docsHtml,
    isDark,
    gitSync,
    diffText,
  ])

  // Smart default tab: the CURRENT round's Plan while it's under review — the
  // thing to approve; a non-plan session's live Canvas; else Status. The
  // user's pick always wins.
  const defaultTab = useMemo(() => {
    if (!tabs || tabs.length === 0) return 'status'
    const underReview = !isTerminal && appSession?.kind === 'plan' && !appSession.planSubmitted
    if (underReview) {
      const planTabs = tabs.filter((t) => t.kind === 'plan')
      const current = planTabs.at(-1)
      if (current) return current.id
    }
    const proposed = tabs.find((t) => t.id === 'agent-plan')
    if (proposed) return proposed.id
    const brief = tabs.find((t) => t.id === 'brief')
    if (brief) return brief.id
    const canvas = tabs.find((t) => t.label === 'Canvas')
    if (canvas) return canvas.id
    return tabs[0].id
  }, [tabs, isTerminal, appSession])
  // If the user picked a tab that no longer exists, fall back to the default.
  const hasFormalPlan = tabs?.some((t) => t.kind === 'plan' && t.id !== 'brief') ?? false
  const proposedPlanTab = tabs?.find((t) => t.id === 'agent-plan')
  const briefTab = tabs?.find((t) => t.id === 'brief')
  const activeTab =
    !hasManualTabChoice && proposedPlanTab
      ? proposedPlanTab.id
      : !hasManualTabChoice && !hasFormalPlan && briefTab
        ? briefTab.id
      : tabs?.some((t) => t.id === pickedTab)
        ? pickedTab!
        : defaultTab

  // Artifact focus follows the lifecycle until the person deliberately picks
  // a different surface: plans open on review, live work opens Status, and a
  // completed turn opens Results. Results only reports evidence supplied by
  // the harness; it never turns a quiet completion into a claimed test pass.
  useEffect(() => {
    const hadWork = wasWorking.current
    wasWorking.current = working
    if (hasManualTabChoice || !tabs) return
    if (!hadWork && working && tabs.some((tab) => tab.id === 'status')) {
      setPickedTab('status')
    }
    if (hadWork && !working && tabs.some((tab) => tab.id === 'summary')) {
      setPickedTab('summary')
    }
  }, [working, tabs, hasManualTabChoice])

  // Diff text is heavy — fetch it only while the Diff tab is open, and
  // refresh it as the working tree moves underneath.
  useEffect(() => {
    if (activeTab !== 'diff') return
    void window.htmldocs.agents.diffFull().then(setDiffText)
  }, [activeTab, diff?.files, diff?.insertions, diff?.deletions, gitSync?.ahead])

  return (
    <div className="flex h-full flex-col bg-paper">
      {/* Dark topbar (permanent-dark chrome — does not follow the theme) */}
      <div className="titlebar-drag flex h-12 shrink-0 items-center gap-3 bg-chrome px-4">
        <button
          onClick={onBack}
          title="Back to Mission Control"
          className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft size={15} />
        </button>
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${working ? 'mc-pulse bg-moss' : 'bg-white/30'}`}
        />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white/90">
          {title}
        </span>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] ${
            working
              ? 'border-[rgba(255,216,77,0.45)] bg-[rgba(255,216,77,0.18)] text-[#ffd84d]'
              : 'border-white/15 bg-white/10 text-white/50'
          }`}
        >
          {working ? 'working' : 'idle'}
        </span>
        {!isTerminal && appSession && (
          <select
            value={appSession.permissionMode}
            disabled={appSession.busy}
            title="Permission mode for this session — Skip-all runs with no gates (dangerous). Applies to the next turn."
            onChange={(e) => {
              const mode = e.target.value as typeof appSession.permissionMode
              void window.htmldocs.agents
                .setPermissionMode(appSession.localId, mode)
                .then(() => window.htmldocs.agents.get(appSession.localId).then(setAppSession))
            }}
            className={`shrink-0 rounded border bg-white/5 px-1.5 py-1 text-[10px] font-semibold outline-none disabled:opacity-40 ${
              appSession.permissionMode === 'bypassPermissions'
                ? 'border-[#ffd84d]/40 text-[#ffd84d]'
                : 'border-white/15 text-white/60'
            }`}
          >
            <option value="default">ask first</option>
            <option value="acceptEdits">auto-accept</option>
            <option value="plan">plan mode</option>
            <option value="bypassPermissions">skip perms ⚠</option>
          </select>
        )}
        {!isTerminal && appSession && (
          <select
            title="Model — switching respawns the session with history preserved"
            value={appSession.model ?? ''}
            disabled={appSession.busy}
            onChange={(e) => {
              const model = e.target.value || null
              void window.htmldocs.agents
                .setModel(appSession.localId, model)
                .then(() => window.htmldocs.agents.get(appSession.localId).then(setAppSession))
            }}
            className="shrink-0 rounded border border-white/15 bg-white/5 px-1.5 py-1 text-[10px] font-semibold text-white/60 outline-none disabled:opacity-40"
          >
            <option value="">model: default</option>
            <option value="opus">opus</option>
            <option value="sonnet">sonnet</option>
            <option value="haiku">haiku</option>
          </select>
        )}
        {session.canvasUrl && (
          <button
            title="Open cloud canvas"
            onClick={() => window.open(session.canvasUrl!, '_blank')}
            className="flex items-center gap-1 rounded px-2 py-1 text-[10.5px] text-white/60 hover:bg-white/10 hover:text-white"
          >
            canvas <ExternalLink size={10} />
          </button>
        )}
        {isTerminal && onFork && session.sessionId && (
          <button
            title="Continue this conversation as a new in-app session (a fork — the terminal won't see replies)"
            onClick={() => onFork(session.sessionId!)}
            className="flex items-center gap-1 rounded border border-white/20 px-2 py-1 text-[10.5px] text-white/70 hover:bg-white/10 hover:text-white"
          >
            <GitFork size={10} /> fork into app
          </button>
        )}
        {!isTerminal && appSession?.kind === 'plan' && !appSession.planSubmitted && (
          <button
            title="Approve the plan — the agent leaves plan mode and executes it"
            onClick={() => {
              if (confirm('Approve the plan? The agent starts executing it.')) approvePlan()
            }}
            className="rounded bg-accent px-2.5 py-1 text-[10.5px] font-bold text-accent-foreground hover:opacity-90"
          >
            Approve plan ▸
          </button>
        )}
        {!isTerminal && appSession && !appSession.busy && (
          <button
            title="Open the next plan round — a new plan file; approved plans stay frozen"
            onClick={() => setNewPlanOpen((v) => !v)}
            className="rounded border border-white/20 px-2 py-1 text-[10.5px] font-semibold text-white/70 hover:bg-white/10 hover:text-white"
          >
            ＋ new plan
          </button>
        )}
        {!isTerminal && appSession?.busy && (
          <button
            title="Interrupt the current turn"
            onClick={() => void window.htmldocs.agents.interrupt(appSession.localId)}
            className="rounded border border-white/20 px-2 py-1 text-[10.5px] text-white/70 hover:bg-white/10 hover:text-white"
          >
            interrupt
          </button>
        )}
        {!isTerminal && stageDocId && (
          <button
            title="Publish the deliverable to html-docs.com (needs an API key in Cloud)"
            disabled={publishState === 'publishing'}
            onClick={() => {
              setPublishState('publishing')
              window.htmldocs.sync
                .publish(stageDocId)
                .then(({ url }) => {
                  setPublishedUrl(url)
                  setPublishState('done')
                  void navigator.clipboard.writeText(url).catch(() => {})
                })
                .catch(() => setPublishState('error'))
            }}
            className="flex items-center gap-1 rounded border border-white/20 px-2 py-1 text-[10.5px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <UploadCloud size={10} />
            {publishState === 'publishing'
              ? 'publishing…'
              : publishState === 'done'
                ? 'published ✓ (url copied)'
                : publishState === 'error'
                  ? 'publish failed — API key?'
                  : 'publish'}
          </button>
        )}
        {publishedUrl && publishState === 'done' && (
          <button
            title={publishedUrl}
            onClick={() => window.open(publishedUrl, '_blank')}
            className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
          >
            <ExternalLink size={11} />
          </button>
        )}
      </div>

      {/* New-plan-round goal form (Electron has no window.prompt) */}
      {newPlanOpen && appSession && (
        <div className="flex shrink-0 items-center gap-2 border-b border-hairline bg-surface px-4 py-2.5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-3">
            Plan round {(appSession.artifacts?.filter((a) => a.role === 'plan').length ?? 0) + 1}
          </span>
          <input
            autoFocus
            value={newPlanGoal}
            onChange={(e) => setNewPlanGoal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') startNewRound()
              if (e.key === 'Escape') setNewPlanOpen(false)
            }}
            placeholder="What should this round accomplish? (Enter to start)"
            className="min-w-0 flex-1 rounded-md border border-hairline bg-card px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
          />
          <button
            onClick={startNewRound}
            disabled={!newPlanGoal.trim()}
            className="shrink-0 rounded-md bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-foreground disabled:opacity-40"
          >
            Draft plan ▸
          </button>
          <button
            onClick={() => setNewPlanOpen(false)}
            className="shrink-0 rounded-md px-2 py-1.5 text-[11px] text-ink-3 hover:text-ink"
          >
            cancel
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex min-h-0 flex-1">
        {/* Left: stage hero + activity strip */}
        <div className="flex min-w-0 flex-1 flex-col border-r border-hairline">
          <div className="min-h-0 flex-1 overflow-hidden bg-card">
            <StagePanel
              stage={stage}
              planMarkdown={mirror?.planMarkdown ?? null}
              docHtml={stageDocHtml}
              docLabel={appSession?.kind === 'plan' && !appSession.planSubmitted ? 'Plan — under review' : 'Deliverable'}
              onAction={handleStageAction}
              tabs={tabs}
              activeTabId={activeTab}
          onTabChange={(tabId) => {
            setPickedTab(tabId)
            setHasManualTabChoice(true)
          }}
            />
          </div>
          <div className="h-36 shrink-0 border-t border-hairline bg-surface px-4 py-2.5">
            <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
              Activity
            </div>
            <div className="h-[calc(100%-1.25rem)] overflow-hidden">
              <ActivityFeed entries={activity} />
            </div>
          </div>
        </div>

        {/* Right rail: plan, diff, conversation */}
        <div className="flex w-[22rem] shrink-0 flex-col bg-surface">
          <div className="max-h-72 shrink-0 overflow-y-auto border-b border-hairline-soft px-4 py-3">
            <div className="mb-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
              Plan
            </div>
            <PlanRail steps={isTerminal ? (mirror?.todos ?? []) : (appSession?.todos ?? [])} />
          </div>
          <DiffMeter stat={diff} />
          {usage && usage.messages > 0 && (
            <div className="border-t border-hairline-soft px-4 py-2">
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
                Tokens
              </div>
              <div className="flex gap-4 font-mono text-[10.5px] text-ink-2">
                <span title="generated by the model">
                  <b className="text-ink">{fmtTokens(usage.output)}</b> out
                </span>
                <span title="fresh (uncached) prompt tokens">
                  <b className="text-ink">{fmtTokens(usage.input)}</b> in
                </span>
                <span className="text-ink-3" title="context replayed from the prompt cache">
                  {fmtTokens(usage.cacheRead)} cached
                </span>
              </div>
            </div>
          )}
          {/* Ship control: nothing leaves this machine unless the user says so.
              Agents are instructed never to push; this button is the only gate. */}
          {gitSync?.isRepo && !gitSync.noUpstream && (gitSync.ahead > 0 || pushResult) && (
            <div className="border-t border-hairline-soft px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2">
                  {gitSync.ahead > 0 ? (
                    <>
                      <b className="text-ink">{gitSync.ahead}</b> commit
                      {gitSync.ahead === 1 ? '' : 's'} ready ·{' '}
                      <button
                        className="text-clay underline-offset-2 hover:underline"
                        onClick={() => setPickedTab('diff')}
                      >
                        review diff
                      </button>
                    </>
                  ) : (
                    <span className="text-moss">✓ pushed</span>
                  )}
                </span>
                {gitSync.ahead > 0 && (
                  <button
                    disabled={pushing}
                    title={`git push (${gitSync.branch})`}
                    onClick={() => {
                      if (!confirm(`Push ${gitSync.ahead} commit${gitSync.ahead === 1 ? '' : 's'} to origin/${gitSync.branch}?`)) return
                      setPushing(true)
                      setPushResult(null)
                      void window.htmldocs.agents.push().then((r) => {
                        setPushing(false)
                        setPushResult(r.ok ? 'pushed' : r.message.slice(0, 200))
                        void window.htmldocs.agents.gitSync().then(setGitSync)
                      })
                    }}
                    className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-[10.5px] font-bold text-accent-foreground disabled:opacity-40"
                  >
                    {pushing ? 'Pushing…' : 'Push ▸'}
                  </button>
                )}
              </div>
              {pushResult && pushResult !== 'pushed' && (
                <p className="mt-1 text-[10px] leading-snug text-clay">{pushResult}</p>
              )}
            </div>
          )}
          <div className="flex min-h-0 flex-1 flex-col border-t border-hairline-soft">
            <div className="px-4 pb-1 pt-3 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
              Conversation
            </div>
            <SessionChat
              messages={messages}
              steering={isTerminal ? steering : []}
              streamText={streamText}
              busy={working}
              composer={composer}
              onSend={handleSend}
              planActions={planActions}
              onNewPlan={!isTerminal && appSession ? () => setNewPlanOpen(true) : undefined}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
