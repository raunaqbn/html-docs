/**
 * POST /api/v1/sites/:id/sync — idempotent repo → site page sync.
 *
 * The bridge that lets a repo's /docs markdown live as a site: CI (or an
 * agent) posts a manifest of pages; the endpoint upserts them keyed on
 * sync_source_path, skipping unchanged content by hash.
 *
 * Body:
 *   {
 *     "prune": false,               // archive pages missing from the manifest
 *     "pages": [{
 *       "path": "docs/guides/deploy.md",   // repo-relative, the upsert key
 *       "slug": "deploy",                   // page slug (front-matter or derived)
 *       "title": "Deploying",
 *       "order": 20,                        // page_position
 *       "section": "Guides",                // subfolder (created on demand)
 *       "hash": "sha256:…",                 // content hash for idempotence
 *       "markdown": "…"                     // omitted when hash matches
 *     }]
 *   }
 *
 * Semantics per page:
 *   unchanged (hash === sync_hash)  → skipped (no version spam, cheap CI)
 *   new                             → markdown → HTML doc in the site folder
 *   changed                         → content replaced (a version snapshot
 *                                     is taken first, so in-app edit history
 *                                     survives; region-anchored comments on
 *                                     rewritten regions may detach — a
 *                                     documented v1 limitation)
 *   in DB but absent + prune:true   → archived (page_slug cleared; the doc
 *                                     itself is NEVER deleted from CI)
 *
 * Caps: ≤ 50 pages per call (~1MB body budget) — the CLI chunks.
 * Auth: account agent key; the key's user must own the site.
 */

