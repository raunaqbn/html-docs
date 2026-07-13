import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * The `< HTML Docs />` angle-bracket logo — the canonical brand mark.
 *
 * Renders as an inline-flex element so it tucks neatly into nav bars
 * and toolbars. The citron brackets and text are drawn with utility
 * classes, not an image, so the mark scales with the font.
 *
 * Pass `href` to make the whole mark a link (defaults to `/`).
 * Pass `size="sm"` for toolbars, `size="md"` (default) for nav headers,
 * `size="lg"` for the hero / landing page.
 */

interface HtmlDocsLogoProps {
  href?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/** Citron mark — the brand accent. */
const CITRON = '#f0dc55'

const SIZES = {
  sm: {
    bracket: 'text-xl leading-none font-semibold',
    text: 'text-sm font-extrabold tracking-tight uppercase',
    gap: 'gap-0.5',
  },
  md: {
    bracket: 'text-3xl leading-none font-semibold',
    text: 'text-lg font-extrabold tracking-tight uppercase',
    gap: 'gap-1',
  },
  lg: {
    bracket: 'text-[5rem] leading-none font-bold',
    text: 'text-[3rem] font-extrabold tracking-tight uppercase',
    gap: 'gap-2',
  },
}

function LogoMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = SIZES[size]
  const isLg = size === 'lg'
  return (
    <span className={cn('inline-flex items-baseline select-none', s.gap)}>
      <span className={cn(s.bracket)} style={{ color: CITRON }}>&lt;</span>
      <span
        className={cn(s.text)}
        style={{ color: 'var(--foreground, #151513)' }}
      >
        HTML{' '}
        <span style={{ color: CITRON }}>Docs</span>
      </span>
      <span className={cn(s.bracket)} style={{ color: CITRON }}>/&gt;</span>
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
