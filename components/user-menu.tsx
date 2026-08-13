'use client'

import { useAuth } from '@/lib/auth-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LogOut, Loader2, BookOpen, KeyRound, CreditCard, Code, Tag, Users, Plug } from 'lucide-react'
import Link from 'next/link'

export function UserMenu() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="h-8 w-8 flex items-center justify-center">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Sign in is hidden on phones — the header gets too cramped
            with logo + Learn + Sign in + Sign up. The auth pages link
            between login and sign-up so anyone tapping Sign up who
            actually wants to sign in is one tap away. */}
        <Link
          href="/auth/login"
          className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
        >
          Sign in
        </Link>
        <Link
          href="/auth/sign-up"
          className="text-sm font-medium px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent-deep transition-colors whitespace-nowrap"
        >
          Sign up
        </Link>
      </div>
    )
  }

  const displayName = user.user_metadata?.display_name || user.email?.split('@')[0] || 'User'
  const initials = displayName.slice(0, 2).toUpperCase()
  const avatarUrl: string | undefined = user.user_metadata?.avatar_url || user.user_metadata?.picture

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center h-8 rounded-full hover:ring-2 hover:ring-citron-signal/20 transition-all">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <div className="h-7 w-7 rounded-full bg-accent/10 flex items-center justify-center text-xs font-medium text-accent">
              {initials}
            </div>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="flex items-center gap-2 p-2">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center text-xs font-medium text-accent">
              {initials}
            </div>
          )}
          <div className="flex flex-col space-y-0.5">
            <p className="text-sm font-medium">{displayName}</p>
            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/documents" className="cursor-pointer">
            <BookOpen className="mr-2 h-4 w-4" />
            My documents
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/slides" className="cursor-pointer">
            Slides
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/artifacts" className="cursor-pointer">
            Artifacts
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/workspaces" className="cursor-pointer">
            <Users className="mr-2 h-4 w-4" />
            Workspaces
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/api-keys" className="cursor-pointer">
            <KeyRound className="mr-2 h-4 w-4" />
            API keys
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/integrations" className="cursor-pointer">
            <Plug className="mr-2 h-4 w-4" />
            Integrations
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/billing" className="cursor-pointer">
            <CreditCard className="mr-2 h-4 w-4" />
            Billing
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/developers" className="cursor-pointer">
            <Code className="mr-2 h-4 w-4" />
            Developers
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/pricing" className="cursor-pointer">
            <Tag className="mr-2 h-4 w-4" />
            Pricing
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action="/auth/sign-out" method="post">
          <DropdownMenuItem asChild>
            <button
              type="submit"
              className="w-full cursor-pointer text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
