'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, Users, Globe, Copy, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createWorkspace,
  addWorkspaceMember,
  addWorkspaceDomain,
} from '@/lib/actions/workspaces'
import type { Workspace, WorkspaceRole } from '@/lib/workspace-types'

interface WorkspacesManagerProps {
  initialWorkspaces: Workspace[]
  canCreate: boolean
}

export function WorkspacesManager({
  initialWorkspaces,
  canCreate,
}: WorkspacesManagerProps) {
  const [workspaces, setWorkspaces] = useState(initialWorkspaces)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error('Give the workspace a name.')
      return
    }
    setCreating(true)
    try {
      const ws = await createWorkspace(name.trim())
      setWorkspaces((prev) => [...prev, ws])
      setName('')
      toast.success(`Created “${ws.name}”`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to create workspace')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Create */}
      <div
        className="rounded-lg border p-4 sm:p-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <h2 className="text-sm font-semibold mb-2">Create a workspace</h2>
        {canCreate ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              placeholder="Workspace name (e.g. Acme Inc)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            />
            <Button onClick={handleCreate} disabled={creating}>
              <Plus className="size-4" /> {creating ? 'Creating…' : 'Create'}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Workspaces are on the <strong>Business</strong> plan.{' '}
            <a href="/pricing" className="text-accent underline">
              Upgrade to create one.
            </a>
          </p>
        )}
      </div>

      {/* List */}
      {workspaces.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You’re not in any workspaces yet.
        </p>
      ) : (
        <div className="space-y-4">
          {workspaces.map((ws) => (
            <WorkspaceCard key={ws.id} workspace={ws} />
          ))}
        </div>
      )}
    </div>
  )
}

function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<WorkspaceRole>('member')
  const [domain, setDomain] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const searchUrl = `/api/v1/search?workspace=${encodeURIComponent(workspace.slug)}&q=`

  const invite = async () => {
    if (!email.trim()) return
    setBusy(true)
    try {
      await addWorkspaceMember(workspace.id, email.trim(), role)
      toast.success(`Invited ${email.trim()}`)
      setEmail('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to invite')
    } finally {
      setBusy(false)
    }
  }

  const addDomain = async () => {
    if (!domain.trim()) return
    setBusy(true)
    try {
      await addWorkspaceDomain(workspace.id, domain.trim())
      toast.success(`Added ${domain.trim()} — verify it to enable auto-join`)
      setDomain('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to add domain')
    } finally {
      setBusy(false)
    }
  }

  const copySearch = async () => {
    try {
      await navigator.clipboard.writeText(searchUrl)
      setCopied(true)
      toast.success('Search URL copied')
    } catch {
      toast.error('Could not copy')
    }
  }

  return (
    <div
      className="rounded-lg border p-4 sm:p-5 space-y-4"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold truncate">{workspace.name}</h3>
          <p className="text-xs text-muted-foreground truncate">/{workspace.slug}</p>
        </div>
        <Button variant="outline" size="sm" onClick={copySearch}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          Search URL
        </Button>
      </div>

      {/* Invite by email */}
      <div className="flex flex-col sm:flex-row gap-2">
        <Users className="size-4 mt-2.5 text-muted-foreground shrink-0 hidden sm:block" />
        <Input
          placeholder="teammate@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && invite()}
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as WorkspaceRole)}
          className="rounded-md border px-3 text-sm h-9"
          style={{ borderColor: 'var(--border)' }}
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <Button variant="secondary" onClick={invite} disabled={busy}>
          Invite
        </Button>
      </div>

      {/* Verified domain auto-join */}
      <div className="flex flex-col sm:flex-row gap-2">
        <Globe className="size-4 mt-2.5 text-muted-foreground shrink-0 hidden sm:block" />
        <Input
          placeholder="company.com (auto-join once verified)"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addDomain()}
        />
        <Button variant="secondary" onClick={addDomain} disabled={busy}>
          Add domain
        </Button>
      </div>
    </div>
  )
}
