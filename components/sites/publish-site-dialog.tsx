'use client'

import { useEffect, useState, useTransition } from 'react'
import { Globe, Loader2, Lock, ExternalLink } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  publishSite,
  unpublishSite,
  getSiteForFolder,
  getSitePages,
  reorderPages,
  updateSiteSettings,
  type Site,
  type SitePage,
} from '@/lib/actions/sites'
import { suggestSlugFromTitle } from '@/lib/actions/publish'

/**
 * Publish-a-folder-as-a-site dialog. Covers the full site lifecycle for
 * the dashboard: first publish (slug + access mode), page order, access
 * flips, and unpublish. Kept deliberately compact — deep theming lives
 * in site settings later.
 */
export function PublishSiteDialog({
  folderId,
  folderTitle,
  open,
  onOpenChange,
}: {
  folderId: string
  folderTitle: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [site, setSite] = useState<Site | null>(null)
  const [pages, setPages] = useState<SitePage[]>([])
  const [loading, setLoading] = useState(false)
  const [slug, setSlug] = useState('')
  const [access, setAccess] = useState<'public' | 'private'>('public')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    ;(async () => {
      const existing = await getSiteForFolder(folderId).catch(() => null)
      if (cancelled) return
      setSite(existing)
      if (existing) {
        setSlug(existing.slug)
        setAccess(existing.access)
        const p = await getSitePages(existing.id).catch(() => [])
        if (!cancelled) setPages(p.filter((pg) => pg.page_slug))
      } else {
        setSlug(await suggestSlugFromTitle(folderTitle))
        setAccess('public')
        setPages([])
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [open, folderId, folderTitle])

  const handlePublish = () => {
    startTransition(async () => {
      const result = await publishSite(folderId, slug, { access })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setSite(result.site)
      const p = await getSitePages(result.site.id).catch(() => [])
      setPages(p.filter((pg) => pg.page_slug))
      toast.success(`Site live at /site/${result.site.slug}`)
    })
  }

  const handleUnpublish = () => {
    if (!site) return
    startTransition(async () => {
      const result = await unpublishSite(site.id)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setSite(null)
      setPages([])
      toast.success('Site unpublished')
    })
  }

  const handleAccessChange = (next: 'public' | 'private') => {
    setAccess(next)
    if (!site) return
    startTransition(async () => {
      const result = await updateSiteSettings(site.id, { access: next })
      if (!result.ok) toast.error(result.error)
      else setSite(result.site)
    })
  }

  const movePage = (index: number, delta: number) => {
    if (!site) return
    const target = index + delta
    if (target < 0 || target >= pages.length) return
    const next = [...pages]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setPages(next)
    startTransition(async () => {
      const result = await reorderPages(site.id, next.map((p) => p.id))
      if (!result.ok) toast.error(result.error)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="size-4" />
            {site ? `Site settings — ${site.name}` : `Publish "${folderTitle}" as a site`}
          </DialogTitle>
          <DialogDescription>
            Every document in this folder becomes a page of a navigable site.
            Subfolders become sections in the sidebar.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Slug */}
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Site address
              </label>
              <div className="flex items-center gap-2">
                <span className="shrink-0 font-mono text-xs text-muted-foreground">/site/</span>
                <Input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="my-project-docs"
                  disabled={pending}
                />
              </div>
            </div>

            {/* Access */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Access
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleAccessChange('public')}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                    access === 'public'
                      ? 'border-accent bg-accent-soft'
                      : 'border-border hover:bg-muted/50'
                  }`}
                >
                  <Globe className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <span className="block text-sm font-medium">Public docs site</span>
                    <span className="block text-xs text-muted-foreground">
                      Anyone can read; indexed by search engines.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAccessChange('private')}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                    access === 'private'
                      ? 'border-accent bg-accent-soft'
                      : 'border-border hover:bg-muted/50'
                  }`}
                >
                  <Lock className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <span className="block text-sm font-medium">Private wiki</span>
                    <span className="block text-xs text-muted-foreground">
                      Only folder collaborators can view. Never indexed.
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Pages (when live) */}
            {site && pages.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Pages · {pages.length}
                </label>
                <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                  {pages.map((p, i) => (
                    <div key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">{p.title || 'Untitled'}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        /{p.page_slug}
                      </span>
                      <button
                        className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                        disabled={i === 0 || pending}
                        onClick={() => movePage(i, -1)}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                        disabled={i === pages.length - 1 || pending}
                        onClick={() => movePage(i, 1)}
                        title="Move down"
                      >
                        ↓
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2">
              <Button onClick={handlePublish} disabled={pending || !slug.trim()}>
                {pending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : site ? (
                  'Update site'
                ) : (
                  'Publish site'
                )}
              </Button>
              {site && (
                <>
                  <a
                    href={`/site/${site.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted"
                  >
                    <ExternalLink className="size-3.5" />
                    View site
                  </a>
                  <Button
                    variant="ghost"
                    className="ml-auto text-destructive hover:text-destructive"
                    onClick={handleUnpublish}
                    disabled={pending}
                  >
                    Unpublish
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
