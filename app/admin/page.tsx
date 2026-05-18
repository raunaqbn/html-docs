import { notFound } from 'next/navigation'
import Link from 'next/link'
import { formatDistanceToNow } from 'date-fns'
import { FileText, Users, MessageSquare, Lightbulb, BarChart3, ExternalLink, Eye, UserCheck, Activity, TrendingUp, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { AdminDeleteDocButton } from '@/components/admin/admin-delete-doc-button'

// Tell crawlers to ignore this route even if a link ever leaks. Combined
// with the email-gated 404 below, the page is effectively invisible.
export const metadata = {
  robots: { index: false, follow: false },
}

// Always render on request so the auth check actually runs and the stats
// reflect live data (not a build-time snapshot).
export const dynamic = 'force-dynamic'

// Email allowlist. Hard-coded fallback so the page works without env setup;
// `ADMIN_EMAILS=foo@x.com,bar@y.com` in Vercel env can extend it later.
function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const fromEnv = (process.env.ADMIN_EMAILS || 'raunaq.naidu@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return fromEnv.includes(email.toLowerCase())
}

const SEVEN_DAYS_AGO = () =>
  new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
const THIRTY_DAYS_AGO = () =>
  new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

interface RecentDoc {
  id: string
  title: string | null
  visibility: string | null
  updated_at: string
  owner_id: string | null
}

interface RecentUser {
  id: string
  email: string | null
  display_name: string | null
  created_at: string
}

interface AllDoc {
  id: string
  title: string | null
  visibility: string | null
  created_at: string
  updated_at: string
  owner_id: string | null
}

interface UserSummary {
  id: string
  display_name: string | null
  email: string | null
}

interface TopUser {
  user: UserSummary | null
  docCount: number
}

// Render-friendly identity for an owner_id. Falls back to whatever signal
// we have, in order: display_name → email local-part → first 8 of UUID.
// Returns null for the anonymous (no-owner) case so callers can render a
// distinct "anonymous" pill.
function ownerLabel(
  ownerId: string | null,
  byId: Record<string, UserSummary>,
): { name: string; email: string | null } | null {
  if (!ownerId) return null
  const u = byId[ownerId]
  if (!u) return { name: ownerId.slice(0, 8) + '…', email: null }
  return {
    name: u.display_name || u.email?.split('@')[0] || ownerId.slice(0, 8) + '…',
    email: u.email,
  }
}

interface PageViewRow {
  path: string
  visitor_id: string
  user_id: string | null
  created_at: string
}

async function loadStats() {
  const admin = createAdminClient()

  // Fire all count / list queries in parallel — ~10 round trips otherwise.
  const [
    docsTotal,
    usersTotal,
    commentsTotal,
    suggestionsTotal,
    docsLast7,
    docsLast30,
    usersLast7,
    commentsLast7,
    recentDocsRes,
    recentUsersRes,
  ] = await Promise.all([
    admin.from('documents').select('*', { count: 'exact', head: true }),
    admin.from('users').select('*', { count: 'exact', head: true }),
    admin.from('document_comments').select('*', { count: 'exact', head: true }),
    admin.from('document_suggestions').select('*', { count: 'exact', head: true }),
    admin
      .from('documents')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', SEVEN_DAYS_AGO()),
    admin
      .from('documents')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', THIRTY_DAYS_AGO()),
    admin
      .from('users')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', SEVEN_DAYS_AGO()),
    admin
      .from('document_comments')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', SEVEN_DAYS_AGO()),
    admin
      .from('documents')
      .select('id, title, visibility, updated_at, owner_id')
      .order('updated_at', { ascending: false })
      .limit(10),
    admin
      .from('users')
      .select('id, email, display_name, created_at')
      .order('created_at', { ascending: false })
      .limit(10),
  ])

  // All documents for the full list
  const allDocsRes = await admin
    .from('documents')
    .select('id, title, visibility, created_at, updated_at, owner_id')
    .order('updated_at', { ascending: false })
    .limit(500)

  // Resolve owner identities for everything we'll display: the All Docs
  // table, the Recently Updated docs, and the Top Users leaderboard. One
  // round-trip vs N+1 per row.
  const ownerIdSet = new Set<string>()
  for (const d of (allDocsRes.data ?? []) as AllDoc[]) {
    if (d.owner_id) ownerIdSet.add(d.owner_id)
  }
  for (const d of (recentDocsRes.data ?? []) as RecentDoc[]) {
    if (d.owner_id) ownerIdSet.add(d.owner_id)
  }
  let usersById: Record<string, UserSummary> = {}
  if (ownerIdSet.size > 0) {
    const { data: ownerRows } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', Array.from(ownerIdSet))
    usersById = (ownerRows ?? []).reduce<Record<string, UserSummary>>((acc, u) => {
      acc[u.id] = u as UserSummary
      return acc
    }, {})
  }

  // Top users by documents created. We aggregate over the full doc table
  // (not just the 500-row sample we display), so a user with 600 docs
  // still ranks correctly. Anonymous (owner_id null) is excluded from
  // the leaderboard since it isn't a single user.
  const { data: ownerCountRows } = await admin
    .from('documents')
    .select('owner_id')
    .not('owner_id', 'is', null)
    .limit(50_000)
  const counts = new Map<string, number>()
  for (const row of (ownerCountRows ?? []) as { owner_id: string }[]) {
    counts.set(row.owner_id, (counts.get(row.owner_id) ?? 0) + 1)
  }
  const topOwnerIds = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
  // Make sure we have user info for the top ranked owners (they may not
  // appear in the All Docs / Recent Docs lists if we only have a 500-doc
  // window, which would leave them as just hashed UUIDs).
  const topOwnerIdsToFetch = topOwnerIds
    .map(([id]) => id)
    .filter((id) => !usersById[id])
  if (topOwnerIdsToFetch.length > 0) {
    const { data: extraOwnerRows } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', topOwnerIdsToFetch)
    for (const u of (extraOwnerRows ?? []) as UserSummary[]) {
      usersById[u.id] = u
    }
  }
  const topUsers: TopUser[] = topOwnerIds.map(([id, docCount]) => ({
    user: usersById[id] ?? null,
    docCount,
  }))

  // Page-view stats. We pull rows in the 30d window (path + visitor_id +
  // user_id + created_at) so we can compute unique visitors, top pages,
  // and DAU/MAU in JS without needing a SQL function.
  const [viewsTotalRes, viewsLast7Res, viewsLast30Res, viewsRowsRes] =
    await Promise.all([
      admin.from('page_views').select('*', { count: 'exact', head: true }),
      admin
        .from('page_views')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', SEVEN_DAYS_AGO()),
      admin
        .from('page_views')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', THIRTY_DAYS_AGO()),
      admin
        .from('page_views')
        .select('path, visitor_id, user_id, created_at')
        .gte('created_at', THIRTY_DAYS_AGO())
        .limit(50_000),
    ])

  const rows30d = (viewsRowsRes.data ?? []) as PageViewRow[]
  const rows7d = rows30d.filter((r) => r.created_at >= SEVEN_DAYS_AGO())

  // Capture any error from the page_views queries so we can surface a
  // setup banner instead of silently rendering 0. Most common failure:
  // the page_views table doesn't exist (Postgres code 42P01) because the
  // SQL migration was never run.
  const pageViewsError =
    viewsTotalRes.error ??
    viewsLast7Res.error ??
    viewsLast30Res.error ??
    viewsRowsRes.error ??
    null

  // Unique visitors in the last 7 days = distinct visitor_id.
  const uniqueVisitorsLast7 = new Set(rows7d.map((r) => r.visitor_id)).size

  // Top pages in the last 7 days.
  const pageCounts = new Map<string, number>()
  for (const row of rows7d) {
    pageCounts.set(row.path, (pageCounts.get(row.path) ?? 0) + 1)
  }
  const topPages = Array.from(pageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([path, count]) => ({ path, count }))

  // DAU/MAU — distinct visitors per day for the last 30 days.
  // "Active" = any page view. We compute both total visitors and
  // authenticated (user_id != null) visitors.
  const today = new Date()
  const dauMap = new Map<string, Set<string>>() // date -> Set<visitor_id>
  const dauAuthMap = new Map<string, Set<string>>() // date -> Set<user_id>
  for (const row of rows30d) {
    const day = row.created_at.slice(0, 10) // YYYY-MM-DD
    if (!dauMap.has(day)) dauMap.set(day, new Set())
    dauMap.get(day)!.add(row.visitor_id)
    if (row.user_id) {
      if (!dauAuthMap.has(day)) dauAuthMap.set(day, new Set())
      dauAuthMap.get(day)!.add(row.user_id)
    }
  }

  // Build a 30-day series (newest first)
  const dauSeries: { date: string; visitors: number; users: number }[] = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    dauSeries.push({
      date: key,
      visitors: dauMap.get(key)?.size ?? 0,
      users: dauAuthMap.get(key)?.size ?? 0,
    })
  }

  // MAU = distinct visitors in the 30d window
  const mauVisitors = new Set(rows30d.map((r) => r.visitor_id)).size
  const mauUsers = new Set(rows30d.filter((r) => r.user_id).map((r) => r.user_id)).size

  // Today's DAU
  const todayKey = today.toISOString().slice(0, 10)
  const dauToday = dauMap.get(todayKey)?.size ?? 0
  const dauUsersToday = dauAuthMap.get(todayKey)?.size ?? 0

  return {
    docsTotal: docsTotal.count ?? 0,
    usersTotal: usersTotal.count ?? 0,
    commentsTotal: commentsTotal.count ?? 0,
    suggestionsTotal: suggestionsTotal.count ?? 0,
    docsLast7: docsLast7.count ?? 0,
    docsLast30: docsLast30.count ?? 0,
    usersLast7: usersLast7.count ?? 0,
    commentsLast7: commentsLast7.count ?? 0,
    recentDocs: (recentDocsRes.data ?? []) as RecentDoc[],
    recentUsers: (recentUsersRes.data ?? []) as RecentUser[],
    allDocs: (allDocsRes.data ?? []) as AllDoc[],
    usersById,
    topUsers,
    pageViewsError,
    viewsTotal: viewsTotalRes.count ?? 0,
    viewsLast7: viewsLast7Res.count ?? 0,
    viewsLast30: viewsLast30Res.count ?? 0,
    uniqueVisitorsLast7,
    topPages,
    dauSeries,
    dauToday,
    dauUsersToday,
    mauVisitors,
    mauUsers,
  }
}

