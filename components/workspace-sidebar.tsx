'use client'

import type { ReactNode } from 'react'
import { HardDrive, Settings2, UserRound, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Workspace, WorkspaceRole } from '@/lib/workspace-types'

export type WorkspaceView = 'shared' | 'mine' | 'settings'

interface WorkspaceSidebarProps {
  workspace: Workspace
  role: WorkspaceRole
  memberCount: number
  docCount: number
  myDocCount: number
  activeView: WorkspaceView
  onViewChange: (view: WorkspaceView) => void
}

/**
 * The shared-drive sidebar deliberately follows the personal library's
 * navigation pattern. Administration swaps the main workspace pane in place,
 * preserving the library and its loaded previews behind it.
 */
export function WorkspaceSidebar({
  workspace,
  role,
  memberCount,
  docCount,
  myDocCount,
  activeView,
  onViewChange,
}: WorkspaceSidebarProps) {
  const canManage = role === 'admin' || role === 'owner'

  const navigationButton = (
    view: Exclude<WorkspaceView, 'settings'>,
    label: string,
    count: number,
    icon: ReactNode,
  ) => (
    <button
      type="button"
      onClick={() => onViewChange(view)}
      aria-current={activeView === view ? 'page' : undefined}
      className={cn(
        'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal',
        activeView === view
          ? 'bg-accent-soft font-semibold text-foreground'
          : 'font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground',
      )}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      <span className="min-w-[22px] rounded-full bg-background/80 px-1.5 py-px text-center text-xs font-semibold text-foreground">
        {count}
      </span>
    </button>
  )

  const sharedDriveButton = navigationButton(
    'shared',
    'Shared drive',
    docCount,
    <HardDrive className="size-[18px] shrink-0" />,
  )
  const myDocumentsButton = navigationButton(
    'mine',
    'My documents',
    myDocCount,
    <UserRound className="size-[18px] shrink-0" />,
  )

  const settingsButton = canManage ? (
    <button
      type="button"
      onClick={() => onViewChange('settings')}
      aria-current={activeView === 'settings' ? 'page' : undefined}
      className={cn(
        'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal',
        activeView === 'settings'
          ? 'bg-accent-soft font-semibold text-foreground'
          : 'font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground',
      )}
    >
      <Settings2 className="size-[18px] shrink-0" />
      <span className="flex-1 truncate">Members &amp; settings</span>
      <span className="min-w-[22px] rounded-full bg-background/80 px-1.5 py-px text-center text-xs font-semibold text-muted-foreground">
        {memberCount}
      </span>
    </button>
  ) : (
    <div className="flex min-h-11 items-center gap-2.5 px-2.5 py-2 text-sm font-medium text-muted-foreground">
      <Users className="size-[18px] shrink-0" />
      <span className="flex-1 truncate">Shared with members</span>
      <span className="min-w-[22px] rounded-full bg-muted px-1.5 py-px text-center text-xs font-semibold text-muted-foreground">
        {memberCount}
      </span>
    </div>
  )

  return (
    <>
      <aside
        className="hidden w-[220px] shrink-0 flex-col border-r bg-card md:flex"
        style={{ borderColor: 'var(--border)' }}
      >
        <nav className="flex-1 px-3 py-5" aria-label={`${workspace.name} navigation`}>
          <p className="eyebrow mb-3 px-2.5 text-xs">Documents</p>
          <div className="space-y-1">
            {sharedDriveButton}
            {myDocumentsButton}
          </div>
          <p className="mt-3 px-2.5 text-xs leading-5 text-muted-foreground">
            Everything in this workspace is visible to its members.
          </p>
          <div className="mt-6">
            <p className="eyebrow mb-3 px-2.5 text-xs">Workspace</p>
            {settingsButton}
          </div>
        </nav>
      </aside>

      <nav
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-card px-4 py-2 md:hidden"
        aria-label={`${workspace.name} navigation`}
      >
        <div className="min-w-40">{sharedDriveButton}</div>
        <div className="min-w-40">{myDocumentsButton}</div>
        <div className="min-w-52">{settingsButton}</div>
      </nav>
    </>
  )
}
