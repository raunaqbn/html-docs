import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  Cloud,
  Code2,
  Download,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  KeyRound,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react'
import type {
  CloudDocViewSummary,
  CloudFolderSummary,
  CloudLibraryView,
  CloudSyncStatus,
} from '../../../shared/ipc-contract'

const STATUS_LABEL: Record<CloudSyncStatus, { text: string; cls: string } | null> = {
  // Quiet library look: only states that need attention get a chip.
  'not-pulled': null,
  'in-sync': null,
  'local-changes': { text: 'local changes', cls: 'bg-amber-100 text-amber-700' },
  'remote-changes': { text: 'remote changes', cls: 'bg-blue-100 text-blue-700' },
  conflict: { text: 'conflict', cls: 'bg-red-100 text-red-700' },
  'missing-local': { text: 'file missing', cls: 'bg-red-100 text-red-700' },
}

type Tab = 'all' | 'shared' | 'published'

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function CloudScreen({
  onOpenDoc,
  onClose,
}: {
  onOpenDoc: (docId: string) => void
  onClose: () => void
}) {
  const [hasKey, setHasKey] = useState<boolean | null>(null)
  const [keyInput, setKeyInput] = useState('')
  const [showKeyForm, setShowKeyForm] = useState(false)
  const [lib, setLib] = useState<CloudLibraryView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [tab, setTab] = useState<Tab>('all')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  const base = lib?.baseUrl ?? 'https://www.html-docs.com'

  const refresh = useCallback(async () => {
    setError(null)
    setLoading(true)
    try {
      const ok = await window.htmldocs.sync.hasApiKey()
      setHasKey(ok)
      if (ok) {
        // Last snapshot first so the tab paints instantly, then fresh data.
        const cached = await window.htmldocs.sync.library({ cached: true })
        if (cached) setLib(cached)
        setLib(await window.htmldocs.sync.library())
        setShowKeyForm(false)
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      // A stored-but-rejected key is a dead end without re-entry: surface
      // the key form so the user can paste a fresh one.
      if (/401|403|invalid|revoked/i.test(msg)) setShowKeyForm(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyId(null)
    }
  }

  /** Open in the workspace editor, pulling into the vault first if needed. */
  const openDoc = (doc: CloudDocViewSummary) =>
    act(doc.id, async () => {
      if (!doc.relPath || doc.status === 'missing-local') {
        await window.htmldocs.sync.pull(doc.id, { force: true })
        await refresh()
      }
      onOpenDoc(doc.id)
    })

  const pullDoc = (doc: CloudDocViewSummary) =>
    act(doc.id, async () => {
      const force =
        doc.status === 'local-changes' || doc.status === 'conflict'
          ? confirm('Local changes will be overwritten by the cloud version. Continue?')
          : true
      if (force) {
        await window.htmldocs.sync.pull(doc.id, { force: true })
        await refresh()
      }
    })

  const pushDoc = (doc: CloudDocViewSummary) =>
    act(doc.id, async () => {
      const force =
        doc.status === 'remote-changes' || doc.status === 'conflict'
          ? confirm(
              'The cloud version changed since your last sync. Overwrite it with your local file? (Push re-derives regions server-side; cloud comments on this doc are orphaned.)',
            )
          : true
      if (force) {
        await window.htmldocs.sync.push(doc.id, { force: true })
        await refresh()
      }
    })

  const createEmptyPage = () =>
    act('new-page', async () => {
      const { cloudId } = await window.htmldocs.sync.createEmptyDoc('Untitled')
      await refresh()
      onOpenDoc(cloudId)
    })

  const importDoc = () =>
    act('import-doc', async () => {
      const result = await window.htmldocs.sync.importDocFile()
      if (result) {
        await refresh()
        onOpenDoc(result.cloudId)
      }
    })

  const createFolder = () =>
    act('new-folder', async () => {
      const name = newFolderName.trim()
      if (!name) return
      await window.htmldocs.sync.createFolder(name)
      setNewFolderName('')
      setNewFolderOpen(false)
      await refresh()
    })

  const docs = lib?.docs ?? []
  const folders = lib?.folders ?? []
  const sites = lib?.sites ?? []
  const activeFolder = folderId ? (folders.find((f) => f.id === folderId) ?? null) : null

  // folder_id ships with the server's next deploy; until then every doc
  // lands in the root list and folders just show empty.
  const visibleDocs = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = folderId ? docs.filter((d) => d.folder_id === folderId) : docs
    if (q) list = list.filter((d) => d.title.toLowerCase().includes(q))
    return [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  }, [docs, folderId, query])

  const visibleFolders = useMemo(
    () => folders.filter((f) => (folderId ? f.parent_folder_id === folderId : !f.parent_folder_id)),
    [folders, folderId],
  )

  const navItem = (
    target: Tab,
    icon: React.ReactNode,
    label: string,
    count: number | null,
  ) => (
    <button
      onClick={() => {
        setTab(target)
        setFolderId(null)
      }}
      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] ${
        tab === target ? 'bg-accent-soft font-medium' : 'hover:bg-muted'
      }`}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {count !== null && (
        <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground">
          {count}
        </span>
      )}
    </button>
  )

  return (
    <div className="flex h-full flex-col">
      <header className="titlebar-drag flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 pt-2">
        <Cloud size={15} className="text-clay" />
        <h1 className="text-sm font-semibold">Cloud — html-docs.com</h1>
        <div className="flex-1" />
        {hasKey && (
          <button
            title="Replace API key"
            onClick={() => setShowKeyForm((v) => !v)}
            className="rounded-md p-1.5 hover:bg-muted"
          >
            <KeyRound size={14} />
          </button>
        )}
        <button
          title="Refresh"
          onClick={() => void refresh()}
          className="rounded-md p-1.5 hover:bg-muted"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
        <button title="Close" onClick={onClose} className="rounded-md p-1.5 hover:bg-muted">
          <X size={14} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {hasKey && (
          <aside className="w-52 shrink-0 overflow-y-auto border-r border-border p-3">
            <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Library
            </p>
            <nav className="space-y-0.5">
              {navItem('all', <FileText size={14} />, 'All Pages', docs.length || null)}
              {navItem('shared', <Users size={14} />, 'Shared with me', null)}
              {navItem('published', <Globe size={14} />, 'Published Sites', sites.length || null)}
            </nav>
            <p className="mb-2 mt-6 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Create
            </p>
            <button
              onClick={() => window.open(`${base}/chat`)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] hover:bg-muted"
            >
              <Sparkles size={14} className="text-clay" />
              Chat with Docsmith
            </button>
          </aside>
        )}

        <div className="min-w-0 flex-1 overflow-y-auto">
          {(hasKey === false || showKeyForm) && (
            <div className="mx-auto mb-4 mt-6 max-w-md rounded-lg border border-border bg-card p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <KeyRound size={14} /> {hasKey ? 'Replace your API key' : 'Connect your account'}
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                {hasKey
                  ? 'The stored key was rejected (invalid or revoked). Generate a new API key at html-docs.com → Settings → Developers and paste it here.'
                  : "Paste an API key (hdk_…) from html-docs.com → Settings → Developers. It's stored encrypted on this machine."}
              </p>
              <div className="flex gap-2">
                <input
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="hdk_…"
                  className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none"
                />
                <button
                  disabled={!keyInput.trim().startsWith('hdk_')}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-40"
                  onClick={() => {
                    setKeyInput('')
                    void window.htmldocs.sync.setApiKey(keyInput.trim()).then(refresh)
                  }}
                >
                  {hasKey ? 'Replace' : 'Connect'}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="mx-auto mb-3 mt-4 max-w-3xl rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {hasKey && !lib && loading && (
            <div className="mx-auto max-w-4xl px-8 py-10">
              <div className="mb-8 grid grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
                ))}
              </div>
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="mb-2 h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          )}

          {hasKey && lib && tab === 'all' && (
            <div className="mx-auto max-w-4xl px-8 pb-16">
              {/* ── Start something new ─────────────────────────────── */}
              {!folderId && (
                <section className="border-b border-border py-8">
                  <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Start something new
                  </p>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <HeroCard
                      icon={<Plus size={15} />}
                      title="Empty page"
                      caption="start from scratch"
                      busy={busyId === 'new-page'}
                      onClick={createEmptyPage}
                    />
                    <HeroCard
                      icon={<Sparkles size={15} />}
                      title="Generate with AI"
                      caption="docsmith drafts it"
                      onClick={() => window.open(`${base}/chat`)}
                    />
                    <HeroCard
                      icon={<Download size={15} />}
                      title="Import a doc"
                      caption="html from disk"
                      busy={busyId === 'import-doc'}
                      onClick={importDoc}
                    />
                    <HeroCard
                      icon={<Code2 size={15} />}
                      title="Import an artifact"
                      caption="from claude / chatgpt"
                      onClick={() => window.open(`${base}/documents`)}
                    />
                  </div>
                </section>
              )}

              {/* ── My Documents (folders) ──────────────────────────── */}
              <section className="border-b border-border py-8">
                <div className="mb-4 flex items-center gap-2">
                  {folderId ? (
                    <button
                      onClick={() => setFolderId(activeFolder?.parent_folder_id ?? null)}
                      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-sm text-muted-foreground hover:bg-muted"
                    >
                      <ChevronLeft size={14} /> My Documents
                    </button>
                  ) : (
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Folder size={14} className="text-muted-foreground" /> My Documents
                    </span>
                  )}
                  {activeFolder && (
                    <span className="text-sm font-medium">/ {activeFolder.title}</span>
                  )}
                  <div className="flex-1" />
                  {newFolderOpen ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void createFolder()
                          if (e.key === 'Escape') setNewFolderOpen(false)
                        }}
                        placeholder="Folder name"
                        className="w-40 rounded-md border border-border bg-background px-2 py-1 text-xs outline-none"
                      />
                      <button
                        disabled={!newFolderName.trim() || busyId === 'new-folder'}
                        onClick={() => void createFolder()}
                        className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground disabled:opacity-40"
                      >
                        Create
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setNewFolderOpen(true)}
                      className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      <FolderPlus size={13} /> New folder
                    </button>
                  )}
                </div>
                {visibleFolders.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {visibleFolders.map((f) => (
                      <FolderCard key={f.id} folder={f} onOpen={() => setFolderId(f.id)} />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {folderId ? 'No subfolders.' : 'No folders yet — create one to organize pages.'}
                  </p>
                )}
              </section>

              {/* ── Pick up where you left off ──────────────────────── */}
              <section className="py-8">
                <div className="mb-4 flex items-center gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {folderId ? `Pages in ${activeFolder?.title ?? 'folder'}` : 'Pick up where you left off'}
                  </p>
                  <div className="flex-1" />
                  <div className="flex items-center rounded-md border border-border">
                    <button
                      title="List view"
                      onClick={() => setView('list')}
                      className={`rounded-l-md p-1.5 ${view === 'list' ? 'bg-accent-soft' : 'hover:bg-muted'}`}
                    >
                      <List size={13} />
                    </button>
                    <button
                      title="Grid view"
                      onClick={() => setView('grid')}
                      className={`rounded-r-md p-1.5 ${view === 'grid' ? 'bg-accent-soft' : 'hover:bg-muted'}`}
                    >
                      <LayoutGrid size={13} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1.5">
                    <Search size={13} className="text-muted-foreground" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search pages…"
                      className="w-36 bg-transparent text-xs outline-none"
                    />
                  </div>
                </div>

                {visibleDocs.length === 0 && !loading && (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    {query
                      ? 'No pages match your search.'
                      : folderId
                        ? 'No pages in this folder yet.'
                        : 'No documents in your account yet.'}
                  </p>
                )}

                {view === 'list' ? (
                  <div>
                    {visibleDocs.map((doc) => (
                      <DocRow
                        key={doc.id}
                        doc={doc}
                        busy={busyId === doc.id}
                        onOpen={() => void openDoc(doc)}
                        onPull={() => void pullDoc(doc)}
                        onPush={() => void pushDoc(doc)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                    {visibleDocs.map((doc) => (
                      <DocCard
                        key={doc.id}
                        doc={doc}
                        busy={busyId === doc.id}
                        onOpen={() => void openDoc(doc)}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {hasKey && lib && tab === 'shared' && (
            <div className="mx-auto max-w-md px-8 py-20 text-center">
              <Users size={22} className="mx-auto mb-3 text-muted-foreground" />
              <p className="mb-1 text-sm font-medium">Shared with me</p>
              <p className="mb-4 text-xs text-muted-foreground">
                Documents shared with you live on the web for now.
              </p>
              <button
                onClick={() => window.open(`${base}/documents?tab=shared`)}
                className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground"
              >
                Open on html-docs.com
              </button>
            </div>
          )}

          {hasKey && lib && tab === 'published' && (
            <div className="mx-auto max-w-3xl px-8 py-8">
              <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Published Sites
              </p>
              {sites.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No published sites yet. Publish a folder as a site on html-docs.com.
                </p>
              )}
              {sites.map((site) => (
                <button
                  key={site.id}
                  onClick={() => window.open(`${base}/site/${site.slug}`)}
                  className="mb-2 flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left hover:border-clay"
                >
                  <span className="rounded-md bg-muted p-1.5">
                    <Globe size={14} className="text-muted-foreground" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {site.name || site.slug}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      /site/{site.slug} · {site.access}
                      {site.published_at && <> · published {fmtDate(site.published_at)}</>}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function HeroCard({
  icon,
  title,
  caption,
  onClick,
  busy,
}: {
  icon: React.ReactNode
  title: string
  caption: string
  onClick: () => void
  busy?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="rounded-lg border border-border bg-card p-4 text-left hover:border-clay disabled:opacity-50"
    >
      <span className="mb-2 block text-clay">
        {busy ? <RefreshCw size={15} className="animate-spin" /> : icon}
      </span>
      <span className="block text-sm font-medium">{title}</span>
      <span className="block text-[11px] text-muted-foreground">{caption}</span>
    </button>
  )
}

function FolderCard({ folder, onOpen }: { folder: CloudFolderSummary; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-3 text-left hover:border-clay"
    >
      <span className="rounded-md bg-muted p-1.5">
        <Folder size={14} className="text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{folder.title}</span>
    </button>
  )
}

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-700">
      <span className="size-1.5 rounded-full bg-green-600" /> live
    </span>
  )
}

function DocRow({
  doc,
  busy,
  onOpen,
  onPull,
  onPush,
}: {
  doc: CloudDocViewSummary
  busy: boolean
  onOpen: () => void
  onPull: () => void
  onPush: () => void
}) {
  const chip = STATUS_LABEL[doc.status]
  return (
    <div
      onClick={onOpen}
      className="group mb-1.5 flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 hover:border-clay"
    >
      <span className="rounded-md bg-muted p-1.5">
        <FileText size={14} className="text-muted-foreground" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            className="truncate text-[15px]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {doc.title}
          </span>
          {doc.published_slug && <LiveBadge />}
        </div>
        <div className="text-[11px] text-muted-foreground">
          {fmtDate(doc.updated_at)}
          {doc.relPath && <> · {doc.relPath}</>}
        </div>
      </div>
      {chip && (
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${chip.cls}`}>
          {chip.text}
        </span>
      )}
      {busy ? (
        <RefreshCw size={13} className="animate-spin text-muted-foreground" />
      ) : (
        <span
          className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            title="Pull from cloud"
            onClick={onPull}
            className="rounded-md border border-border p-1.5 hover:bg-muted"
          >
            <Download size={13} />
          </button>
          <button
            title="Push to cloud"
            disabled={!doc.relPath || doc.status === 'missing-local'}
            onClick={onPush}
            className="rounded-md border border-border p-1.5 hover:bg-muted disabled:opacity-40"
          >
            <Upload size={13} />
          </button>
        </span>
      )}
    </div>
  )
}

function DocCard({
  doc,
  busy,
  onOpen,
}: {
  doc: CloudDocViewSummary
  busy: boolean
  onOpen: () => void
}) {
  return (
    <button
      onClick={onOpen}
      disabled={busy}
      className="rounded-lg border border-border bg-card p-4 text-left hover:border-clay disabled:opacity-50"
    >
      <span className="mb-2 inline-block rounded-md bg-muted p-1.5">
        <FileText size={14} className="text-muted-foreground" />
      </span>
      <span
        className="mb-1 block truncate text-[15px]"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {doc.title}
      </span>
      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
        {fmtDate(doc.updated_at)}
        {doc.published_slug && <LiveBadge />}
      </span>
    </button>
  )
}
