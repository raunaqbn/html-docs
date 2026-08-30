'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import { DocumentsList } from '@/components/documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import {
  WorkspaceSidebar,
  type WorkspaceView,
} from '@/components/workspace-sidebar'
import type { Document } from '@/lib/types'
import type {
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
} from '@/lib/workspace-types'

const WorkspaceSettingsPanel = dynamic(
  () =>
    import('@/components/settings/workspaces-manager').then(
      (module) => module.WorkspaceSettingsPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex min-h-72 items-center justify-center gap-2 text-sm text-muted-foreground"
      >
        <Loader2 className="size-4 animate-spin" />
        Opening workspace settings…
      </div>
    ),
  },
)

export function WorkspacePageShell({
  initialWorkspace,
  role,
  documents,
  members,
}: {
  initialWorkspace: Workspace
  role: WorkspaceRole
  documents: Document[]
  members: WorkspaceMember[]
}) {
  const [workspace, setWorkspace] = useState(initialWorkspace)
  const [activeView, setActiveView] = useState<WorkspaceView>('library')
  const [settingsOpened, setSettingsOpened] = useState(false)
  const canManage = role === 'admin' || role === 'owner'

  useEffect(() => {
    if (!canManage) return

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | null = null
    let idleCallback: number | null = null
    const warmSettings = () => {
      void import('@/components/settings/workspaces-manager')
        .then((module) => {
          if (!cancelled) return module.preloadWorkspaceSettings(workspace.id)
        })
        .catch(() => {})
    }

    const browserWindow = window as typeof window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number },
      ) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (browserWindow.requestIdleCallback) {
      idleCallback = browserWindow.requestIdleCallback(warmSettings, {
        timeout: 2_000,
      })
    } else {
      timeout = setTimeout(warmSettings, 1_200)
    }

    return () => {
      cancelled = true
      if (idleCallback !== null) browserWindow.cancelIdleCallback?.(idleCallback)
      if (timeout) clearTimeout(timeout)
    }
  }, [canManage, workspace.id])

  function showView(view: WorkspaceView) {
    if (view === 'settings') setSettingsOpened(true)
    setActiveView(view)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <WorkspaceSidebar
        workspace={workspace}
        role={role}
        memberCount={members.length}
        docCount={documents.length}
        activeView={activeView}
        onViewChange={showView}
      />

      <div className="relative min-h-0 min-w-0 flex-1">
        <div
          hidden={activeView !== 'library'}
          className="absolute inset-0 overflow-y-auto"
        >
          <HeroSection workspaceId={workspace.id} />
          <section
            className="mx-auto max-w-6xl border-t px-6 py-8 sm:px-8"
            style={{ borderColor: 'var(--border)' }}
          >
            <DocumentsList
              initialDocuments={documents}
              enableMove
              workspaceId={workspace.id}
            />
          </section>
        </div>

        {settingsOpened ? (
          <div
            hidden={activeView !== 'settings'}
            className="absolute inset-0 overflow-y-auto"
          >
            <WorkspaceSettingsPanel
              workspace={workspace}
              initialMembers={members}
              onWorkspaceChange={setWorkspace}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