export default async function AdminPage() {
  // Step 1: identify the calling user via their auth cookie. We use the
  // standard SSR client (not the admin client) so we get *their* identity.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Step 2: gate. notFound() (rather than 403) so the route is
  // indistinguishable from any other 404 to non-admins.
  if (!isAdminEmail(user?.email)) {
    notFound()
  }

  const stats = await loadStats()
  const dau14 = stats.dauSeries.slice(0, 14).reverse()
  const dau14Max = Math.max(...dau14.map((d) => d.visitors), 1)

  return (
    <main className="min-h-screen bg-background">
      {/* Header — same chrome as the landing page */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden sm:block text-sm text-muted-foreground">
              {user?.email}
            </span>
            <span className="px-3 py-1 rounded-full bg-accent-soft text-accent text-xs font-medium uppercase tracking-wide">
              Admin
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-8 py-10 space-y-10">
        <div>
          <p className="eyebrow mb-3">Internal · last 7 days</p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
            Dashboard
          </h1>
          <p className="text-muted-foreground">
            Snapshot of every document, user, comment, and page view in the
            system. Self-hosted tracking — no third-party dashboard needed.
            Cross-check with{' '}
            <a
              href="https://vercel.com/raunaqbns-projects/v0-collaborative-html-editor/analytics"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:underline inline-flex items-center gap-1"
            >
              Vercel Analytics
              <ExternalLink className="size-3.5" />
            </a>{' '}
            if you want their bot-filtered numbers.
          </p>
        </div>

        {/* Page-views-table setup banner — surfaces missing-table or
            permissions errors so we can stop staring at "0" wondering why. */}
        {stats.pageViewsError && (
          <div
            className="rounded-xl border bg-card p-5"
            style={{ borderColor: 'var(--destructive, var(--border))' }}
          >
            <p className="text-sm font-medium text-destructive mb-2">
              Page-view stats are unavailable.
            </p>
            <p className="text-sm text-muted-foreground mb-3">
              The <code className="font-mono text-xs bg-muted px-1 rounded">page_views</code> query
              returned an error:{' '}
              <code className="font-mono text-xs bg-muted px-1 rounded">
                {(stats.pageViewsError as { code?: string }).code ?? '—'}
              </code>{' '}
              {stats.pageViewsError.message}
            </p>
            <p className="text-sm text-muted-foreground mb-2">
              If the code is <code className="font-mono text-xs bg-muted px-1 rounded">42P01</code>,
              the table doesn&apos;t exist yet. Run this in your Supabase SQL editor:
            </p>
            <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">{`create table if not exists public.page_views (
  id          uuid primary key default gen_random_uuid(),
  path        text not null,
  visitor_id  text not null,
  user_id     uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists page_views_created_at_idx on public.page_views (created_at desc);
create index if not exists page_views_path_idx on public.page_views (path);
alter table public.page_views enable row level security;`}</pre>
          </div>
        )}

        {/* Audience stat cards — page views first since that's the new
            information. Visits to /admin itself aren't tracked. */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon={Eye}
            label="Page views"
            value={stats.viewsTotal}
            sub={`+${stats.viewsLast7} this week · +${stats.viewsLast30} this month`}
          />
          <StatCard
            icon={UserCheck}
            label="Unique visitors (7d)"
            value={stats.uniqueVisitorsLast7}
            sub={`out of ${stats.viewsLast7} views`}
          />
          <StatCard
            icon={Users}
            label="Total users"
            value={stats.usersTotal}
            sub={`+${stats.usersLast7} this week`}
          />
          <StatCard
            icon={FileText}
            label="Total documents"
            value={stats.docsTotal}
            sub={`+${stats.docsLast7} this week · +${stats.docsLast30} this month`}
          />
        </section>

        {/* Engagement stat cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon={MessageSquare}
            label="Comments"
            value={stats.commentsTotal}
            sub={`+${stats.commentsLast7} this week`}
          />
          <StatCard
            icon={Lightbulb}
            label="Suggestions"
            value={stats.suggestionsTotal}
          />
        </section>

        {/* Top pages (last 7 days) */}
        <section
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-lg font-semibold">Top pages · last 7 days</h2>
            <Eye className="size-4 text-muted-foreground" />
          </div>
          {stats.topPages.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              No page views recorded yet.
            </p>
          ) : (
            <ul>
              {stats.topPages.map((p, idx) => (
                <li
                  key={p.path}
                  className={
                    'flex items-center justify-between gap-3 px-5 py-3 ' +
                    (idx !== stats.topPages.length - 1 ? 'border-b' : '')
                  }
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className="font-mono text-xs text-foreground truncate min-w-0 flex-1">
                    {p.path}
                  </span>
                  <span className="text-sm font-medium text-muted-foreground shrink-0">
                    {p.count.toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Two-column activity */}
        <section className="grid lg:grid-cols-2 gap-6">
          {/* Recent docs */}
          <div
            className="rounded-xl border bg-card overflow-hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2 className="font-serif text-lg font-semibold">Recently updated docs</h2>
              <BarChart3 className="size-4 text-muted-foreground" />
            </div>
            {stats.recentDocs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No documents yet.</p>
            ) : (
              <ul>
                {stats.recentDocs.map((doc, idx) => (
                  <li
                    key={doc.id}
                    className={
                      idx !== stats.recentDocs.length - 1
                        ? 'border-b'
                        : ''
                    }
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <Link
                      href={`/documents/${doc.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate text-foreground">
                          {doc.title || 'Untitled'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {formatDistanceToNow(new Date(doc.updated_at), { addSuffix: true })}
                          {' · '}
                          {(() => {
                            const owner = ownerLabel(doc.owner_id, stats.usersById)
                            return owner ? owner.name : 'anonymous'
                          })()}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground capitalize shrink-0">
                        {doc.visibility ?? '—'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recent signups */}
          <div
            className="rounded-xl border bg-card overflow-hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2 className="font-serif text-lg font-semibold">Recent signups</h2>
              <Users className="size-4 text-muted-foreground" />
            </div>
            {stats.recentUsers.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">No users yet.</p>
            ) : (
              <ul>
                {stats.recentUsers.map((u, idx) => (
                  <li
                    key={u.id}
                    className={
                      'flex items-center justify-between gap-3 px-5 py-3 ' +
                      (idx !== stats.recentUsers.length - 1 ? 'border-b' : '')
                    }
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="size-8 shrink-0 rounded-full bg-accent/10 flex items-center justify-center text-sm font-medium text-accent">
                        {(u.display_name || u.email || '?')[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate text-foreground">
                          {u.display_name || u.email?.split('@')[0] || 'Unknown'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">{u.email ?? '—'}</p>
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground shrink-0">
                      {formatDistanceToNow(new Date(u.created_at), { addSuffix: true })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* DAU / MAU */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon={Activity}
            label="DAU (today)"
            value={stats.dauToday}
            sub={`${stats.dauUsersToday} authenticated`}
          />
          <StatCard
            icon={TrendingUp}
            label="MAU (30d)"
            value={stats.mauVisitors}
            sub={`${stats.mauUsers} authenticated`}
          />
        </section>

        {/* DAU sparkline table — last 14 days */}
        <section
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-lg font-semibold">Daily active visitors · last 14 days</h2>
            <Activity className="size-4 text-muted-foreground" />
          </div>
          <div className="px-5 py-4">
            <div className="flex items-end gap-1 h-24">
              {dau14.map((d) => {
                const pct = (d.visitors / dau14Max) * 100
                return (
                  <div
                    key={d.date}
                    className="flex h-full flex-1 flex-col items-center justify-end"
                    title={`${d.date}: ${d.visitors} visitors, ${d.users} users`}
                  >
                    <div
                      className="w-full rounded-sm bg-accent/70 hover:bg-accent transition-colors min-h-[2px]"
                      style={{ height: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                )
              })}
            </div>
            <div className="flex gap-1 mt-1">
              {dau14.map((d) => (
                <div key={d.date} className="flex-1 text-center">
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(d.date + 'T00:00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Top users by documents created */}
        <section
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-lg font-semibold">Top users by documents created</h2>
            <Trophy className="size-4 text-muted-foreground" />
          </div>
          {stats.topUsers.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              No owned documents yet.
            </p>
          ) : (
            <ol>
              {stats.topUsers.map((entry, idx) => {
                const u = entry.user
                const name =
                  u?.display_name || u?.email?.split('@')[0] || 'Unknown user'
                return (
                  <li
                    key={u?.id ?? idx}
                    className={
                      'flex items-center justify-between gap-3 px-5 py-3 ' +
                      (idx !== stats.topUsers.length - 1 ? 'border-b' : '')
                    }
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="size-7 shrink-0 rounded-full bg-muted text-xs font-semibold text-muted-foreground flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div className="size-8 shrink-0 rounded-full bg-accent/10 flex items-center justify-center text-sm font-medium text-accent">
                        {name[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate text-foreground">{name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {u?.email ?? '—'}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-serif text-lg font-semibold tabular-nums text-foreground">
                        {entry.docCount.toLocaleString()}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {entry.docCount === 1 ? 'doc' : 'docs'}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        {/* All Documents */}
        <section
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-lg font-semibold">
              All documents ({stats.allDocs.length})
            </h2>
            <FileText className="size-4 text-muted-foreground" />
          </div>
          {stats.allDocs.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">No documents yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide" style={{ borderColor: 'var(--border)' }}>
                    <th className="px-5 py-3 font-medium">Title</th>
                    <th className="px-5 py-3 font-medium">Visibility</th>
                    <th className="px-5 py-3 font-medium">Owner</th>
                    <th className="px-5 py-3 font-medium">Created</th>
                    <th className="px-5 py-3 font-medium">Updated</th>
                    <th className="px-5 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.allDocs.map((doc, idx) => (
                    <tr
                      key={doc.id}
                      className={idx !== stats.allDocs.length - 1 ? 'border-b' : ''}
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <td className="px-5 py-3 font-medium text-foreground max-w-[250px] truncate">
                        {doc.title || 'Untitled'}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground capitalize">
                        {doc.visibility ?? '—'}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {(() => {
                          const owner = ownerLabel(doc.owner_id, stats.usersById)
                          if (!owner) return <span className="text-xs italic">anonymous</span>
                          return (
                            <div className="min-w-0">
                              <p className="text-sm text-foreground truncate" title={owner.email ?? undefined}>
                                {owner.name}
                              </p>
                              {owner.email && (
                                <p className="text-xs text-muted-foreground truncate">{owner.email}</p>
                              )}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground whitespace-nowrap">
                        {formatDistanceToNow(new Date(doc.created_at), { addSuffix: true })}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground whitespace-nowrap">
                        {formatDistanceToNow(new Date(doc.updated_at), { addSuffix: true })}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/documents/${doc.id}`}
                            className="text-xs text-accent hover:underline"
                          >
                            Edit
                          </Link>
                          <Link
                            href={`/d/${doc.id}`}
                            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                          >
                            View
                          </Link>
                          <AdminDeleteDocButton
                            documentId={doc.id}
                            title={doc.title}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType
  label: string
  value: number
  sub?: string
}) {
  return (
    <div
      className="rounded-xl border bg-card p-5"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-center gap-2 mb-3">
        <Icon className="size-4 text-accent" />
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
      </div>
      <p className="font-serif text-3xl font-semibold tracking-tight text-foreground">
        {value.toLocaleString()}
      </p>
      {sub && <p className="text-xs text-muted-foreground mt-2">{sub}</p>}
    </div>
  )
}
