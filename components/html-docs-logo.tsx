import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * The `<HTML Docs/>` angle-bracket logo — the canonical brand mark.
 *
 * Renders as an inline-flex element so it tucks neatly into nav bars
 * and toolbars. The golden angle brackets and underline are drawn with
 * utility classes, not an image, so the mark scales with the font.
 *
 * Pass `href` to make the whole mark a link (defaults to `/`).
 * Pass `size="sm"` for toolbars, `size="md"` (default) for nav headers.
 */

interface HtmlDocsLogoProps {
  href?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZES = {
  sm: {
    bracket: 'text-lg leading-none',
    text: 'text-sm font-bold tracking-tight',
    underline: 'border-b-2',
    gap: 'gap-0',
    padding: 'px-0.5 pb-px',
  },
  md: {
    bracket: 'text-2xl leading-none',
    text: 'text-base font-bold tracking-tight',
    underline: 'border-b-[3px]',
    gap: 'gap-0',
    padding: 'px-1 pb-0.5',
  },
  lg: {
    bracket: 'text-[2.75rem] leading-none',
    text: 'text-[1.75rem] font-serif font-semibold tracking-tight',
    underline: 'border-b-[3px]',
    gap: 'gap-0',
    padding: 'px-1.5 pb-1',
  },
}

function LogoMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = SIZES[size]
  return (
    <span className={cn('inline-flex items-baseline', s.gap)}>
      <span className={cn(s.bracket, 'font-light select-none')} style={{ color: '#ca8a04' }}>&lt;</span>
      <span
        className={cn(
          s.text,
          s.underline,
          s.padding,
          'text-foreground',
        )}
        style={{ borderColor: '#ca8a04' }}
      >
        HTML Docs
      </span>
      <span className={cn(s.bracket, 'font-light select-none')} style={{ color: '#ca8a04' }}>/&gt;</span>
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
