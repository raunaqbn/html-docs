'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  FileText,
  ArrowLeft,
  Users,
  UserPlus,
  X as XIcon,
  Loader2,
  Sparkles,
  Settings2,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  addWorkspaceMember,
  removeWorkspaceMember,
} from '@/lib/actions/workspaces'
import type { Workspace, WorkspaceRole, WorkspaceMember } from '@/lib/workspace-types'

interface WorkspaceSidebarProps {
  workspace: Workspace
  role: WorkspaceRole
  members: WorkspaceMember[]
  docCount: number
}

/**
 * Sidebar for the workspace view — mirrors the DashboardSidebar pattern
 * (hidden on mobile, 220px fixed width) but shows workspace-specific
 * content: doc count, back link, member list, and invite form.
 */
export function WorkspaceSidebar({
  workspace,
  role,
  members: initialMembers,
  docCount,
}: WorkspaceSidebarProps) {
  const router = useRouter()
  const [members, setMembers] = useState(initialMembers)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member')
  const [inviting, setInviting] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const canManage = role === 'admin' || role === 'owner'

  const handleInvite = async () => {
    const email = inviteEmail.trim().toLowerCase()
    if (!email) return
    setInviting(true)
    try {
      const member = await addWorkspaceMember(workspace.id, email, inviteRole)
      setMembers((prev) => [...prev, member])
      setInviteEmail('')
      toast.success(`Invited ${email}`)
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to invite')
    } finally {
      setInviting(false)
    }
  }

  const handleRemove = async (memberId: string) => {
    setRemovingId(memberId)
    try {
      await removeWorkspaceMember(workspace.id, memberId)
      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      toast.success('Member removed')
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to remove')
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <aside
      className="hidden md:flex w-[220px] shrink-0 flex-col border-r bg-card"
      style={{ borderColor: 'var(--border)' }}
    >
      <nav className="flex-1 px-3 py-5 overflow-y-auto">
        {/* Workspace name */}
        <p className="eyebrow mb-3 px-2.5 text-[10px]">{workspace.name}</p>

        <div className="space-y-0.5">
          {/* Doc count */}
          <div className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-semibold bg-accent-soft text-foreground">
            <FileText className="size-[18px] shrink-0" />
            <span className="flex-1 truncate">All Pages</span>
            <span className="min-w-[22px] text-center rounded-full px-1.5 py-[1px] text-[10px] font-semibold bg-background/80 text-foreground">
              {docCount}
            </span>
          </div>

          {/* Back to personal */}
          <Link
            href="/documents"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-[18px] shrink-0" />
            <span className="flex-1 truncate">Personal Library</span>
          </Link>
          {canManage && (
            <Link
              href="/settings/workspaces"
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            >
              <Settings2 className="size-[18px] shrink-0" />
              <span className="flex-1 truncate">Workspace settings</span>
            </Link>
          )}
        </div>

        {/* Unified Docsmith chat link */}
        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Docsmith</p>
          <Link
            href="/chat"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            <Sparkles className="size-[18px]" />
            <span className="flex-1 truncate">Ask or create</span>
          </Link>
        </div>

        {/* Members section */}
        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">
            <Users className="inline size-3 mr-1 -mt-px" />
            Members ({members.length})
          </p>

          <div className="space-y-1 mb-3">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md group/member"
              >
                <span className="flex-1 truncate text-[12px] text-muted-foreground">
                  {m.email}
                </span>
                <span className="shrink-0 text-[9px] font-semibold uppercase rounded px-1 py-0.5 bg-muted text-muted-foreground">
                  {m.role}
                </span>
                {canManage && m.user_id !== workspace.owner_id && (
                  <button
                    onClick={() => handleRemove(m.id)}
                    disabled={removingId === m.id}
                    className="shrink-0 p-0.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover/member:opacity-100 disabled:opacity-50 cursor-pointer"
                    title="Remove member"
                  >
                    {removingId === m.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <XIcon className="size-3" />
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Invite form */}
          {canManage && (
            <div className="px-2.5 space-y-2">
              <Input
                className="h-7 text-[12px] px-2"
                placeholder="Email address"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleInvite()}
              />
              <div className="flex items-center gap-1.5">
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'member' | 'admin')}
                  className="flex-1 h-7 rounded-md border bg-background px-1.5 text-[11px] focus:outline-none focus:ring-1 focus:ring-ring"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <Button
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={handleInvite}
                  disabled={inviting || !inviteEmail.trim()}
                >
                  {inviting ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <UserPlus className="size-3" />
                  )}
                  Invite
                </Button>
              </div>
            </div>
          )}
        </div>
      </nav>
    </aside>
  )
}
