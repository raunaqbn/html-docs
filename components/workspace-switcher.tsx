'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Check } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { listMyWorkspaces } from '@/lib/actions/workspaces'
import type { Workspace } from '@/lib/workspace-types'
import { useAuth } from '@/lib/auth-context'

const workspaceCache = new Map<string, Workspace[]>()
const workspaceRequests = new Map<string, Promise<Workspace[]>>()

function loadWorkspaces(userId: string) {
  const cached = workspaceCache.get(userId)
  if (cached) return Promise.resolve(cached)

  const pending = workspaceRequests.get(userId)
  if (pending) return pending

  const request = listMyWorkspaces()
    .then((workspaces) => {
      workspaceCache.set(userId, workspaces)
      return workspaces
    })
    .finally(() => workspaceRequests.delete(userId))

  workspaceRequests.set(userId, request)
  return request
}

/**
 * Context switcher: Personal ▾ ⇄ each workspace. Invisible until you belong to
 * at least one workspace, so solo users get zero new chrome (the whole
 * zero-disruption design). Personal → /documents; a workspace → its home.
 */
export function WorkspaceSwitcher({ activeSlug }: { activeSlug?: string }) {
  const { user, loading } = useAuth()
  const userId = user?.id
  const [workspaceState, setWorkspaceState] = useState<{
    userId: string
    workspaces: Workspace[]
  } | null>(() => {
    const cached = userId ? workspaceCache.get(userId) : null
    return userId && cached ? { userId, workspaces: cached } : null
  })
  const router = useRouter()

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    loadWorkspaces(userId)
      .then((ws) => {
        if (!cancelled) setWorkspaceState({ userId, workspaces: ws })
      })
      .catch(() => {
        if (!cancelled) setWorkspaceState({ userId, workspaces: [] })
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  if (!userId) {
    return loading
      ? <span aria-hidden="true" className="hidden h-10 w-32 shrink-0 sm:block" />
      : null
  }

  const workspaces = workspaceState?.userId === userId
    ? workspaceState.workspaces
    : null

  // Reserve the trigger's footprint while membership loads so route changes do
  // not push the logo, search, or right-side actions around.
  if (!workspaces) {
    return <span aria-hidden="true" className="hidden h-10 w-32 shrink-0 sm:block" />
  }

  // Solo users keep the zero-disruption shell after membership is known.
  if (workspaces.length === 0) return null

  const active = activeSlug
    ? workspaces.find((w) => w.slug === activeSlug)
    : null
  const label = active ? active.name : 'Personal'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="hidden h-10 w-32 shrink-0 items-center justify-between gap-1 rounded-md border px-2.5 text-sm hover:bg-muted/50 sm:inline-flex"
        style={{ borderColor: 'var(--border)' }}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 opacity-60 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={() => router.push('/documents')}
        >
          {!activeSlug && <Check className="mr-2 size-4" />}
          Personal
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {workspaces.map((w) => (
          <DropdownMenuItem
            key={w.id}
            className="cursor-pointer"
            onClick={() => router.push(`/workspaces/${w.slug}`)}
          >
            {activeSlug === w.slug && <Check className="mr-2 size-4" />}
            <span className="truncate">{w.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={() => router.push('/settings/workspaces')}
        >
          + Create workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