import { NextRequest, NextResponse } from 'next/server'
import { apiActor, resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { markdownToHtmlDoc } from '@/lib/markdown-to-html'
import {
  createDocumentFromApi,
  replaceDocumentContent,
} from '@/lib/document-api-ops'
import { isValidPageSlug, slugifyTitle, type Site } from '@/lib/site-ops'
import { revalidateDocumentPaths } from '@/lib/document-cache'
import { idBatches, mapBounded, readPages } from '@/lib/db-pages'

const MAX_PAGES_PER_CALL = 50

interface ManifestPage {
  path: string
  slug?: string
  title?: string
  order?: number
  section?: string
  hash?: string
  markdown?: string
  html?: string
}

interface PageResult {
  path: string
  status: 'created' | 'updated' | 'skipped' | 'archived' | 'error'
  document_id?: string
  page_slug?: string
  error?: string
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

  const admin = auth.admin
  const { data: siteRow } = await admin.from('sites').select('*').eq('id', id).maybeSingle()
  if (!siteRow) return jsonError(404, 'Site not found.')
  const site = siteRow as Site
  if (site.owner_id !== auth.userId) {
    return jsonError(403, 'You do not own this site.')
  }

  let body: { prune?: boolean; pages?: ManifestPage[] } = {}
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Invalid JSON body.')
  }
  const pages = body?.pages ?? []
  if (!Array.isArray(pages) || pages.length === 0) {
    return jsonError(400, 'pages array is required.')
  }
  if (pages.length > MAX_PAGES_PER_CALL) {
    return jsonError(413, `At most ${MAX_PAGES_PER_CALL} pages per call — chunk the manifest.`)
  }

  const seenPaths = new Set<string>()
  for (const page of pages) {
    if (typeof page?.path !== 'string' || !page.path.trim() || seenPaths.has(page.path)) {
      return jsonError(400, 'Each page must have a unique, non-empty path.')
    }
    seenPaths.add(page.path)
  }

  // One paginated inventory supplies both path lookup and slug reservation.
  // A failed inventory must never be mistaken for an empty site.
  const inventory = await readPages((from, to) => admin.from('documents')
    .select('id, page_slug, sync_source_path, sync_hash')
    .eq('site_id', site.id).order('id').range(from, to))
  const existingByPath = new Map<string, typeof inventory[number]>()
  const takenSlugs = new Map<string, string>()
  for (const row of inventory) {
    if (row.page_slug) takenSlugs.set(row.page_slug, row.id)
    if (row.sync_source_path) existingByPath.set(row.sync_source_path, row)
  }

  const sections = new Map<string, Promise<string>>()
  if (pages.some(page => page.section && !existingByPath.has(page.path))) {
    const folders = await readPages((from, to) => admin.from('folders')
      .select('id, title').eq('parent_folder_id', site.folder_id)
      .order('id').range(from, to))
    for (const folder of folders) sections.set(folder.title, Promise.resolve(folder.id))
  }

  async function folderForSection(section?: string): Promise<string> {
    if (!section) return site.folder_id
    const existing = sections.get(section)
    if (existing) return existing
    const pending = admin.from('folders')
      .insert({ owner_id: site.owner_id, title: section, parent_folder_id: site.folder_id })
      .select('id').single().then(({ data, error }) => {
        if (error || !data) throw new Error('Failed to create section folder.')
        return String(data.id)
      })
    const folder = Promise.resolve(pending)
    sections.set(section, folder)
    return folder
  }

  // Reserve slugs synchronously in input order, before each worker's first
  // await. Bound parallelism: some pages can start a headless browser.
  const results = await mapBounded(pages, 3, async (page): Promise<PageResult> => {
    const path = page.path
    const existing = existingByPath.get(path)
    if (existing?.page_slug && page.hash && existing.sync_hash === page.hash) {
      return { path, status: 'skipped', document_id: existing.id, page_slug: existing.page_slug }
    }
    let documentId = existing?.id
    try {
      const title = page.title || titleFromPath(path)
      const html = page.html ?? (page.markdown != null ? markdownToHtmlDoc(page.markdown, title) : null)
      if (!html?.trim()) throw new Error('markdown or html is required for new/changed pages')

      const requested = page.slug && isValidPageSlug(page.slug) ? page.slug : null
      let slug = existing?.page_slug
      if (requested && (!takenSlugs.has(requested) || takenSlugs.get(requested) === existing?.id)) {
        slug = requested
      }
      if (!slug) {
        const base = requested || slugifyTitle(title)
        slug = base
        let n = 2
        while (takenSlugs.has(slug)) {
          const suffix = '-' + n++
          slug = base.slice(0, 60 - suffix.length) + suffix
        }
      }
      takenSlugs.set(slug, existing?.id ?? 'reserved')
      const update: Record<string, unknown> = { sync_hash: page.hash ?? null, page_slug: slug }
      if (page.order !== undefined) update.page_position = page.order
      let revision: number | null
      if (existing) {
        const replaced = await replaceDocumentContent(admin, existing.id, html, title, {
          snapshotAuthor: apiActor(auth),
        })
        revision = replaced.revision
      } else {
        update.page_position ??= nextPosition(takenSlugs.size)
        update.folder_id = await folderForSection(page.section)
        update.site_id = site.id
        update.sync_source_path = path
        const created = await createDocumentFromApi(admin, html, title, site.owner_id)
        documentId = created.id
        revision = created.contentRevision
      }
      let write = admin.from('documents').update(update).eq('id', documentId)
      if (existing) write = write.eq('site_id', site.id).eq('sync_source_path', path)
      if (revision !== null) write = write.eq('content_revision', revision)
      const { error } = await write.select('id').single()
      if (error) throw new Error('Could not save page metadata. Check the document before retrying.')
      return { path, status: existing ? 'updated' : 'created', document_id: documentId, page_slug: slug }
    } catch (error) {
      console.error('[sites/sync] page failed:', path, error)
      return { path, status: 'error', document_id: documentId,
        error: error instanceof Error ? error.message : 'sync failed' }
    }
  })

  // Never prune following a partial sync. Scope every archive to this site.
  if (body.prune && !results.some(result => result.status === 'error')) {
    const missing = [...existingByPath].filter(([path]) => !seenPaths.has(path))
    const archived = new Set<string>()
    for (const ids of idBatches(missing.map(([, row]) => row.id))) {
      const { data, error } = await admin.from('documents')
        .update({ page_slug: null, sync_hash: null })
        .eq('site_id', site.id).in('id', ids).select('id')
      if (!error) for (const row of data ?? []) archived.add(row.id)
    }
    for (const [path, row] of missing) {
      results.push(archived.has(row.id)
        ? { path, status: 'archived', document_id: row.id }
        : { path, status: 'error', document_id: row.id, error: 'Archive failed.' })
    }
  }

  const paths = new Set<string>()
  for (const result of results) {
    if (result.status === 'skipped') continue
    const root = `/site/${site.slug}`
    paths.add(root)
    const old = existingByPath.get(result.path)?.page_slug
    if (old) paths.add(`${root}/${old}`)
    if (result.page_slug) paths.add(`${root}/${result.page_slug}`)
  }
  if (paths.size) await revalidateDocumentPaths(...paths)

  const counts = results.reduce(
    (acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )

  return NextResponse.json({ site_id: site.id, counts, results })
}

function titleFromPath(path: string): string {
  const base = path.split('/').pop() ?? path
  const stem = base.replace(/\.(md|mdx|markdown|html?)$/i, '')
  if (/^(readme|index)$/i.test(stem)) return 'Overview'
  return stem
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function nextPosition(count: number): number {
  return count * 10
}
