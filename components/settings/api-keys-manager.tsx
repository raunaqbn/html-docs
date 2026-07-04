'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Copy, Check, Trash2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createAgentKey,
  revokeAgentKey,
  type AgentKeyRow,
} from '@/lib/actions/agent-keys'

interface ApiKeysManagerProps {
  initialKeys: AgentKeyRow[]
}

export function ApiKeysManager({ initialKeys }: ApiKeysManagerProps) {
  const [keys, setKeys] = useState(initialKeys)
  const [name, setName] = useState('')
  const [agentName, setAgentName] = useState('Claude Code')
  const [creating, setCreating] = useState(false)
  // The freshly-minted plaintext key — shown once, then cleared.
  const [freshKey, setFreshKey] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error('Give the key a name.')
      return
    }
    setCreating(true)
    try {
      const result = await createAgentKey(name, agentName)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setFreshKey(result.plaintextKey)
      setCopied(false)
      setName('')
      // Optimistically prepend a row; the server revalidate will reconcile.
      setKeys((prev) => [
        {
          id: `pending-${Date.now()}`,
          name: name.trim(),
          key_prefix: result.prefix,
          agent_name: agentName.trim() || 'Agent',
          last_used_at: null,
          revoked_at: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ])
    } finally {
      setCreating(false)
    }
  }

  const handleCopy = async () => {
    if (!freshKey) return
    try {
      await navigator.clipboard.writeText(freshKey)
      setCopied(true)
      toast.success('Key copied to clipboard')
    } catch {
      toast.error('Could not copy — select and copy manually')
    }
  }

  const handleRevoke = async (id: string) => {
    const previous = keys
    setKeys((prev) =>
      prev.map((k) =>
        k.id === id ? { ...k, revoked_at: new Date().toISOString() } : k,
      ),
    )
    const ok = await revokeAgentKey(id)
    if (!ok) {
      setKeys(previous)
      toast.error('Could not revoke the key')
      return
    }
    toast.success('Key revoked')
  }

  return (
    <div className="space-y-8">
      {/* Create form */}
      <div className="rounded-xl border bg-card p-5" style={{ borderColor: 'var(--border)' }}>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Plus className="size-4 text-accent" />
          Create a key
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Key name
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Claude Code – laptop"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Agent name (shown on comments &amp; versions)
            </label>
            <Input
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Claude Code"
            />
          </div>
        </div>
        <Button onClick={handleCreate} disabled={creating} className="mt-4">
          <KeyRound className="size-4" />
          {creating ? 'Creating…' : 'Create key'}
        </Button>
      </div>

      {/* One-time plaintext reveal */}
      {freshKey && (
        <div className="rounded-xl border border-accent bg-accent-soft p-5">
          <h2 className="mb-1 text-xs font-bold uppercase tracking-wide text-foreground">
            Copy now — shown once
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            This is the only time the full key is shown. Store it somewhere
            safe — you can&apos;t retrieve it again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded bg-citron-mark px-2 py-1 font-mono text-sm text-foreground">
              {freshKey}
            </code>
            <Button variant="outline" size="sm" onClick={handleCopy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            onClick={() => setFreshKey(null)}
          >
            Done
          </Button>
        </div>
      )}

      {/* Existing keys */}
      <div>
        <h2 className="mb-3 text-sm font-semibold">Active keys{keys.length > 0 ? ` · ${keys.length}` : ''}</h2>
        {keys.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No API keys yet. Create one above to let an agent collaborate on
            your documents.
          </p>
        ) : (
          <div
            className="divide-y rounded-xl border bg-card"
            style={{ borderColor: 'var(--border)' }}
          >
            {keys.map((key) => {
              const revoked = Boolean(key.revoked_at)
              return (
                <div
                  key={key.id}
                  className="flex items-center justify-between gap-4 p-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{key.name}</span>
                      {revoked && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                          Revoked
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <code className="font-mono">{key.key_prefix}…</code>
                      <span className="mx-1.5">·</span>
                      {key.agent_name}
                      <span className="mx-1.5">·</span>
                      {key.last_used_at
                        ? `last used ${new Date(key.last_used_at).toLocaleDateString()}`
                        : 'never used'}
                    </p>
                  </div>
                  {!revoked && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive shrink-0"
                      onClick={() => handleRevoke(key.id)}
                    >
                      <Trash2 className="size-4" />
                      Revoke
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
