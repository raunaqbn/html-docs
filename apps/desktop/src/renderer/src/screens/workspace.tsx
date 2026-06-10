import { useEffect, useMemo, useState } from 'react'
import { Bot, Cloud } from 'lucide-react'
import type { VaultDocMeta, VaultInfo } from '../../../shared/ipc-contract'
import { EditorScreen } from '../editor/editor-screen'
import { ChatPanel, type DocsmithRequest } from '../chat/chat-panel'
import { CloudScreen } from './cloud'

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
  const [activeDocId, setActiveDocId] = useState<string | null>(null)
  const [showChat, setShowChat] = useState(false)
  const [showCloud, setShowCloud] = useState(false)
  const [docsmithRequest, setDocsmithRequest] = useState<DocsmithRequest | null>(null)
  const groups = useMemo(() => groupByFolder(docs), [docs])

  // Smoke-test hook: auto-open the first doc when launched with
  // HTMLDOCS_AUTOOPEN=1 so screenshots exercise the editor screen.
  useEffect(() => {
    void window.htmldocs.debug.flags().then((flags) => {
      if (flags.autoOpenFirstDoc && docs.length > 0) {
        setActiveDocId((cur) => cur ?? docs[0].docId)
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

  return (
    <div className="flex h-screen">
      <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-muted/40">
        <div className="titlebar-drag flex h-12 items-center px-4 pt-2">
          <span className="truncate text-sm font-semibold" title={vault.path}>
            {vaultName}
          </span>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-2">
          {docs.length === 0 && (
            <p className="px-2 py-4 text-xs text-muted-foreground">
              No .html files in this folder yet.
            </p>
          )}
          {[...groups.entries()].map(([folder, items]) => (
            <div key={folder || '(root)'} className="mb-2">
              {folder && (
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {folder}
                </div>
              )}
              {items.map((doc) => (
                <button
                  key={doc.docId}
                  onClick={() => setActiveDocId(doc.docId)}
                  className={`block w-full truncate rounded-md px-2 py-1.5 text-left text-sm ${
                    doc.docId === activeDocId
                      ? 'bg-accent-soft font-medium text-foreground'
                      : 'text-foreground/80 hover:bg-muted'
                  }`}
                  title={doc.relPath}
                >
                  {doc.title}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-2">
          <button
            onClick={() => {
              // window.prompt is unsupported in Electron — and the web flow
              // doesn't ask either: create a blank doc immediately, focus
              // the title for rename, start typing.
              void window.htmldocs.vault
                .createDoc({ title: 'Untitled' })
                .then((meta) => setActiveDocId(meta.docId))
            }}
            className="w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-accent hover:bg-muted"
          >
            + New document
          </button>
          <button
            onClick={() => setShowCloud(true)}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted"
          >
            <Cloud size={12} /> Cloud
          </button>
          <button
            onClick={onSwitchVault}
            className="w-full rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted"
          >
            Switch vault…
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {showCloud ? (
          <CloudScreen
            onOpenDoc={(docId) => {
              setActiveDocId(docId)
              setShowCloud(false)
            }}
            onClose={() => setShowCloud(false)}
          />
        ) : activeDocId ? (
          <EditorScreen
            key={activeDocId}
            docId={activeDocId}
            onDocsmith={(docId, docTitle) => {
              setShowChat(true)
              setDocsmithRequest((prev) => ({
                docId,
                docTitle,
                nonce: (prev?.nonce ?? 0) + 1,
              }))
            }}
          />
        ) : (
          <div className="titlebar-drag relative flex flex-1 items-center justify-center text-sm text-muted-foreground">
            Select a document
          </div>
        )}
      </main>

      {!showChat && (
        <button
          title="Agent chat"
          onClick={() => setShowChat(true)}
          className="fixed bottom-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white shadow-lg hover:opacity-90"
        >
          <Bot size={18} />
        </button>
      )}
      {showChat && (
        <ChatPanel
          docsmithRequest={docsmithRequest}
          onOpenDoc={(docId) => setActiveDocId(docId)}
          onClose={() => setShowChat(false)}
        />
      )}
    </div>
  )
}
