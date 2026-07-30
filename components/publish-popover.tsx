'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog'
import { useIsMobileSafe as useIsMobile } from '@/hooks/use-mobile'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Check, Copy, ExternalLink, Globe, Loader2, Newspaper, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  checkSlugAvailable,
  getPublishedDocStats,
  publishDocument,
  suggestSlugFromTitle,
  unpublishDocument,
  validateSlug,
  toggleArticleSharing,
  getArticleSharingState,
  updateArticleTags,
  getArticleTags,
  type PublishedStats,
} from '@/lib/actions/publish'
import { getPublishedUrl } from '@/lib/share-url'
import { suggestTags, TAG_PALETTE } from '@/lib/article-utils'

interface PublishInnerProps {
  documentId: string
  isPublished: boolean
  showInput: boolean
  slugInput: string
  setSlugInput: (v: string) => void
  checking: boolean
  validationError: string | null
  availability: 'available' | 'taken' | 'unknown' | null
  editing: boolean
  setEditing: (v: boolean) => void
  liveUrl: string
  handleCopy: () => void
  copied: boolean
  stats: PublishedStats | null
  statsLoading: boolean
  submitting: boolean
  canSubmit: boolean
  handlePublish: () => Promise<boolean>
  handleUnpublish: () => void
  setConfirmOpen: (v: boolean) => void
  publishedSlug: string | null | undefined
  setValidationError: (v: string | null) => void
  setAvailability: (v: 'available' | 'taken' | 'unknown' | null) => void
  setSlugInputDirect: (v: string) => void
  sharedToArticles: boolean
  togglingArticles: boolean
  handleToggleArticles: () => void
  articleTags: string[]
  setArticleTags: (tags: string[]) => void
  savingTags: boolean
}

