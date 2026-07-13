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

/**
 * Context switcher: Personal ▾ ⇄ each workspace. Invisible until you belong to
 * at least one workspace, so solo users get zero new chrome (the whole
 * zero-disruption design). Personal → /documents; a workspace → its home.
 */
export function WorkspaceSwitcher({ activeSlug }: { activeSlug?: string }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    listMyWorkspaces()
      .then((ws) => {
        if (!cancelled) setWorkspaces(ws)
      })
      .catch(() => setWorkspaces([]))
    return () => {
      cancelled = true
    }
  }, [])

  // While loading, or for solo users, render nothing.
  if (!workspaces || workspaces.length === 0) return null

  const active = activeSlug
    ? workspaces.find((w) => w.slug === activeSlug)
    : null
  const label = active ? active.name : 'Personal'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm hover:bg-muted/50 max-w-[12rem]"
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
