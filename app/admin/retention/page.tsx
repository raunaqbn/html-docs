import { Users, TrendingDown, BarChart3 } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getFeatureFunnel,
  getRetentionCohorts,
  getDropoffAnalysis,
} from '@/app/admin/_lib/admin-queries'

export default async function RetentionPage() {
  const admin = createAdminClient()
  const [funnel, cohorts, dropoff] = await Promise.all([
    getFeatureFunnel(admin),
    getRetentionCohorts(admin),
    getDropoffAnalysis(admin),
  ])

  const funnelMax = funnel.length > 0 ? funnel[0].count : 1

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow mb-3">Retention analytics</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
          Retention &amp; Drop-off
        </h1>
        <p className="text-muted-foreground">
          Understand when users drop off — from signup through their first
          document, first AI use, sharing, and repeat visits.
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Lifecycle Funnel                                                    */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">User lifecycle funnel</h2>
        {funnel.length === 0 ? (
          <p className="text-sm text-muted-foreground">No users yet.</p>
        ) : (
          <div
            className="rounded-xl border bg-card p-5 space-y-3"
            style={{ borderColor: 'var(--border)' }}
          >
            {funnel.map((stage, idx) => (
              <div key={stage.label}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-foreground">
                    {stage.label}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums font-semibold text-foreground">
                      {stage.count.toLocaleString()}
                    </span>
                    <span className="text-xs text-muted-foreground w-12 text-right">
                      {stage.pct}%
                    </span>
                    {idx > 0 && (
                      <span
                        className={
                          'text-xs w-16 text-right font-medium ' +
                          (stage.conversionFromPrev >= 50
                            ? 'text-green-600 dark:text-green-400'
                            : stage.conversionFromPrev >= 25
                            ? 'text-yellow-600 dark:text-yellow-400'
                            : 'text-red-600 dark:text-red-400')
                        }
                      >
                        {stage.conversionFromPrev}% conv
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-5 rounded-md bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-md bg-accent/70 transition-all"
                    style={{ width: `${Math.max((stage.count / funnelMax) * 100, 1)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Cohort Retention Table                                              */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Weekly cohort retention</h2>
        {cohorts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not enough data yet.</p>
        ) : (
          <div
            className="rounded-xl border bg-card overflow-hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <h3 className="font-serif text-lg font-semibold">
                Retention by signup week (% active)
              </h3>
              <BarChart3 className="size-4 text-muted-foreground" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr
                    className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <th className="px-4 py-3 font-medium sticky left-0 bg-card">Cohort</th>
                    <th className="px-3 py-3 font-medium text-center">Size</th>
                    {Array.from({ length: 12 }, (_, i) => (
                      <th key={i} className="px-3 py-3 font-medium text-center">
                        W{i}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cohorts.map((cohort, idx) => (
                    <tr
                      key={cohort.label}
                      className={idx !== cohorts.length - 1 ? 'border-b' : ''}
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground whitespace-nowrap sticky left-0 bg-card">
                        {cohort.label}
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs tabular-nums text-muted-foreground">
                        {cohort.size}
                      </td>
                      {Array.from({ length: 12 }, (_, w) => {
                        const pct = cohort.weeks[w]
                        if (pct === undefined) {
                          return (
                            <td key={w} className="px-3 py-2.5 text-center text-xs text-muted-foreground/30">
                              —
                            </td>
                          )
                        }
                        // Color code: green → yellow → red
                        const bg =
                          pct >= 50
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                            : pct >= 25
                            ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300'
                            : pct > 0
                            ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
                            : 'text-muted-foreground/50'
                        return (
                          <td
                            key={w}
                            className={`px-3 py-2.5 text-center text-xs tabular-nums font-medium ${bg}`}
                          >
                            {pct}%
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Drop-off Analysis                                                   */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Drop-off analysis</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Users inactive for 14+ days, grouped by time since last activity.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          <div
            className="rounded-xl border bg-card p-5"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 mb-3">
              <TrendingDown className="size-4 text-accent" />
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Inactive users
              </p>
            </div>
            <p className="font-serif text-3xl font-semibold tracking-tight text-foreground">
              {dropoff.totalInactive.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-2">
              No activity in the last 14 days
            </p>
          </div>
        </div>

        {dropoff.byTime.length > 0 && (
          <div
            className="rounded-xl border bg-card overflow-hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <h3 className="font-serif text-lg font-semibold">Time since last activity</h3>
              <Users className="size-4 text-muted-foreground" />
            </div>
            <div className="p-5 space-y-3">
              {dropoff.byTime.map((bucket) => {
                const pct = dropoff.totalInactive > 0
                  ? Math.round((bucket.count / dropoff.totalInactive) * 100)
                  : 0
                return (
                  <div key={bucket.label}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm text-foreground">{bucket.label}</span>
                      <span className="text-sm tabular-nums font-semibold text-foreground">
                        {bucket.count.toLocaleString()}
                        <span className="text-xs text-muted-foreground ml-1">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-3 rounded-md bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-md bg-accent/50"
                        style={{ width: `${Math.max(pct, 1)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
