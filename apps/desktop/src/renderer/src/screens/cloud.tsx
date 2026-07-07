import { useCallback, useEffect, useState } from 'react'
import { Cloud, Download, KeyRound, RefreshCw, Upload, X } from 'lucide-react'
import type { CloudDocViewSummary, CloudSyncStatus } from '../../../shared/ipc-contract'

const STATUS_LABEL: Record<CloudSyncStatus, { text: string; cls: string }> = {
  'not-pulled': { text: 'not pulled', cls: 'bg-muted text-muted-foreground' },
  'in-sync': { text: 'in sync', cls: 'bg-green-100 text-green-700' },
  'local-changes': { text: 'local changes', cls: 'bg-amber-100 text-amber-700' },
  'remote-changes': { text: 'remote changes', cls: 'bg-blue-100 text-blue-700' },
  conflict: { text: 'conflict', cls: 'bg-red-100 text-red-700' },
  'missing-local': { text: 'file missing', cls: 'bg-red-100 text-red-700' },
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
  const [docs, setDocs] = useState<CloudDocViewSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setError(null)
    setLoading(true)
    try {
      const ok = await window.htmldocs.sync.hasApiKey()
      setHasKey(ok)
      if (ok) {
        setDocs(await window.htmldocs.sync.list())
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

  const act = async (cloudId: string, fn: () => Promise<unknown>) => {
    setBusyId(cloudId)
    setError(null)
    try {
      await fn()
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="pl-tl titlebar-drag flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 pt-2">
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

      <div className="flex-1 overflow-y-auto p-6">
        {(hasKey === false || showKeyForm) && (
          <div className="mx-auto mb-4 max-w-md rounded-lg border border-border bg-card p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <KeyRound size={14} />{' '}
              {hasKey ? 'Replace your API key' : 'Connect your account'}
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
          <div className="mx-auto mb-3 max-w-2xl rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {hasKey && (
          <div className="mx-auto max-w-2xl">
            <p className="mb-3 text-xs text-muted-foreground">
              Your online documents. Pull copies a doc into the vault's
              <code className="mx-1">cloud/</code> folder; push replaces the
              online version with your local file. Nothing syncs
              automatically.
            </p>
            {docs.map((doc) => {
              const badge = STATUS_LABEL[doc.status]
              const busy = busyId === doc.id
              return (
                <div
                  key={doc.id}
                  className="mb-2 flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{doc.title}</div>
                    <div className="text-[11px] text-muted-foreground">
                      updated {new Date(doc.updated_at).toLocaleString()}
                      {doc.relPath && <> · {doc.relPath}</>}
                    </div>
                  </div>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                    {badge.text}
                  </span>
                  {doc.relPath && doc.status !== 'missing-local' && (
                    <button
                      className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
                      onClick={() => onOpenDoc(doc.id)}
                    >
                      Open
                    </button>
                  )}
                  <button
                    title="Pull from cloud"
                    disabled={busy}
                    className="rounded-md border border-border p-1.5 hover:bg-muted disabled:opacity-40"
                    onClick={() =>
                      void act(doc.id, async () => {
                        const force =
                          doc.status === 'local-changes' || doc.status === 'conflict'
                            ? confirm('Local changes will be overwritten by the cloud version. Continue?')
                            : true
                        if (force) await window.htmldocs.sync.pull(doc.id, { force: true })
                      })
                    }
                  >
                    <Download size={13} />
                  </button>
                  <button
                    title="Push to cloud"
                    disabled={busy || !doc.relPath || doc.status === 'missing-local'}
                    className="rounded-md border border-border p-1.5 hover:bg-muted disabled:opacity-40"
                    onClick={() =>
                      void act(doc.id, async () => {
                        const force =
                          doc.status === 'remote-changes' || doc.status === 'conflict'
                            ? confirm(
                                'The cloud version changed since your last sync. Overwrite it with your local file? (Push re-derives regions server-side; cloud comments on this doc are orphaned.)',
                              )
                            : true
                        if (force) await window.htmldocs.sync.push(doc.id, { force: true })
                      })
                    }
                  >
                    <Upload size={13} />
                  </button>
                </div>
              )
            })}
            {docs.length === 0 && !loading && (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No documents in your account yet.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
