import Link from 'next/link'
import { FileText, Settings2, Sparkles, Users } from 'lucide-react'
import type { Workspace, WorkspaceRole } from '@/lib/workspace-types'

interface WorkspaceSidebarProps {
  workspace: Workspace
  role: WorkspaceRole
  memberCount: number
  docCount: number
}

/**
 * The shared-drive sidebar deliberately follows the personal library's
 * navigation pattern. Workspace administration stays one level deeper so the
 * default view remains about finding and opening documents.
 */
export function WorkspaceSidebar({
  workspace,
  role,
  memberCount,
  docCount,
}: WorkspaceSidebarProps) {
  const canManage = role === 'admin' || role === 'owner'

  return (
    <aside
      className="hidden w-[220px] shrink-0 flex-col border-r bg-card md:flex"
      style={{ borderColor: 'var(--border)' }}
    >
      <nav className="flex-1 px-3 py-5">
        <p className="eyebrow mb-3 px-2.5 text-[10px]">Library</p>

        <Link
          href={`/workspaces/${workspace.slug}`}
          aria-current="page"
          className="flex items-center gap-2.5 rounded-lg bg-accent-soft px-2.5 py-2 text-[13px] font-semibold text-foreground"
        >
          <FileText className="size-[18px] shrink-0" />
          <span className="flex-1 truncate">All Pages</span>
          <span className="min-w-[22px] rounded-full bg-background/80 px-1.5 py-px text-center text-[10px] font-semibold text-foreground">
            {docCount}
          </span>
        </Link>

        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Workspace</p>
          {canManage ? (
            <Link
              href="/settings/workspaces"
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            >
              <Settings2 className="size-[18px] shrink-0" />
              <span className="flex-1 truncate">Members & settings</span>
              <span className="min-w-[22px] rounded-full bg-muted px-1.5 py-px text-center text-[10px] font-semibold text-muted-foreground">
                {memberCount}
              </span>
            </Link>
          ) : (
            <div className="flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium text-muted-foreground">
              <Users className="size-[18px] shrink-0" />
              <span className="flex-1 truncate">Shared with members</span>
              <span className="min-w-[22px] rounded-full bg-muted px-1.5 py-px text-center text-[10px] font-semibold text-muted-foreground">
                {memberCount}
              </span>
            </div>
          )}
        </div>

        <div className="mt-6">
          <p className="eyebrow mb-3 px-2.5 text-[10px]">Docsmith</p>
          <Link
            href="/chat"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            <Sparkles className="size-[18px]" />
            <span className="flex-1 truncate">Ask or create</span>
          </Link>
        </div>
      </nav>
    </aside>
  )
}
