'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Check, Copy, ExternalLink, Globe, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  checkSlugAvailable,
  publishDocument,
  suggestSlugFromTitle,
  unpublishDocument,
  validateSlug,
} from '@/lib/actions/publish'
import { getPublishedUrl } from '@/lib/share-url'

interface PublishPopoverProps {
  documentId: string
  documentTitle: string
  publishedSlug: string | null | undefined
  publishedAt: string | null | undefined
  onPublishedChange: (slug: string | null, publishedAt: string | null) => void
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
  publishedSlug,
  publishedAt,
  onPublishedChange,
}: PublishPopoverProps) {
  const isPublished = !!publishedSlug && !!publishedAt
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [slugInput, setSlugInput] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [available, setAvailable] = useState<boolean | null>(null)
  const [checking, setChecking] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [copied, setCopied] = useState(false)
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
        setAvailable(true)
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
    setChecking(true)
    debounceRef.current = setTimeout(async () => {
      const validation = await validateSlug(slugInput)
      if (!validation.ok) {
        setValidationError(validation.error)
        setAvailable(null)
        setChecking(false)
        return
      }
      setValidationError(null)
      const { available: free } = await checkSlugAvailable(
        validation.slug,
        documentId,
      )
      setAvailable(free)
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

  async function handlePublish() {
    setSubmitting(true)
    const result = await publishDocument(documentId, slugInput)
    setSubmitting(false)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    onPublishedChange(result.slug, result.publishedAt)
    setEditing(false)
    toast.success('Page is live.')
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
  const canSubmit =
    !submitting &&
    !checking &&
    !validationError &&
    available === true &&
    slugInput.length >= 3

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(false) }}>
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
      <PopoverContent align="end" className="w-96 p-4 space-y-4">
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
              available={available}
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

        <div className="flex items-center justify-end gap-2 pt-1">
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
                    setSlugInput(publishedSlug || '')
                    setValidationError(null)
                    setAvailable(true)
                  }}
                  disabled={submitting}
                >
                  Cancel
                </Button>
              )}
              <Button
                size="sm"
                onClick={handlePublish}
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
      </PopoverContent>
    </Popover>
  )
}

function SlugStatus({
  checking,
  error,
  available,
  slug,
}: {
  checking: boolean
  error: string | null
  available: boolean | null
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
  if (available === false) {
    return (
      <p className="text-xs text-destructive">
        That slug is already taken.
      </p>
    )
  }
  if (available === true) {
    return (
      <p className="text-xs text-emerald-700 flex items-center gap-1.5">
        <Check className="size-3" />
        Available.
      </p>
    )
  }
  return null
}