function PublishInner({
  documentId,
  isPublished,
  showInput,
  slugInput,
  setSlugInput,
  checking,
  validationError,
  availability,
  editing,
  setEditing,
  liveUrl,
  handleCopy,
  copied,
  stats,
  statsLoading,
  submitting,
  canSubmit,
  handlePublish,
  handleUnpublish,
  setConfirmOpen,
  publishedSlug,
  setValidationError,
  setAvailability,
  setSlugInputDirect,
  sharedToArticles,
  togglingArticles,
  handleToggleArticles,
  articleTags,
  setArticleTags,
  savingTags,
}: PublishInnerProps) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">
            {isPublished ? 'Page is live' : 'Publish as a public page'}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {isPublished
              ? 'Anyone with the link can view this page.'
              : 'Pick a memorable slug. The page will be served at /site/<slug>.'}
          </div>
        </div>
      </div>

      {showInput && (
        <div className="space-y-2">
          <Label htmlFor="publish-slug" className="text-xs">
            URL slug
          </Label>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground shrink-0">
              /site/
            </span>
            <Input
              id="publish-slug"
              value={slugInput}
              onChange={(e) =>
                setSlugInput(e.target.value.toLowerCase())
              }
              placeholder="my-page"
              autoFocus
              className="flex-1 text-sm"
            />
          </div>
          <SlugStatus
            checking={checking}
            error={validationError}
            availability={availability}
            slug={slugInput}
          />
        </div>
      )}

      {isPublished && !editing && (
        <div className="space-y-2">
          <Label className="text-xs">Live URL</Label>
          <div className="flex gap-2">
            <Input
              value={liveUrl}
              readOnly
              className="flex-1 text-sm bg-muted"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopy}
              title="Copy URL"
            >
              {copied ? (
                <Check className="size-4 text-green-600" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
            <Button asChild variant="outline" size="icon" title="Open in new tab">
              <a href={liveUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4" />
              </a>
            </Button>
          </div>
        </div>
      )}

      {isPublished && !editing && (
        <StatsPanel stats={stats} loading={statsLoading} />
      )}

      {isPublished && !editing && (
        <button
          type="button"
          onClick={handleToggleArticles}
          disabled={togglingArticles}
          className="flex items-center gap-3 w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-muted/50 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <div className={`flex items-center justify-center size-8 rounded-lg transition-colors ${sharedToArticles ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`}>
            <Newspaper className="size-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium">
              {togglingArticles
                ? 'Updating…'
                : sharedToArticles
                  ? 'Listed in Artifacts & search'
                  : 'List in Artifacts & search'}
            </div>
            <div className="text-xs text-muted-foreground">
              {sharedToArticles
                ? 'Publicly listed and indexable by search engines.'
                : 'Published pages are noindex until you explicitly list them.'}
            </div>
          </div>
          <div
            className={`relative w-9 h-5 rounded-full transition-colors ${sharedToArticles ? 'bg-accent' : 'bg-secondary'}`}
          >
            <div
              className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform ${sharedToArticles ? 'translate-x-4' : 'translate-x-0.5'}`}
            />
          </div>
        </button>
      )}

      {/* Tag picker — visible when shared to artifacts */}
      {isPublished && !editing && sharedToArticles && (
        <div className="rounded-md border border-border p-3 space-y-2">
          <div className="text-xs font-medium text-muted-foreground">
            Article tags {savingTags && <span className="text-accent ml-1">saving…</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TAG_PALETTE.map((tag) => {
              const selected = articleTags.includes(tag)
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    if (selected) {
                      setArticleTags(articleTags.filter((t) => t !== tag))
                    } else if (articleTags.length < 5) {
                      setArticleTags([...articleTags, tag])
                    }
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-accent text-accent-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-accent/10 hover:text-accent'
                  }`}
                >
                  {tag}
                </button>
              )
            })}
          </div>
          {articleTags.length > 0 && (
            <div className="text-[10px] text-muted-foreground">
              {articleTags.length}/5 selected
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {/* Preview the EXACT published render (same getRenderedHtml the live
            /site/<slug> page serves) in a new tab — works before publishing
            too, gated to the owner via /p/<id>, so it never 404s. Lets users
            see how the page will look before committing to a public slug. */}
        <Button variant="ghost" size="sm" asChild className="mr-auto">
          <a
            href={`/p/${documentId}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Preview the published page in a new tab"
          >
            <ExternalLink className="size-3.5 mr-1" />
            Preview
          </a>
        </Button>
        {isPublished && !editing && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditing(true)}
              disabled={submitting}
            >
              Change slug
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleUnpublish}
              disabled={submitting}
              className="text-destructive hover:text-destructive"
            >
              {submitting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <X className="size-3.5 mr-1" />
              )}
              Unpublish
            </Button>
          </>
        )}
        {showInput && (
          <>
            {isPublished && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditing(false)
                  setSlugInputDirect(publishedSlug || '')
                  setValidationError(null)
                  setAvailability('available')
                }}
                disabled={submitting}
              >
                Cancel
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                if (isPublished) {
                  void handlePublish()
                } else {
                  setConfirmOpen(true)
                }
              }}
              disabled={!canSubmit}
            >
              {submitting ? (
                <Loader2 className="size-3.5 animate-spin mr-1" />
              ) : (
                <Globe className="size-3.5 mr-1" />
              )}
              {isPublished ? 'Update slug' : 'Publish'}
            </Button>
          </>
        )}
      </div>
    </>
  )
}

interface PublishPopoverProps {
  documentId: string
  documentTitle: string
  /** HTML content of the document, used for auto-suggesting article tags */
  documentContent?: string
  publishedSlug: string | null | undefined
  publishedAt: string | null | undefined
  onPublishedChange: (slug: string | null, publishedAt: string | null) => void
  /**
   * If true, force the popover open on mount. Used by the dashboard
   * "Publish your page" tip which deep-links here with `?publish=1`.
   * Fired once per mount; subsequent open/close is user-controlled.
   */
  autoOpen?: boolean
  /**
   * Controlled open state. When provided, the parent owns open/close — used
   * by the editor's Tools menu, which opens publishing from a menu item
   * rather than the built-in pill trigger.
   */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * Hide the built-in "Publish" pill. The popover then anchors to a zero-size
   * element at this component's position; pair it with controlled `open`.
   */
  hideTrigger?: boolean
}

/**
 * "Publish" popover wired into the editor header. Two modes:
 *
 *   • Unpublished — slug input (default = slugified title), live
 *     validation as the user types, "Publish" commits and switches to
 *     the published view.
 *   • Published — shows the live URL with copy + open buttons, plus
 *     "Change slug" (re-opens the input) and "Unpublish" controls.
 *
 * Validation is debounced 300ms after each keystroke so we don't spam
 * the server with checkSlugAvailable. Pure-format errors come back
 * synchronously from validateSlug; "already taken" comes from the
 * server check.
 */
export function PublishPopover({
  documentId,
  documentTitle,
  documentContent,
  publishedSlug,
  publishedAt,
  onPublishedChange,
  autoOpen,
  open: controlledOpen,
  onOpenChange,
  hideTrigger,
}: PublishPopoverProps) {
  const isPublished = !!publishedSlug && !!publishedAt
  const isMobile = useIsMobile()
  const isControlled = controlledOpen !== undefined
  const [internalOpen, setInternalOpen] = useState(!!autoOpen)
  const open = isControlled ? controlledOpen : internalOpen
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next)
    onOpenChange?.(next)
  }
  const [editing, setEditing] = useState(false)
  const [slugInput, setSlugInput] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  type AvailState = 'available' | 'taken' | 'unknown' | null
  const [availability, setAvailability] = useState<AvailState>(null)
  const [checking, setChecking] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [stats, setStats] = useState<PublishedStats | null>(null)
  const [statsLoading, setStatsLoading] = useState(false)
  const [sharedToArticles, setSharedToArticles] = useState(false)
  const [togglingArticles, setTogglingArticles] = useState(false)
  const [articleTags, setArticleTagsLocal] = useState<string[]>([])
  const [savingTags, setSavingTags] = useState(false)
  const tagSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Initialise the slug input. If the doc is already published, prefill
  // with the current slug (so "Change slug" pre-fills instead of starting
  // from scratch). Otherwise suggest one from the title.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function init() {
      if (publishedSlug) {
        setSlugInput(publishedSlug)
        setValidationError(null)
        setAvailability('available')
      } else {
        const suggestion = await suggestSlugFromTitle(documentTitle || '')
        if (!cancelled) {
          setSlugInput(suggestion)
        }
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [open, publishedSlug, documentTitle])

  // Debounced validation + availability check whenever the slug input
  // changes (only meaningful while the user is editing the slug).
  useEffect(() => {
    if (!open || (!editing && isPublished)) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      setChecking(true)
      const validation = await validateSlug(slugInput)
      if (!validation.ok) {
        setValidationError(validation.error)
        setAvailability(null)
        setChecking(false)
        return
      }
      setValidationError(null)
      const result = await checkSlugAvailable(validation.slug, documentId)
      if (result.available) {
        setAvailability('available')
      } else {
        setAvailability(result.reason === 'unknown' ? 'unknown' : 'taken')
      }
      setChecking(false)
    }, 300)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [slugInput, open, editing, isPublished, documentId])

  const liveUrl = useMemo(
    () => (publishedSlug ? getPublishedUrl(publishedSlug) : ''),
    [publishedSlug],
  )

  // Pull view stats whenever the popover opens on a published doc, or
  // right after publish/unpublish flips the published state. Cheap
  // enough to refetch every open — no caching needed.
  useEffect(() => {
    if (!open || !isPublished) return
    let cancelled = false
    async function loadStats() {
      // Yield once so state changes happen in the async synchronization
      // phase rather than directly in the effect body.
      await Promise.resolve()
      if (cancelled) return
      setStatsLoading(true)
      const nextStats = await getPublishedDocStats(documentId)
      if (cancelled) return
      setStats(nextStats)
      setStatsLoading(false)
    }
    void loadStats()
    return () => {
      cancelled = true
    }
  }, [open, isPublished, documentId, publishedAt])

  // Load articles sharing state when popover opens on a published doc.
  useEffect(() => {
    if (!open || !isPublished) return
    let cancelled = false
    getArticleSharingState(documentId).then((enabled) => {
      if (!cancelled) setSharedToArticles(enabled)
    })
    getArticleTags(documentId).then((tags) => {
      if (!cancelled) setArticleTagsLocal(tags)
    })
    return () => {
      cancelled = true
    }
  }, [open, isPublished, documentId, publishedAt])

  // Auto-save tags with debounce when they change
  function setArticleTags(tags: string[]) {
    setArticleTagsLocal(tags)
    if (tagSaveRef.current) clearTimeout(tagSaveRef.current)
    setSavingTags(true)
    tagSaveRef.current = setTimeout(async () => {
      await updateArticleTags(documentId, tags)
      setSavingTags(false)
    }, 600)
  }

  async function handleToggleArticles() {
    const next = !sharedToArticles
    setTogglingArticles(true)
    const result = await toggleArticleSharing(documentId, next)
    setTogglingArticles(false)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setSharedToArticles(next)
    // Auto-suggest tags when first sharing to articles
    if (next && articleTags.length === 0 && documentContent) {
      const suggested = suggestTags(documentContent, documentTitle)
      if (suggested.length > 0) {
        setArticleTags(suggested)
      }
    }
    toast.success(
      next
        ? 'Listed publicly and opened to search indexing.'
        : 'Removed from public discovery and set to noindex.',
    )
  }

  async function handlePublish() {
    setSubmitting(true)
    const result = await publishDocument(documentId, slugInput)
    setSubmitting(false)
    if (!result.ok) {
      if (result.code === 'limit_reached') {
        toast.error(result.error, {
          action: {
            label: 'Upgrade →',
            onClick: () => window.open('/pricing', '_blank'),
          },
        })
      } else {
        toast.error(result.error)
      }
      return false
    }
    onPublishedChange(result.slug, result.publishedAt)
    setEditing(false)
    toast.success('Page is live.')
    return true
  }

  async function handleUnpublish() {
    setSubmitting(true)
    const result = await unpublishDocument(documentId)
    setSubmitting(false)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    onPublishedChange(null, null)
    setEditing(false)
    toast.success('Page unpublished.')
  }

  function handleCopy() {
    if (!liveUrl) return
    navigator.clipboard.writeText(liveUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  // Show input UI iff: not yet published, OR user clicked "Change slug".
  const showInput = !isPublished || editing
  // "unknown" (e.g. column missing pre-migration) shouldn't block the
  // user — let them try; the publish action surfaces the real error.
  const canSubmit =
    !submitting &&
    !checking &&
    !validationError &&
    (availability === 'available' || availability === 'unknown') &&
    slugInput.length >= 3

  const innerProps = {
    documentId,
    isPublished,
    showInput,
    slugInput,
    setSlugInput,
    checking,
    validationError,
    availability,
    editing,
    setEditing,
    liveUrl,
    handleCopy,
    copied,
    stats,
    statsLoading,
    submitting,
    canSubmit,
    handlePublish,
    handleUnpublish,
    setConfirmOpen,
    publishedSlug,
    setValidationError,
    setAvailability,
    setSlugInputDirect: setSlugInput,
    sharedToArticles,
    togglingArticles,
    handleToggleArticles,
    articleTags,
    setArticleTags,
    savingTags,
  } as const

  return (
    <>
      {/* Desktop: Popover; Mobile: Dialog (standalone, not nested inside Popover
          — nesting caused Radix Popover dismiss to kill the Dialog). */}
      {!isMobile && (
        <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(false) }}>
          {hideTrigger ? (
            <PopoverAnchor asChild>
              <span className="sr-only" aria-hidden="true" />
            </PopoverAnchor>
          ) : (
            <PopoverTrigger asChild>
              <button
                className={
                  isPublished
                    ? 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-900 hover:bg-emerald-200 transition-colors text-sm font-medium'
                    : 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-sm font-medium'
                }
                title={isPublished ? 'Page is live' : 'Publish as a public page'}
              >
                <Globe className="size-3.5" />
                <span>{isPublished ? 'Live' : 'Publish'}</span>
              </button>
            </PopoverTrigger>
          )}
          <PopoverContent
            align="end"
            className="w-96 p-4 space-y-4"
            onOpenAutoFocus={(e) => e.preventDefault()}
            onFocusOutside={(e) => {
              // Prevent dismiss when focus moves to the dropdown trigger
              // (happens when DropdownMenu closes and restores focus).
              if (isControlled) e.preventDefault()
            }}
          >
            <PublishInner {...innerProps} />
          </PopoverContent>
        </Popover>
      )}

      {isMobile && (
        <>
          {!hideTrigger && (
            <button
              onClick={() => setOpen(true)}
              className={
                isPublished
                  ? 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-900 hover:bg-emerald-200 transition-colors text-sm font-medium'
                  : 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-sm font-medium'
              }
              title={isPublished ? 'Page is live' : 'Publish as a public page'}
            >
              <Globe className="size-3.5" />
              <span>{isPublished ? 'Live' : 'Publish'}</span>
            </button>
          )}
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(false) }}>
            <DialogContent showCloseButton={false} className="w-[calc(100%-2rem)] max-w-96 p-4 space-y-4">
              <PublishInner {...innerProps} />
            </DialogContent>
          </Dialog>
        </>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish this page?</AlertDialogTitle>
            <AlertDialogDescription>
              This will host the document publicly as a web page. Anyone with
              the published link can view and share it without document
              permissions. Your editable document will continue to autosave in
              your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={(event) => {
                event.preventDefault()
                void handlePublish().then((ok) => {
                  if (ok) setConfirmOpen(false)
                })
              }}
            >
              {submitting && <Loader2 className="size-3.5 animate-spin mr-1" />}
              Publish publicly
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function StatsPanel({
  stats,
  loading,
}: {
  stats: PublishedStats | null
  loading: boolean
}) {
  return (
    <div className="rounded-md border bg-muted/40 p-3">
      <div className="text-xs font-medium text-muted-foreground mb-2">
        Page traffic
      </div>
      {loading && !stats ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Total" value={stats?.totalViews ?? 0} />
          <Stat label="7 days" value={stats?.viewsLast7d ?? 0} />
          <Stat label="24 hours" value={stats?.viewsLast24h ?? 0} />
        </div>
      )}
      {stats && stats.uniqueVisitors > 0 && (
        <div className="text-xs text-muted-foreground mt-2 text-center">
          {stats.uniqueVisitors} unique visitor{stats.uniqueVisitors === 1 ? '' : 's'} in 30d
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-lg font-semibold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  )
}

function SlugStatus({
  checking,
  error,
  availability,
  slug,
}: {
  checking: boolean
  error: string | null
  availability: 'available' | 'taken' | 'unknown' | null
  slug: string
}) {
  if (slug.length < 3) {
    return (
      <p className="text-xs text-muted-foreground">
        At least 3 characters.
      </p>
    )
  }
  if (checking) {
    return (
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Loader2 className="size-3 animate-spin" />
        Checking availability…
      </p>
    )
  }
  if (error) {
    return <p className="text-xs text-destructive">{error}</p>
  }
  if (availability === 'taken') {
    return (
      <p className="text-xs text-destructive">
        That slug is already taken.
      </p>
    )
  }
  if (availability === 'unknown') {
    return (
      <p className="text-xs text-amber-700">
        Couldn&apos;t verify availability — you can still try Publish.
      </p>
    )
  }
  if (availability === 'available') {
    return (
      <p className="text-xs text-emerald-700 flex items-center gap-1.5">
        <Check className="size-3" />
        Available.
      </p>
    )
  }
  return null
}
