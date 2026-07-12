import { FileText, Eye, Activity, Users, Calendar } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getCreationActivity,
  getViewershipActivity,
  getCombinedActivity,
} from '@/app/admin/_lib/admin-queries'
import { StatCard } from '@/components/admin/stat-card'

export default async function ActivityPage() {
  const admin = createAdminClient()
  const [creation, viewership, combined] = await Promise.all([
    getCreationActivity(admin),
    getViewershipActivity(admin),
    getCombinedActivity(admin),
  ])

  // Chart data — last 14 days reversed for display
  const creation14 = creation.dauSeries.slice(0, 14).reverse()
  const creation14Max = Math.max(...creation14.map((d) => d.creators), 1)
  const viewer14 = viewership.dauSeries.slice(0, 14).reverse()
  const viewer14Max = Math.max(...viewer14.map((d) => d.viewers), 1)

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow mb-3">Activity analytics</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
          DAU / WAU / MAU
        </h1>
        <p className="text-muted-foreground">
          Daily, weekly, and monthly active users for document creation and
          unique viewership. Viewership counts only authenticated users who
          viewed document pages.
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Document Creation Activity                                          */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Document creation</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={FileText}
            label="DAU (creators today)"
            value={creation.dauToday}
          />
          <StatCard
            icon={FileText}
            label="WAU (creators 7d)"
            value={creation.wauThisWeek}
          />
          <StatCard
            icon={FileText}
            label="MAU (creators 30d)"
            value={creation.mauThisMonth}
          />
        </div>

        {/* Sparkline chart */}
        <div
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h3 className="font-serif text-lg font-semibold">Daily creators · last 14 days</h3>
            <Activity className="size-4 text-muted-foreground" />
          </div>
          <div className="px-5 py-4">
            <div className="flex items-end gap-1 h-24">
              {creation14.map((d) => {
                const pct = (d.creators / creation14Max) * 100
                return (
                  <div
                    key={d.date}
                    className="flex h-full flex-1 flex-col items-center justify-end"
                    title={`${d.date}: ${d.creators} creators, ${d.docsCreated} docs`}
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
              {creation14.map((d) => (
                <div key={d.date} className="flex-1 text-center">
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(d.date + 'T00:00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Unique Viewership Activity                                          */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Unique viewership</h2>

        {viewership.error ? (
          <div
            className="rounded-xl border bg-card p-5"
            style={{ borderColor: 'var(--destructive, var(--border))' }}
          >
            <p className="text-sm text-destructive">
              Could not load viewership data: {viewership.error.message}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <StatCard
                icon={Eye}
                label="DAU (viewers today)"
                value={viewership.dauToday}
              />
              <StatCard
                icon={Eye}
                label="WAU (viewers 7d)"
                value={viewership.wauThisWeek}
              />
              <StatCard
                icon={Eye}
                label="MAU (viewers 30d)"
                value={viewership.mauThisMonth}
              />
              <StatCard
                icon={Users}
                label="All-time unique viewers"
                value={viewership.totalUniqueViewers}
              />
            </div>

            {/* Sparkline chart */}
            <div
              className="rounded-xl border bg-card overflow-hidden"
              style={{ borderColor: 'var(--border)' }}
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between"
                style={{ borderColor: 'var(--border)' }}
              >
                <h3 className="font-serif text-lg font-semibold">Daily unique viewers · last 14 days</h3>
                <Eye className="size-4 text-muted-foreground" />
              </div>
              <div className="px-5 py-4">
                <div className="flex items-end gap-1 h-24">
                  {viewer14.map((d) => {
                    const pct = (d.viewers / viewer14Max) * 100
                    return (
                      <div
                        key={d.date}
                        className="flex h-full flex-1 flex-col items-center justify-end"
                        title={`${d.date}: ${d.viewers} unique viewers, ${d.docsViewed} docs viewed`}
                      >
                        <div
                          className="w-full rounded-sm bg-accent/40 hover:bg-accent/70 transition-colors min-h-[2px]"
                          style={{ height: `${Math.max(pct, 2)}%` }}
                        />
                      </div>
                    )
                  })}
                </div>
                <div className="flex gap-1 mt-1">
                  {viewer14.map((d) => (
                    <div key={d.date} className="flex-1 text-center">
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(d.date + 'T00:00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Combined Activity Table                                             */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Combined daily activity</h2>
        <div
          className="rounded-xl border bg-card overflow-hidden"
          style={{ borderColor: 'var(--border)' }}
        >
          <div
            className="px-5 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <h3 className="font-serif text-lg font-semibold">Last 30 days</h3>
            <Calendar className="size-4 text-muted-foreground" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr
                  className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium text-right">Creators</th>
                  <th className="px-4 py-3 font-medium text-right">Viewers</th>
                  <th className="px-4 py-3 font-medium text-right">Docs Created</th>
                  <th className="px-4 py-3 font-medium text-right">Docs Viewed</th>
                  <th className="px-4 py-3 font-medium text-right">Comments</th>
                  <th className="px-4 py-3 font-medium text-right">AI Uses</th>
                </tr>
              </thead>
              <tbody>
                {combined.map((row, idx) => (
                  <tr
                    key={row.date}
                    className={idx !== combined.length - 1 ? 'border-b' : ''}
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <td className="px-4 py-2.5 text-foreground whitespace-nowrap">
                      {new Date(row.date + 'T00:00:00').toLocaleDateString('en', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                      {row.creators}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                      {row.viewers}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {row.docsCreated}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {row.docsViewed}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {row.comments}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {row.aiUses}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
