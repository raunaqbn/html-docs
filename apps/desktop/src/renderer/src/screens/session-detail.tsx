import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink, GitFork, UploadCloud } from 'lucide-react'
import type {
  ActivityEntry,
  AgentImageInput,
  AgentUiEvent,
  ChatMessageSummary,
  DiffStat,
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
  buildStatusHtml,
  buildSummaryHtml,
  markdownToDocHtml,
  type StatusPhase,
} from '../session/build-status-html'
import { SessionChat, type ComposerMode, type PlanActions } from '../session/session-chat'

const NO_BRIDGE_REASON =
  'This session runs in your terminal and this repo has no Session Canvas hooks, ' +
  'so the app can only mirror it read-only. Install the hooks (npx @html-docs/canvas init) ' +
  'to steer from here, or fork the session into the app.'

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

  const [mirror, setMirror] = useState<MirrorSnapshot | null>(null)
  const [appSession, setAppSession] = useState<SessionSummary | null>(null)
  const [streamText, setStreamText] = useState('')
  const [stage, setStage] = useState<StageContent | null>(null)
  const [diff, setDiff] = useState<DiffStat | null>(null)
  const [hasBridge, setHasBridge] = useState(false)
  const [steering, setSteering] = useState<SteeringMessage[]>([])
  const [stageDocHtml, setStageDocHtml] = useState<string | null>(null)
  const [publishState, setPublishState] = useState<'idle' | 'publishing' | 'done' | 'error'>('idle')
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null)
  /** User-picked canvas tab; null = follow the smart default. */
  const [pickedTab, setPickedTab] = useState<string | null>(null)
  const diffTimer = useRef<NodeJS.Timeout | null>(null)

  // In-app sessions: the stage is a vault doc (plan/debrief) — assemble its
  // shell + regions and live-refresh as the agent edits it.
  const stageDocId = appSession?.stageDocId ?? null
  useEffect(() => {
    if (isTerminal || !stageDocId) {
      setStageDocHtml(null)
      return
    }
    const load = () =>
      window.htmldocs.vault.readDoc(stageDocId).then((doc) => {
        const html = doc.shellHtml.replace(
          /\{\{(region-[a-z0-9-]+)\}\}/g,
          (_m, key: string) => doc.regions[key] ?? '',
        )
        setStageDocHtml(html)
      })
    void load()
    return window.htmldocs.vault.onDocChanged((e) => {
      if (e.docId === stageDocId) void load()
    })
  }, [isTerminal, stageDocId])

  const refreshSteering = useCallback(() => {
    if (!session.sessionId) return
    void window.htmldocs.agents.listSteering(session.sessionId).then(setSteering)
  }, [session.sessionId])

  const refreshStage = useCallback(() => {
    if (session.sessionId) {
      void window.htmldocs.agents.readStage(session.sessionId).then(setStage)
    }
  }, [session.sessionId])

  const refreshDiff = useCallback(() => {
    // Throttle: activity bursts shouldn't stack up git invocations.
    if (diffTimer.current) return
    diffTimer.current = setTimeout(() => {
      diffTimer.current = null
      void window.htmldocs.agents.diffStat().then(setDiff)
    }, 1500)
  }, [])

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
  const title = docTitle ?? mirror?.title ?? appSession?.title ?? session.title
  const working = isTerminal
    ? mirror != null && Date.now() - mirror.mtimeMs < 120_000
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

  const approvePlan = useCallback(() => {
    if (!appSession || appSession.planSubmitted) return
    void window.htmldocs.agents
      .submitPlan(appSession.localId)
      .then(() => window.htmldocs.agents.get(appSession.localId).then(setAppSession))
  }, [appSession])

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
    }
  }, [isPlan, appSession, stageDocHtml, sawAssistant, approvePlan])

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
      }),
    })

    if (isTerminal) {
      if (!mirror) return undefined
      const out: StageTab[] = [statusTab(mirror.title ?? session.title)]
      // Hook-written HTML (exact cloud-canvas fragment) is the richest plan/
      // deliverable; else render the transcript's plan-mode markdown.
      if (stage?.html) {
        out.push({
          id: 'deliverable',
          kind: stage.source === 'debrief' ? 'summary' : 'plan',
          label: stage.source === 'debrief' ? 'Summary' : 'Deliverable',
          html: stage.html,
          fullDocument: false,
        })
      } else if (mirror.planMarkdown) {
        out.push({
          id: 'plan',
          kind: 'plan',
          label: 'Plan',
          html: markdownToDocHtml(mirror.planMarkdown, 'Plan'),
        })
      }
      return out
    }

    if (!appSession) return undefined
    const out: StageTab[] = [statusTab(docTitle ?? appSession.title)]
    if (stageDocHtml) {
      out.push({
        id: 'plan',
        kind: appSession.kind === 'plan' ? 'plan' : 'summary',
        label: appSession.kind === 'plan' ? 'Plan' : 'Deliverable',
        html: stageDocHtml,
      })
    }
    // Once execution is underway (plan approved), a Summary report artifact —
    // the 'final status report after the diff' — sits alongside the frozen
    // Plan and the live Status.
    if (appSession.planSubmitted) {
      const outcome =
        [...(appSession.messages ?? [])].reverse().find((m) => m.role === 'assistant')?.text ?? null
      out.push({
        id: 'summary',
        kind: 'summary',
        label: 'Summary',
        html: buildSummaryHtml({
          title: docTitle ?? appSession.title,
          done: !working,
          outcome,
          diff,
          todos: appSession.todos ?? [],
        }),
      })
    }
    return out
  }, [
    isTerminal,
    mirror,
    session.title,
    stage,
    appSession,
    docTitle,
    goal,
    phase,
    working,
    diff,
    activity,
    stageDocHtml,
  ])

  // Smart default tab: the Plan while it's under review (the thing to approve),
  // the live Status once execution starts. The user's pick always wins.
  const defaultTab =
    !isTerminal && appSession && appSession.kind === 'plan' && !appSession.planSubmitted && stageDocHtml
      ? 'plan'
      : 'status'
  const activeTab = pickedTab ?? defaultTab

  return (
    <div className="flex h-full flex-col bg-paper">
      {/* Dark topbar */}
      <div className="titlebar-drag flex h-12 shrink-0 items-center gap-3 bg-ink px-4">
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
              ? 'border-[rgba(188,91,60,0.4)] bg-[rgba(188,91,60,0.25)] text-[#F5C4B2]'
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
                ? 'border-[#F5C4B2]/40 text-[#F5C4B2]'
                : 'border-white/15 text-white/60'
            }`}
          >
            <option value="acceptEdits">auto-accept</option>
            <option value="bypassPermissions">skip perms ⚠</option>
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
            className="rounded bg-clay px-2.5 py-1 text-[10.5px] font-bold text-white hover:opacity-90"
          >
            Approve plan ▸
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

      {/* Body */}
      <div className="flex min-h-0 flex-1">
        {/* Left: stage hero + activity strip */}
        <div className="flex min-w-0 flex-1 flex-col border-r border-hairline">
          <div className="min-h-0 flex-1 overflow-hidden bg-white">
            <StagePanel
              stage={stage}
              planMarkdown={mirror?.planMarkdown ?? null}
              docHtml={stageDocHtml}
              docLabel={appSession?.kind === 'plan' && !appSession.planSubmitted ? 'Plan — under review' : 'Deliverable'}
              onAction={handleStageAction}
              tabs={tabs}
              activeTabId={activeTab}
              onTabChange={setPickedTab}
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
            />
          </div>
        </div>
      </div>
    </div>
  )
}
