'use client'

import Link from 'next/link'
import { UserMenu } from '@/components/user-menu'

export function ArtifactsHeader() {
  return (
    <header className="sticky top-0 z-40 backdrop-blur supports-[backdrop-filter]:bg-[#FAFAF7]/90 bg-[#FAFAF7]/95">
      <div className="mx-auto max-w-3xl px-6 sm:px-8">
        <div className="flex items-center justify-between py-4 border-b border-[#E8E4DC]">
          <Link href="/artifacts" className="flex items-center gap-0">
            <span className="font-serif text-[22px] font-bold tracking-tight text-[#2C2A25]">
              Artifacts
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/create"
              className="hidden sm:inline text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
            >
              Create
            </Link>
            <Link
              href="/convert"
              className="hidden sm:inline text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
            >
              Convert
            </Link>
            <Link
              href="/slides"
              className="hidden sm:inline text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
            >
              Slides
            </Link>
            <Link
              href="/developers"
              className="hidden sm:inline text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
            >
              Developers
            </Link>
            <Link
              href="/documents"
              className="hidden sm:inline text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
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
