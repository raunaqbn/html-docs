import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Save, Trash2, X } from 'lucide-react'
import type { LocalVersion } from '../../../shared/ipc-contract'

export function VersionPanel({ docId, onClose }: { docId: string; onClose: () => void }) {
  const [versions, setVersions] = useState<LocalVersion[]>([])
  // window.prompt is unsupported in Electron — inline input instead.
  const [nameInput, setNameInput] = useState<string | null>(null)

  const refresh = useCallback(() => {
    void window.htmldocs.versions.list(docId).then(setVersions)
  }, [docId])

  useEffect(refresh, [refresh])

  const saveNamed = (name: string) => {
    void window.htmldocs.versions.create(docId, name).then(() => {
      setNameInput(null)
      refresh()
    })
  }

  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-border bg-muted/40">
      <div className="flex h-10 items-center justify-between border-b border-border px-3">
        <span className="text-sm font-semibold">Versions</span>
        <div className="flex items-center gap-1">
          <button
            title="Save named version"
            className="rounded p-1 hover:bg-muted"
            onClick={() => setNameInput((v) => (v === null ? '' : null))}
          >
            <Save size={14} />
          </button>
          <button title="Close" className="rounded p-1 hover:bg-muted" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </div>
      {nameInput !== null && (
        <div className="border-b border-border p-2">
          <input
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && nameInput.trim()) saveNamed(nameInput.trim())
              if (e.key === 'Escape') setNameInput(null)
            }}
            placeholder="Version name…"
            className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs outline-none"
          />
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-2">
        {versions.length === 0 && (
          <p className="px-2 py-4 text-xs text-muted-foreground">
            No versions yet. Snapshots are captured automatically ~30s after
            you stop editing.
          </p>
        )}
        {versions.map((v) => (
          <div key={v.id} className="group mb-1 rounded-md border border-border bg-card p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium">
                {v.name ?? new Date(v.created_at).toLocaleString()}
              </span>
              <div className="hidden shrink-0 items-center gap-1 group-hover:flex">
                <button
                  title="Restore this version"
                  className="rounded p-1 hover:bg-muted"
                  onClick={() => {
                    if (confirm('Restore this version? Current state is snapshotted first.')) {
                      void window.htmldocs.versions.restore(docId, v.id).then(refresh)
                    }
                  }}
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  title="Delete version"
                  className="rounded p-1 hover:bg-muted"
                  onClick={() => void window.htmldocs.versions.remove(docId, v.id).then(refresh)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            {v.name && (
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {new Date(v.created_at).toLocaleString()}
              </div>
            )}
            {v.author_type === 'agent' && (
              <div className="mt-0.5 text-[11px] text-accent">by {v.agent_name ?? 'agent'}</div>
            )}
          </div>
        ))}
      </div>
    </aside>
  )
}
