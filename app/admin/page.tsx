import { ExternalLink, Eye, UserCheck, Users, FileText, MessageSquare, Lightbulb, Activity, TrendingUp, Trophy } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOverviewStats } from '@/app/admin/_lib/admin-queries'
import { StatCard } from '@/components/admin/stat-card'

export default async function AdminOverviewPage() {
  const admin = createAdminClient()
  const stats = await getOverviewStats(admin)
  const dau14 = stats.dauSeries.slice(0, 14).reverse()
  const dau14Max = Math.max(...dau14.map((d) => d.visitors), 1)

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow mb-3">Internal · last 7 days</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
          Dashboard
        </h1>
        <p className="text-muted-foreground">
          Snapshot of every document, user, comment, and page view in the
          system. Cross-check with{' '}
          <a
            href="https://vercel.com/raunaqbns-projects/v0-collaborative-html-editor/analytics"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline inline-flex items-center gap-1"
          >
            Vercel Analytics
            <ExternalLink className="size-3.5" />
          </a>{' '}
          for bot-filtered numbers.
        </p>
      </div>

      {/* Error banner for missing page_views table */}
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
            the table doesn&apos;t exist yet. Run the migration in your Supabase SQL editor.
          </p>
        </div>
      )}

      {/* Audience stat cards */}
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

      {/* DAU sparkline — last 14 days */}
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

      {/* Recent signups + Top users */}
      <section className="grid lg:grid-cols-2 gap-6">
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

        {/* Top users by documents created */}
        <div
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-lg font-semibold">Top users by docs created</h2>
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
        </div>
      </section>
    </div>
  )
}
