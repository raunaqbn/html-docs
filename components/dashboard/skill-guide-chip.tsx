import Link from 'next/link'
import { Sparkles } from 'lucide-react'

interface SkillGuideChipProps {
  artifact: 'courses' | 'videos' | 'published sites'
}

export function SkillGuideChip({ artifact }: SkillGuideChipProps) {
  return (
    <Link
      href="/agents#when-to-use"
      title={`Learn how to prompt an agent to create ${artifact} with the HTML Docs skill`}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-citron-mark/60 bg-accent-soft px-3 text-xs font-semibold text-foreground transition-colors hover:border-citron-mark hover:bg-citron-mark/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
    >
      <Sparkles className="size-3.5" aria-hidden="true" />
      Create with the skill
    </Link>
  )
}
