import { LearnContent } from '@/components/learn/learn-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Learn — HTML Docs',
  description:
    'See HTML Docs in action. Slash commands, inline comments, real-time collaboration, and one-click publishing — all in a curated demo doc you can poke at without signing up.',
  path: '/learn',
  keywords: ['HTML collaboration demo', 'HTML editor demo'],
})

// /learn is pure marketing — no per-user state, no DB reads. Render
// once an hour and let Vercel's edge serve it for ~zero TTFB on every
// hit. The auth-aware nav inside LearnContent uses useAuth (client),
// so the static shell is identical for everyone.
export const revalidate = 3600

/**
 * Public learn / feature-discovery page. Not auth-gated — anonymous
 * visitors can browse it, which matters for SEO and pre-signup
 * conversion (people see what the product does before being asked
 * to create an account).
 */
export default function LearnPage() {
  return <LearnContent />
}
