import Link from 'next/link'
import type { MouseEventHandler } from 'react'
import { cn } from '@/lib/utils'

/**
 * The `$ html-docs` terminal badge — the canonical brand mark.
 *
 * Renders as an inline-flex element so it tucks neatly into nav bars and
 * toolbars. The badge is drawn with type and utility classes, not an image,
 * so it stays crisp at every size.
 *
 * Pass `href` to make the whole mark a link (defaults to `/`).
 * Pass `size="sm"` for toolbars, `size="md"` (default) for nav headers.
 */

interface HtmlDocsLogoProps {
  href?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /**
   * `brackets` — the legacy inline `<HTML Docs/>` angle-bracket mark.
   * `knockout` — the wordmark reversed out of a solid ink block with a
   * citron `/>`, for hero placements that need a large, weighty mark.
   * `terminal` (default) — `$ html-docs` set in mono on a dark shell chip.
   */
  variant?: 'brackets' | 'knockout' | 'terminal'
  /**
   * Terminal variant only — render the trailing blinking caret. Defaults to
   * `false`; use it only where an active command prompt is intentional.
   */
  caret?: boolean
  className?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

const SIZES = {
  sm: {
    bracket: 'text-lg leading-none',
    text: 'text-sm font-bold tracking-tight',
    underline: 'border-b-2',
    gap: 'gap-0',
    padding: 'px-0.5 pb-px',
    // knockout: block padding + slash size
    block: 'px-2.5 py-2 rounded-md gap-1.5',
    knockText: 'text-lg font-serif font-semibold tracking-tight',
    slash: 'text-lg',
  },
  md: {
    bracket: 'text-2xl leading-none',
    text: 'text-base font-bold tracking-tight',
    underline: 'border-b-[3px]',
    gap: 'gap-0',
    padding: 'px-1 pb-0.5',
    block: 'px-4 py-2.5 rounded-xl gap-2',
    knockText: 'text-2xl font-serif font-semibold tracking-tight',
    slash: 'text-2xl',
  },
  lg: {
    bracket: 'text-[2.75rem] leading-none',
    text: 'text-[1.75rem] font-serif font-semibold tracking-tight',
    underline: 'border-b-[3px]',
    gap: 'gap-0',
    padding: 'px-1.5 pb-1',
    block: 'px-6 py-4 rounded-xl gap-2.5',
    knockText: 'text-[2rem] font-serif font-semibold tracking-tight',
    slash: 'text-[2rem]',
  },
  xl: {
    bracket: 'text-[4rem] leading-none',
    text: 'text-[2.5rem] font-serif font-semibold tracking-tight',
    underline: 'border-b-4',
    gap: 'gap-0',
    padding: 'px-2 pb-1.5',
    block: 'px-8 py-6 rounded-2xl gap-3',
    knockText: 'text-[2.75rem] sm:text-[3.25rem] font-serif font-semibold tracking-tight leading-none',
    slash: 'text-[2.75rem] sm:text-[3.25rem]',
  },
}

type LogoSize = 'sm' | 'md' | 'lg' | 'xl'

function LogoMark({ size = 'md' }: { size?: LogoSize }) {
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

/**
 * The wordmark reversed out of a solid ink block, with a citron `/>` — a
 * large, weighty treatment for hero placements.
 */
function KnockoutMark({ size = 'md' }: { size?: LogoSize }) {
  const s = SIZES[size]
  return (
    <span
      className={cn(
        'inline-flex items-center bg-foreground text-background select-none',
        s.block,
      )}
    >
      <span className={s.knockText}>HTML Docs</span>
      <span
        className={cn(s.slash, 'font-mono font-bold leading-none')}
        style={{ color: 'var(--citron-mark)' }}
      >
        /&gt;
      </span>
    </span>
  )
}

/** Mono font-size per logo size for the terminal chip. */
const TERM_TEXT: Record<LogoSize, string> = {
  sm: 'text-sm',
  md: 'text-xl',
  lg: 'text-3xl',
  xl: 'text-4xl sm:text-5xl',
}

/**
 * `$ html-docs` set in mono on a dark shell chip with a blinking citron
 * caret — the CLI-forward hero treatment.
 */
function TerminalMark({ size = 'md', caret = false }: { size?: LogoSize; caret?: boolean }) {
  const s = SIZES[size]
  return (
    <span
      className={cn(
        'inline-flex items-center font-mono font-semibold leading-none select-none',
        s.block,
        TERM_TEXT[size],
      )}
      style={{ background: 'var(--code-bg)', color: 'var(--code-ink)' }}
    >
      <span className="font-normal" style={{ color: 'var(--citron-mark)' }}>
        $
      </span>
      <span className="inline-flex items-center">
        html-docs
        {caret && (
          <span
            aria-hidden="true"
            className="hd-caret"
            style={{
              display: 'inline-block',
              width: '0.55em',
              height: '1.05em',
              marginLeft: '0.14em',
              borderRadius: '1px',
              background: 'var(--citron-mark)',
            }}
          />
        )}
      </span>
    </span>
  )
}

export function HtmlDocsLogo({
  href = '/',
  size = 'md',
  variant = 'terminal',
  caret = false,
  className,
  onClick,
}: HtmlDocsLogoProps) {
  const mark =
    variant === 'knockout' ? (
      <KnockoutMark size={size} />
    ) : variant === 'terminal' ? (
      <TerminalMark size={size} caret={caret} />
    ) : (
      <LogoMark size={size} />
    )
  if (href) {
    return (
      <Link href={href} className={cn('inline-flex items-center', className)} onClick={onClick}>
        {mark}
      </Link>
    )
  }
  return <span className={cn('inline-flex items-center', className)}>{mark}</span>
}
