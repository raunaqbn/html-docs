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
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { markdownToHtmlDoc } from '@/lib/markdown-to-html'
import {
  createDocumentFromApi,
  replaceDocumentContent,
} from '@/lib/document-api-ops'
import { isValidPageSlug, slugifyTitle, type Site } from '@/lib/site-ops'
import { revalidatePath } from 'next/cache'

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
  const pages = body.pages ?? []
  if (!Array.isArray(pages) || pages.length === 0) {
    return jsonError(400, 'pages array is required.')
  }
  if (pages.length > MAX_PAGES_PER_CALL) {
    return jsonError(413, `At most ${MAX_PAGES_PER_CALL} pages per call — chunk the manifest.`)
  }

  // Existing synced pages, keyed by source path.
  const { data: existingRows } = await admin
    .from('documents')
    .select('id, title, page_slug, sync_source_path, sync_hash')
    .eq('site_id', site.id)
    .not('sync_source_path', 'is', null)
  const existingByPath = new Map(
    (existingRows ?? []).map(
      (r: {
        id: string
        title: string | null
        page_slug: string | null
        sync_source_path: string
        sync_hash: string | null
      }) => [r.sync_source_path, r],
    ),
  )

  // Section folders (direct children of the site root), created on demand.
  const { data: childFolders } = await admin
    .from('folders')
    .select('id, title')
    .eq('parent_folder_id', site.folder_id)
  const sectionFolders = new Map(
    (childFolders ?? []).map((f: { id: string; title: string }) => [f.title, f.id]),
  )
  const folderForSection = async (section: string | undefined): Promise<string> => {
    if (!section) return site.folder_id
    const hit = sectionFolders.get(section)
    if (hit) return hit
    const { data: created, error } = await admin
      .from('folders')
      .insert({ owner_id: site.owner_id, title: section, parent_folder_id: site.folder_id })
      .select('id')
      .single()
    if (error || !created) return site.folder_id
    sectionFolders.set(section, created.id)
    return created.id
  }

  // Taken page slugs within the site (for collision-free assignment).
  const { data: slugRows } = await admin
    .from('documents')
    .select('id, page_slug')
    .eq('site_id', site.id)
    .not('page_slug', 'is', null)
  const takenSlugs = new Map(
    (slugRows ?? []).map((r: { id: string; page_slug: string }) => [r.page_slug, r.id]),
  )

  const results: PageResult[] = []
  const seenPaths = new Set<string>()

  for (const page of pages) {
    if (!page.path) {
      results.push({ path: '', status: 'error', error: 'path is required' })
      continue
    }
    seenPaths.add(page.path)
    const existing = existingByPath.get(page.path)

    // Unchanged → skip.
    if (existing && page.hash && existing.sync_hash === page.hash) {
      results.push({
        path: page.path,
        status: 'skipped',
        document_id: existing.id,
        page_slug: existing.page_slug ?? undefined,
      })
      continue
    }

    const title = page.title || titleFromPath(page.path)
    const html =
      page.html ?? (page.markdown != null ? markdownToHtmlDoc(page.markdown, title) : null)
    if (html == null) {
      results.push({
        path: page.path,
        status: 'error',
        error: 'markdown or html is required for new/changed pages',
      })
      continue
    }

    try {
      if (existing) {
        // Changed → replace content (snapshots a version first).
        await replaceDocumentContent(admin, existing.id, html, title)
        const update: Record<string, unknown> = {
          sync_hash: page.hash ?? null,
        }
        if (page.order !== undefined) update.page_position = page.order
        if (page.slug && isValidPageSlug(page.slug) && page.slug !== existing.page_slug) {
          const holder = takenSlugs.get(page.slug)
          if (!holder || holder === existing.id) {
            update.page_slug = page.slug
            takenSlugs.set(page.slug, existing.id)
          }
        }
        await admin.from('documents').update(update).eq('id', existing.id)
        results.push({
          path: page.path,
          status: 'updated',
          document_id: existing.id,
          page_slug: (update.page_slug as string) ?? existing.page_slug ?? undefined,
        })
      } else {
        // New → create in the right section folder.
        const created = await createDocumentFromApi(admin, html, title, site.owner_id)
        const folderId = await folderForSection(page.section)
        let slug =
          page.slug && isValidPageSlug(page.slug) ? page.slug : slugifyTitle(title)
        let candidate = slug
        let n = 2
        while (takenSlugs.has(candidate)) candidate = `${slug}-${n++}`
        takenSlugs.set(candidate, created.id)

        await admin
          .from('documents')
          .update({
            folder_id: folderId,
            site_id: site.id,
            page_slug: candidate,
            page_position: page.order ?? nextPosition(takenSlugs.size),
            sync_source_path: page.path,
            sync_hash: page.hash ?? null,
          })
          .eq('id', created.id)
        results.push({
          path: page.path,
          status: 'created',
          document_id: created.id,
          page_slug: candidate,
        })
      }
    } catch (e) {
      console.error('[sites/sync] page failed:', page.path, e)
      results.push({
        path: page.path,
        status: 'error',
        error: e instanceof Error ? e.message : 'sync failed',
      })
    }
  }

  // Prune: archive synced pages missing from the manifest. Never deletes.
  if (body.prune) {
    for (const [path, row] of existingByPath) {
      if (seenPaths.has(path)) continue
      await admin
        .from('documents')
        .update({ page_slug: null, sync_hash: null })
        .eq('id', row.id)
      results.push({ path, status: 'archived', document_id: row.id })
    }
  }

  // Index page + freshness: revalidate the site root; individual pages
  // ride the 60s SWR window (nav fan-out is intentionally not attempted).
  revalidatePath(`/site/${site.slug}`)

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
