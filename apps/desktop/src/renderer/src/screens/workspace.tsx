import { useEffect, useMemo, useState } from 'react'
import { Bot, Clock3, Cloud, FileText, FolderSync, GitFork, GitPullRequest, Moon, Plus, Puzzle, Radar, Search, Settings, Sun, Trash2 } from 'lucide-react'
import type { FleetSessionSummary, ProjectRef, ProjectTaskSummary, SessionSummary, VaultDocMeta, VaultInfo } from '../../../shared/ipc-contract'
import { useTheme } from '../theme'
import { EditorScreen } from '../editor/editor-screen'
import { CloudScreen } from './cloud'
import { MissionControl, toFleetCard } from './mission-control'
import { SessionDetail } from './session-detail'
import { SettingsScreen } from './settings'
import { StagePanel, type StageAction } from '../session/stage-panel'

type Mode =
  | { view: 'mission' }
  | { view: 'session'; session: FleetSessionSummary }
  | { view: 'docs' }
  | { view: 'cloud' }
  | { view: 'settings' }

/** Group flat relPaths into a one-level folder tree for the sidebar. */
function groupByFolder(docs: VaultDocMeta[]): Map<string, VaultDocMeta[]> {
  const groups = new Map<string, VaultDocMeta[]>()
  for (const doc of docs) {
    const slash = doc.relPath.lastIndexOf('/')
    const folder = slash === -1 ? '' : doc.relPath.slice(0, slash)
    const list = groups.get(folder) ?? []
    list.push(doc)
    groups.set(folder, list)
  }
  return new Map([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)))
}

