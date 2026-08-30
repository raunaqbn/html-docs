'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { HardDrive, Loader2, UserRound } from 'lucide-react'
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
  currentUserId,
}: {
  initialWorkspace: Workspace
  role: WorkspaceRole
  documents: Document[]
  members: WorkspaceMember[]
  currentUserId: string
}) {
  const [workspace, setWorkspace] = useState(initialWorkspace)
  const [activeView, setActiveView] = useState<WorkspaceView>('shared')
  const [libraryScope, setLibraryScope] = useState<'shared' | 'mine'>('shared')
  const [settingsOpened, setSettingsOpened] = useState(false)
  const canManage = role === 'admin' || role === 'owner'
  const myDocCount = documents.filter(
    (document) => document.owner_id === currentUserId,
  ).length
  const memberLabels = useMemo(
    () =>
      Object.fromEntries(
        members.flatMap((member) =>
          member.user_id ? [[member.user_id, member.email]] : [],
        ),
      ),
    [members],
  )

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
    else setLibraryScope(view)
    setActiveView(view)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <WorkspaceSidebar
        workspace={workspace}
        role={role}
        memberCount={members.length}
        docCount={documents.length}
        myDocCount={myDocCount}
        activeView={activeView}
        onViewChange={showView}
      />

      <div className="relative min-h-0 min-w-0 flex-1">
        <div
          hidden={activeView === 'settings'}
          className="absolute inset-0 overflow-y-auto"
        >
          <header className="border-b border-border bg-card/40">
            <div className="mx-auto flex max-w-6xl items-start gap-3 px-6 py-6 sm:px-8">
              {libraryScope === 'mine' ? (
                <UserRound className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              ) : (
                <HardDrive className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              )}
              <div>
                <h1 className="text-lg font-semibold text-foreground">
                  {libraryScope === 'mine' ? 'My documents' : 'Shared drive'}
                </h1>
                <p className="mt-1 max-w-2xl text-sm leading-5 text-muted-foreground">
                  {libraryScope === 'mine'
                    ? 'A view of documents you created here—not a private folder. Workspace members can still access them.'
                    : `The canonical collection for ${workspace.name}. All workspace members can access everything here.`}
                </p>
              </div>
            </div>
          </header>

          <HeroSection workspaceId={workspace.id} />
          <section
            className="mx-auto max-w-6xl border-t px-6 py-8 sm:px-8"
            style={{ borderColor: 'var(--border)' }}
          >
            <DocumentsList
              initialDocuments={documents}
              workspaceId={workspace.id}
              eyebrow={libraryScope === 'mine' ? 'Created by me' : 'All documents'}
              workspaceContext={{
                scope: libraryScope,
                currentUserId,
                memberLabels,
              }}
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
