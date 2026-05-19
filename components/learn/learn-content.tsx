'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  MessageCircle,
  Slash,
  Users,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { useAuth } from '@/lib/auth-context'
import { Button } from '@/components/ui/button'
import { getDemoDocUrl } from '@/lib/share-url'

/**
 * /learn — public feature-discovery page. Anyone (signed in or not)
 * can browse it. The big idea: every tip points the user back into
 * one curated demo doc that already has slash blocks, comments, and
 * a Live publish badge — so they see the features in their natural
 * habitat instead of staring at marketing copy.
 *
 * The "Convert from link" tip is the only one that opens an inline
 * action (ImportDialog) — every other CTA opens the demo doc in a
 * new tab so /learn stays as a hub the user can return to.
 */
export function LearnContent() {
  const { user } = useAuth()
  const router = useRouter()
  const [importOpen, setImportOpen] = useState(false)
  const demoUrl = getDemoDocUrl()
  const slashDemoUrl = getDemoDocUrl('slash')
  const commentsDemoUrl = getDemoDocUrl('comments')
  const collabDemoUrl = getDemoDocUrl('collab')
  const publishDemoUrl = getDemoDocUrl('publish')

  function handleImportComplete() {
    // After a successful import the dialog navigates to the new doc.
    // Refresh the route so any caches are warm if the user comes back.
    router.refresh()
  }

  return (
    <main className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <FileText className="size-5 text-accent shrink-0" />
            <span className="font-semibold truncate">HTML Docs</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-4 shrink-0">
            <Link
              href="/learn"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
              aria-current="page"
            >
              Guide
            </Link>
            <Link
              href="/agents"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              For agents
            </Link>
            <Link
              href="/developers"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Developers
            </Link>
            {user ? (
              <>
                <Link
                  href="/documents"
                  className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
                >
                  Library
                </Link>
                <UserMenu />
              </>
            ) : (
              <Link
                href="/auth/login"
                className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-12">
          <Link
            href={user ? '/documents' : '/'}
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-accent transition-colors hover:text-accent-deep"
          >
            <ArrowLeft className="size-4" />
            {user ? 'Back to library' : 'Back to home'}
          </Link>
          <p className="eyebrow mb-2">Get oriented</p>
          <h1 className="font-serif text-3xl md:text-5xl font-semibold tracking-tight leading-[1.05] mb-4">
            See what HTML&nbsp;Docs can do.
          </h1>
          <p className="text-base text-muted-foreground max-w-2xl mb-6">
            Every tip below opens the same demo page so you can poke at
            slash commands, comments, real-time edits, and the Live
            publish badge in their natural habitat — no signup needed.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="gap-2">
              <a href={demoUrl} target="_blank" rel="noopener noreferrer">
                Open the demo doc
                <ExternalLink className="size-4" />
              </a>
            </Button>
            {!user && (
              <Button asChild variant="outline" size="lg" className="gap-2">
                <Link href="/auth/sign-up">
                  Create your own
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-8 py-12">
          <p className="eyebrow mb-2">Feature guide</p>
          <h2 className="font-serif text-2xl md:text-3xl font-semibold tracking-tight leading-[1.1] mb-6">
          Shortcuts worth knowing
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <TipCard
            icon={<Slash className="size-5" />}
            title="Slash commands"
            body="Type / inside any block to insert headings, lists, images, callouts, and more — like Notion."
            ctaLabel="Try it in the demo"
            href={slashDemoUrl}
            external
          />
          <TipCard
            icon={<MessageCircle className="size-5" />}
            title="Inline comments"
            body="Highlight any text and leave a comment. Replies thread, mentions notify, resolves clear them out."
            ctaLabel="Open the comments panel"
            href={commentsDemoUrl}
            external
          />
          <TipCard
            icon={<Users className="size-5" />}
            title="Real-time collaboration"
            body="Cursors, presence, and live edits — share with anyone. Recipients don't need an account to view."
            ctaLabel="Open the demo"
            href={collabDemoUrl}
            external
          />
          <TipCard
            icon={<Globe className="size-5" />}
            title="Publish your page"
            body="Pick a memorable URL like /site/your-name and ship your page like a static site. Edit-then-republish anytime."
            ctaLabel="See the publish flow"
            href={publishDemoUrl}
            external
          />
          <TipCard
            icon={<Link2 className="size-5" />}
            title="Convert from a link"
            body="Paste any Google Doc, Slides deck, or web page and AI cleans it into an editable HTML page."
            ctaLabel="Paste a link"
            onClick={() => setImportOpen(true)}
          />
          <TipCard
            icon={<FileText className="size-5" />}
            title="Start from scratch"
            body={
              user
                ? 'Open the dashboard and hit Create to spin up a blank Notion-style page in your library.'
                : 'Sign up to create your own pages, host them at /site/<slug>, and invite collaborators.'
            }
            ctaLabel={user ? 'Open your library' : 'Sign up free'}
            href={user ? '/documents' : '/auth/sign-up'}
          />
        </div>
      </section>

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={handleImportComplete}
        hideTrigger
      />
    </main>
  )
}

interface TipCardProps {
  icon: ReactNode
  title: string
  body: string
  ctaLabel: string
  /** External demo / page link — opens in new tab so /learn stays. */
  href?: string
  external?: boolean
  /** Inline action — used for the ImportDialog trigger. */
  onClick?: () => void
}

function TipCard({ icon, title, body, ctaLabel, href, external, onClick }: TipCardProps) {
  const inner = (
    <>
      <div className="size-9 rounded-lg bg-accent/10 text-accent flex items-center justify-center">
        {icon}
      </div>
      <div className="flex-1 min-h-[80px]">
        <div className="text-sm font-semibold mb-1">{title}</div>
        <div className="text-xs text-muted-foreground leading-relaxed">{body}</div>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-accent font-medium pt-1 group-hover:gap-2 transition-all">
        {ctaLabel}
        {external ? <ExternalLink className="size-3.5" /> : <ArrowRight className="size-3.5" />}
      </div>
    </>
  )
  const className =
    'group flex flex-col items-start gap-3 p-5 rounded-xl border border-border bg-card hover:bg-muted/40 hover:border-border/80 transition-colors text-left'

  if (onClick) {
    return (
      <button onClick={onClick} className={className}>
        {inner}
      </button>
    )
  }
  if (href && external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {inner}
      </a>
    )
  }
  return (
    <Link href={href || '#'} className={className}>
      {inner}
    </Link>
  )
}