export function Workspace({
  vault,
  docs,
  projects,
  onOpenProject,
  pendingTaskProjectPath,
  onStartProjectTask,
  onPendingTaskHandled,
  onSwitchVault,
}: {
  vault: VaultInfo
  docs: VaultDocMeta[]
  projects: ProjectRef[]
  onOpenProject: (path: string) => Promise<void>
  /** Project selected from its row's task launcher. */
  pendingTaskProjectPath: string | null
  onStartProjectTask: (path: string) => Promise<void>
  onPendingTaskHandled: () => void
  onSwitchVault: () => void
}) {
  const [mode, setMode] = useState<Mode>({ view: 'mission' })
  const [theme, toggleTheme] = useTheme()
  const [activeDocId, setActiveDocId] = useState<string | null>(null)
  const [debugStageHtml, setDebugStageHtml] = useState<string | null>(null)
  const [recentSessions, setRecentSessions] = useState<SessionSummary[]>([])
  const [projectTasks, setProjectTasks] = useState<ProjectTaskSummary[]>([])
  /** null = cross-project Mission Control; a path = that project's tasks. */
  const [projectScope, setProjectScope] = useState<string | null>(null)
  const [newTaskNonce, setNewTaskNonce] = useState(0)
  const groups = useMemo(() => groupByFolder(docs), [docs])

  // Smoke-test hook: auto-open the first doc when launched with
  // HTMLDOCS_AUTOOPEN=1 so screenshots exercise the editor screen.
  useEffect(() => {
    void window.htmldocs.debug.flags().then(async (flags) => {
      if (flags.autoOpenFirstDoc && docs.length > 0) {
        setMode({ view: 'docs' })
        setActiveDocId((cur) => cur ?? docs[0].docId)
      }
      if (flags.openView === 'settings' || flags.openView === 'cloud' || flags.openView === 'docs') {
        setMode({ view: flags.openView } as Mode)
      }
      if (flags.autoOpenSession) {
        const fleet = await window.htmldocs.agents.fleetList()
        const target =
          flags.autoOpenSession === 'first'
            ? fleet[0]
            : fleet.find((f) => f.sessionId === flags.autoOpenSession) ??
              fleet.find((f) => f.localId === flags.autoOpenSession)
        if (target) setMode({ view: 'session', session: target })
      }
      if (flags.startPlanGoal) {
        const { session } = await window.htmldocs.agents.startPlan(flags.startPlanGoal, null)
        setMode({ view: 'session', session: toFleetCard(session) })
      }
      if (flags.stageDocRelPath) {
        const meta = docs.find((d) => d.relPath === flags.stageDocRelPath)
        if (meta) {
          const doc = await window.htmldocs.vault.readDoc(meta.docId)
          const html = doc.shellHtml.replace(
            /\{\{(region-[a-z0-9-]+)\}\}/g,
            (_m, key: string) => doc.regions[key] ?? '',
          )
          setDebugStageHtml(html)
        }
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const refresh = () => void window.htmldocs.agents.projectTasks(projects).then(setProjectTasks)
    refresh()
    return window.htmldocs.agents.onEvent(refresh)
  }, [projects])

  // If the active doc disappears (deleted/renamed externally), deselect.
  useEffect(() => {
    if (activeDocId && !docs.some((d) => d.docId === activeDocId)) {
      setActiveDocId(null)
    }
  }, [docs, activeDocId])

  const vaultName = vault.path.split('/').filter(Boolean).pop() ?? vault.path

  useEffect(() => {
    const refresh = () => void window.htmldocs.agents.list().then(setRecentSessions)
    refresh()
    return window.htmldocs.agents.onEvent(refresh)
  }, [])

  // A project can be different from the active vault. Once App has switched
  // the vault, open the composer in that project's Mission Control view.
  useEffect(() => {
    if (pendingTaskProjectPath !== vault.path) return
    setProjectScope(vault.path)
    setMode({ view: 'mission' })
    setNewTaskNonce((n) => n + 1)
    onPendingTaskHandled()
  }, [pendingTaskProjectPath, vault.path, onPendingTaskHandled])

  const openDoc = (docId: string) => {
    setActiveDocId(docId)
    setMode({ view: 'docs' })
  }

  /** Fork a terminal session into the app, optionally sending a first
   *  message, and swap the view to the live in-app session. */
  const forkIntoApp = (sessionId: string, firstMessage?: string) => {
    void window.htmldocs.agents.resumeDiscovered(sessionId).then(async (s) => {
      if (firstMessage) await window.htmldocs.agents.send(s.localId, firstMessage)
      setMode({ view: 'session', session: toFleetCard(s) })
    })
  }

  const railButton = (
    view: 'mission' | 'docs' | 'cloud' | 'settings',
    icon: React.ReactNode,
    label: string,
  ) => {
    const active = mode.view === view || (view === 'mission' && mode.view === 'session')
    return (
      <button
        title={label}
        onClick={() => {
          if (view === 'mission') setProjectScope(null)
          setMode({ view } as Mode)
        }}
        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
          active ? 'bg-white/10 text-white' : 'text-white/65 hover:bg-white/7 hover:text-white'
        }`}
      >
        {icon}
        <span>{label}</span>
      </button>
    )
  }

  // Debug: render a plan doc straight into the stage (verifies generative UI).
  if (debugStageHtml !== null) {
    return (
      <div className="h-screen bg-card">
        <StagePanel
          stage={null}
          planMarkdown={null}
          docHtml={debugStageHtml}
          docLabel="Plan — under review"
          onAction={(a: StageAction) => console.log('stage action:', a)}
        />
      </div>
    )
  }

  return (
    <div className="flex h-screen bg-paper">
      {/* Harness control plane: sessions are primary, documents are context. */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-white/10 bg-chrome px-3 pb-3 pt-11 text-chrome-foreground">
        <div className="titlebar-drag absolute left-0 top-0 h-10 w-60" />
        <div className="mb-5 flex items-center justify-between px-1"><span className="text-xl font-semibold tracking-tight">Harness</span><button title="Search tasks (coming soon)" className="rounded p-1 text-white/55 hover:bg-white/10 hover:text-white"><Search size={17} /></button></div>
        <button onClick={() => void onStartProjectTask(vault.path)} className="mb-2 flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-[13px] font-bold text-chrome"><Plus size={16} /> New task</button>
        <nav className="space-y-0.5">
          {railButton('mission', <Radar size={16} />, 'Mission Control')}
          {railButton('cloud', <Cloud size={16} />, 'HTML Docs Cloud')}
          <button title="Each task includes a Diff canvas for its working tree. A cross-project repository integration is coming soon." className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/40"><GitFork size={16} /> Version control <span className="ml-auto text-[10px]">in task</span></button>
          <button title="GitHub pull-request integrations can be added through Plugins." className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/40"><GitPullRequest size={16} /> Pull requests <span className="ml-auto text-[10px]">soon</span></button>
          <button title="Scheduled agent runs will appear here." className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/40"><Clock3 size={16} /> Scheduled <span className="ml-auto text-[10px]">soon</span></button>
          <button title="Plugins connect external tools to the harness." className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/40"><Puzzle size={16} /> Plugins <span className="ml-auto text-[10px]">soon</span></button>
        </nav>
        <div className="mt-7 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/40"><span>Projects</span><button title="Add project" onClick={onSwitchVault} className="text-white/65 hover:text-white"><Plus size={14} /></button></div>
        <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {projects.map((project) => {
            const isActiveProject = project.path === vault.path
            const projectSessions = isActiveProject
              ? recentSessions.slice(0, 8)
              : projectTasks.filter((task) => task.projectPath === project.path).slice(0, 8)
            return <div key={project.path} className="group/project mb-1">
              <div className={`flex items-center rounded-lg ${projectScope === project.path ? 'bg-white/10' : 'hover:bg-white/7'}`}>
                <button onClick={() => { setProjectScope(project.path); setMode({ view: 'mission' }); if (!isActiveProject) void onOpenProject(project.path) }} className={`flex min-w-0 flex-1 items-center gap-2 rounded-l-lg px-2.5 py-2 text-left text-[13px] font-medium ${projectScope === project.path ? 'text-white' : 'text-white/55 hover:text-white'}`}><FolderSync size={16} /><span className="truncate">{project.name}</span>{isActiveProject && <i className="ml-auto h-1.5 w-1.5 rounded-full bg-citron" />}</button>
                <button
                  title={`Start a new task in ${project.name}`}
                  aria-label={`Start a new task in ${project.name}`}
                  onClick={() => void onStartProjectTask(project.path)}
                  className="mr-1 rounded-md p-1.5 text-white/45 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/project:opacity-100 focus:opacity-100"
                ><Plus size={14} /></button>
              </div>
              <div className="ml-4 mt-0.5 border-l border-white/10 pl-1">
                {projectSessions.length === 0 ? <p className="px-2 py-1.5 text-[10px] text-white/30">No tasks yet</p> : projectSessions.map((task) => {
                  const active = isActiveProject
                  const label = task.title
                  const busy = active && (task as SessionSummary).busy
                  return <button key={active ? (task as SessionSummary).localId : `${(task as ProjectTaskSummary).projectPath}:${(task as ProjectTaskSummary).localId}`} onClick={() => { if (active) setMode({ view: 'session', session: toFleetCard(task as SessionSummary) }); else { setProjectScope(project.path); setMode({ view: 'mission' }) } }} title={label} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] text-white/50 hover:bg-white/7 hover:text-white"><Bot size={12} className={busy ? 'text-citron' : 'text-white/35'} /><span className="min-w-0 flex-1 truncate">{label}</span>{busy && <i className="h-1.5 w-1.5 rounded-full bg-moss" />}</button>
                })}
              </div>
            </div>
          })}
        </div>
        <button title="Open this project's HTML Docs files" onClick={() => setMode({ view: 'docs' })} className="mt-2 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-white/45 hover:bg-white/7 hover:text-white"><FileText size={15} /> HTML Docs files</button>
        <div className="border-t border-white/10 pt-2">
          {railButton('settings', <Settings size={16} />, 'Providers & settings')}
        <button
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/65 hover:bg-white/7 hover:text-white"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} Theme
        </button>
        <button
          title="Switch vault…"
          onClick={onSwitchVault}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-white/65 hover:bg-white/7 hover:text-white"
        >
          <FolderSync size={16} /> Switch project
        </button>
        </div>
      </aside>

      {/* Docs sidebar (docs mode only) */}
      {mode.view === 'docs' && (
        <aside className="flex w-60 shrink-0 flex-col border-r border-hairline bg-surface">
          <div className="titlebar-drag flex h-12 flex-col justify-center px-4 pt-2">
            <span className="text-[9px] font-bold uppercase tracking-[0.13em] text-ink-3">
              Local vault
            </span>
            <span className="truncate text-sm font-semibold leading-tight text-ink" title={vault.path}>
              {vaultName}
            </span>
          </div>
          <nav className="flex-1 overflow-y-auto px-2 py-2">
            {docs.length === 0 && (
              <p className="px-2 py-4 text-xs text-ink-3">No .html files in this folder yet.</p>
            )}
            {[...groups.entries()].map(([folder, items]) => (
              <div key={folder || '(root)'} className="mb-2">
                {folder && (
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                    {folder}
                  </div>
                )}
                {items.map((doc) => (
                  <div key={doc.docId} className="group flex items-center">
                    <button
                      onClick={() => setActiveDocId(doc.docId)}
                      className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm ${
                        doc.docId === activeDocId
                          ? 'bg-accent-soft font-medium text-ink'
                          : 'text-ink-2 hover:bg-ink/5'
                      }`}
                      title={doc.relPath}
                    >
                      {doc.title}
                    </button>
                    <button
                      title={`Delete ${doc.relPath}`}
                      className="hidden shrink-0 rounded p-1 text-ink-3 hover:bg-ink/5 hover:text-clay group-hover:block"
                      onClick={() => {
                        if (confirm(`Delete "${doc.title}"? This permanently deletes ${doc.relPath}.`)) {
                          void window.htmldocs.vault.deleteDoc(doc.docId)
                        }
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </nav>
          <div className="border-t border-hairline p-2">
            <button
              onClick={() => {
                void window.htmldocs.vault
                  .createDoc({ title: 'Untitled' })
                  .then((meta) => setActiveDocId(meta.docId))
              }}
              className="w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-clay hover:bg-ink/5"
            >
              + New document
            </button>
          </div>
        </aside>
      )}

      {/* Main pane */}
      <main className="flex min-w-0 flex-1 flex-col">
        {mode.view === 'mission' && (
          <MissionControl
            vaultName={vaultName}
            projects={projects}
            projectScope={projectScope}
            onShowAllProjects={() => setProjectScope(null)}
            newTaskNonce={newTaskNonce}
            onOpenSession={(session) => setMode({ view: 'session', session })}
          />
        )}
        {mode.view === 'session' && (
          <SessionDetail
            session={mode.session}
            onBack={() => setMode({ view: 'mission' })}
            onFork={forkIntoApp}
          />
        )}
        {mode.view === 'cloud' && (
          <CloudScreen onOpenDoc={openDoc} onClose={() => setMode({ view: 'mission' })} />
        )}
        {mode.view === 'settings' && <SettingsScreen vaultPath={vault.path} />}
        {mode.view === 'docs' &&
          (activeDocId ? (
            <EditorScreen key={activeDocId} docId={activeDocId} />
          ) : (
            <div className="titlebar-drag relative flex flex-1 items-center justify-center text-sm text-ink-3">
              Select a document
            </div>
          ))}
      </main>
    </div>
  )
}
