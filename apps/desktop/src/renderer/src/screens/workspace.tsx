import { useEffect, useMemo, useState } from 'react'
import { Cloud, FileText, FolderSync, Moon, Radar, Settings, Sun, Trash2 } from 'lucide-react'
import type { FleetSessionSummary, VaultDocMeta, VaultInfo } from '../../../shared/ipc-contract'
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
  onSwitchVault,
}: {
  vault: VaultInfo
  docs: VaultDocMeta[]
  onSwitchVault: () => void
}) {
  const [mode, setMode] = useState<Mode>({ view: 'mission' })
  const [theme, toggleTheme] = useTheme()
  const [activeDocId, setActiveDocId] = useState<string | null>(null)
  const [debugStageHtml, setDebugStageHtml] = useState<string | null>(null)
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

  // If the active doc disappears (deleted/renamed externally), deselect.
  useEffect(() => {
    if (activeDocId && !docs.some((d) => d.docId === activeDocId)) {
      setActiveDocId(null)
    }
  }, [docs, activeDocId])

  const vaultName = vault.path.split('/').filter(Boolean).pop() ?? vault.path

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
        onClick={() => setMode({ view } as Mode)}
        className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
          active ? 'bg-accent-soft text-ink' : 'text-ink-3 hover:bg-ink/5 hover:text-ink'
        }`}
      >
        {icon}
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
      {/* Icon rail — 64px wide so the macOS traffic lights (x:7, ~52px wide)
          sit fully inside it, above the icons. */}
      <aside className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-hairline bg-paper pb-3 pt-11">
        <div className="titlebar-drag absolute left-0 top-0 h-10 w-16" />
        {railButton('mission', <Radar size={17} />, 'Mission Control')}
        {railButton('docs', <FileText size={17} />, 'Documents (local vault)')}
        {railButton('cloud', <Cloud size={17} />, 'Cloud sync')}
        <div className="flex-1" />
        {railButton('settings', <Settings size={16} />, 'Settings & usage analytics')}
        <button
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-3 hover:bg-ink/5 hover:text-ink"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          title="Switch vault…"
          onClick={onSwitchVault}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-3 hover:bg-ink/5 hover:text-ink"
        >
          <FolderSync size={16} />
        </button>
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
