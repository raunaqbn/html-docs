import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * The `< HTML Docs />` angle-bracket logo — the canonical brand mark.
 *
 * Renders as an inline-flex element so it tucks neatly into nav bars
 * and toolbars. The golden angle brackets are drawn with utility
 * classes, not an image, so the mark scales with the font.
 *
 * Pass `href` to make the whole mark a link (defaults to `/`).
 * Pass `size="sm"` for toolbars, `size="md"` (default) for nav headers,
 * `size="lg"` for the hero.
 */

interface HtmlDocsLogoProps {
  href?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZES = {
  sm: {
    bracket: 'text-lg leading-none font-normal',
    text: 'text-sm font-bold tracking-tight',
    gap: 'gap-0.5',
    padding: 'px-0.5',
  },
  md: {
    bracket: 'text-2xl leading-none font-normal',
    text: 'text-base font-bold tracking-tight',
    gap: 'gap-0.5',
    padding: 'px-1',
  },
  lg: {
    bracket: 'text-[3.5rem] leading-none font-medium',
    text: 'text-[2.25rem] font-serif font-bold tracking-tight',
    gap: 'gap-1.5',
    padding: 'px-1.5',
  },
}

function LogoMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = SIZES[size]
  return (
    <span className={cn('inline-flex items-baseline select-none', s.gap)}>
      <span className={cn(s.bracket)} style={{ color: '#ca8a04' }}>&lt;</span>
      <span className={cn(s.text, s.padding, 'text-foreground')}>
        HTML Docs
      </span>
      <span className={cn(s.bracket)} style={{ color: '#ca8a04' }}>/&gt;</span>
    </span>
  )
}

export function HtmlDocsLogo({ href = '/', size = 'md', className }: HtmlDocsLogoProps) {
  if (href) {
    return (
      <Link href={href} className={cn('inline-flex items-center', className)}>
        <LogoMark size={size} />
      </Link>
    )
  }
  return (
    <span className={cn('inline-flex items-center', className)}>
      <LogoMark size={size} />
    </span>
  )
}
