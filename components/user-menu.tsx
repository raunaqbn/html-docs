'use client'

import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { User, LogOut, Loader2 } from 'lucide-react'
import Link from 'next/link'

export function UserMenu() {
  const { user, loading, signOut } = useAuth()
  const router = useRouter()

  const handleSignOut = async () => {
    await signOut()
    router.push('/')
    router.refresh()
  }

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
          className="text-sm font-medium px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors whitespace-nowrap"
        >
          Sign up
        </Link>
      </div>
    )
  }

  const displayName = user.user_metadata?.display_name || user.email?.split('@')[0] || 'User'
  const initials = displayName.slice(0, 2).toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 h-8 px-2 rounded-lg hover:bg-muted transition-colors">
          <div className="h-7 w-7 rounded-full bg-accent/10 flex items-center justify-center text-xs font-medium text-accent">
            {initials}
          </div>
          <span className="text-sm font-medium hidden sm:inline">{displayName}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="flex items-center gap-2 p-2">
          <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center text-xs font-medium text-accent">
            {initials}
          </div>
          <div className="flex flex-col space-y-0.5">
            <p className="text-sm font-medium">{displayName}</p>
            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/documents" className="cursor-pointer">
            <User className="mr-2 h-4 w-4" />
            My Pages
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
