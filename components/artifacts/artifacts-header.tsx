'use client'

import Link from 'next/link'
import { UserMenu } from '@/components/user-menu'

export function ArtifactsHeader() {
  return (
    <header className="sticky top-0 z-40 backdrop-blur supports-[backdrop-filter]:bg-background/90 bg-background/95">
      <div className="mx-auto max-w-3xl px-6 sm:px-8">
        <div className="flex items-center justify-between py-4 border-b border-border">
          <Link href="/artifacts" className="flex items-center gap-0">
            <span className="font-serif text-[22px] font-bold tracking-tight text-foreground">
              Artifacts
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/create"
              className="hidden sm:inline text-[13px] font-medium text-muted-foreground hover:text-accent transition-colors"
            >
              Create
            </Link>
            <Link
              href="/convert"
              className="hidden sm:inline text-[13px] font-medium text-muted-foreground hover:text-accent transition-colors"
            >
              Convert
            </Link>
            <Link
              href="/slides"
              className="hidden sm:inline text-[13px] font-medium text-muted-foreground hover:text-accent transition-colors"
            >
              Slides
            </Link>
            <Link
              href="/developers"
              className="hidden sm:inline text-[13px] font-medium text-muted-foreground hover:text-accent transition-colors"
            >
              Developers
            </Link>
            <Link
              href="/documents"
              className="hidden sm:inline text-[13px] font-medium text-muted-foreground hover:text-accent transition-colors"
            >
              Library
            </Link>
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  )
}
