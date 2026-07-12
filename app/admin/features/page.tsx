import {
  FileText, Sparkles, Wand2, MessageSquare, Bot, Share2, Globe,
  Link2, Layers, Highlighter, Zap,
} from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getDocumentCreationStats,
  getAiUsageBreakdown,
  getCommentStats,
  getCollaborationStats,
} from '@/app/admin/_lib/admin-queries'
import { StatCard } from '@/components/admin/stat-card'

const FEATURE_LABELS: Record<string, string> = {
  generate: 'AI Generate',
  beautify: 'AI Beautify',
  chat: 'AI Chat',
  comment_ai: 'AI Comments',
}

const FEATURE_ICONS: Record<string, React.ElementType> = {
  generate: Sparkles,
  beautify: Wand2,
  chat: MessageSquare,
  comment_ai: Bot,
}

export default async function FeaturesPage() {
  const admin = createAdminClient()
  const [creation, aiUsage, comments, collab] = await Promise.all([
    getDocumentCreationStats(admin),
    getAiUsageBreakdown(admin),
    getCommentStats(admin),
    getCollaborationStats(admin),
  ])

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow mb-3">Feature analytics</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
          Features
        </h1>
        <p className="text-muted-foreground">
          Detailed breakdown of every feature by subtype — creation methods,
          AI usage, comments, collaboration, and publishing.
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Document Creation by Type                                           */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Document creation by type</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={FileText}
            label="Total documents"
            value={creation.total}
            sub={`+${creation.last7Total} this week · +${creation.last30Total} this month`}
          />
          <StatCard
            icon={FileText}
            label="Blank docs"
            value={creation.blank}
            sub={`+${creation.last7Blank} this week · +${creation.last30Blank} this month`}
          />
          <StatCard
            icon={Sparkles}
            label="AI generated"
            value={creation.aiGenerated}
            sub={`+${creation.last7Ai} this week · +${creation.last30Ai} this month`}
          />
          <StatCard
            icon={Layers}
            label="Imported"
            value={creation.imported}
            sub={`+${Math.max(0, creation.last7Total - creation.last7Blank - creation.last7Ai)} this week`}
          />
        </div>

        {/* Proportions bar */}
        {creation.total > 0 && (
          <div
            className="rounded-xl border bg-card p-5"
            style={{ borderColor: 'var(--border)' }}
          >
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">
              Creation mix (all time)
            </p>
            <div className="flex h-6 rounded-md overflow-hidden gap-0.5">
              {creation.blank > 0 && (
                <div
                  className="bg-muted-foreground/30 flex items-center justify-center"
                  style={{ width: `${(creation.blank / creation.total) * 100}%` }}
                  title={`Blank: ${creation.blank}`}
                >
                  <span className="text-[10px] font-medium text-foreground truncate px-1">
                    {Math.round((creation.blank / creation.total) * 100)}%
                  </span>
                </div>
              )}
              {creation.aiGenerated > 0 && (
                <div
                  className="bg-accent/70 flex items-center justify-center"
                  style={{ width: `${(creation.aiGenerated / creation.total) * 100}%` }}
                  title={`AI: ${creation.aiGenerated}`}
                >
                  <span className="text-[10px] font-medium text-foreground truncate px-1">
                    {Math.round((creation.aiGenerated / creation.total) * 100)}%
                  </span>
                </div>
              )}
              {creation.imported > 0 && (
                <div
                  className="bg-accent/30 flex items-center justify-center"
                  style={{ width: `${(creation.imported / creation.total) * 100}%` }}
                  title={`Imported: ${creation.imported}`}
                >
                  <span className="text-[10px] font-medium text-foreground truncate px-1">
                    {Math.round((creation.imported / creation.total) * 100)}%
                  </span>
                </div>
              )}
            </div>
            <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-muted-foreground/30" /> Blank
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-accent/70" /> AI Generated
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-accent/30" /> Imported
              </span>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* AI Feature Usage                                                    */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">AI feature usage</h2>

        {aiUsage.error ? (
          <div
            className="rounded-xl border bg-card p-5"
            style={{ borderColor: 'var(--destructive, var(--border))' }}
          >
            <p className="text-sm text-destructive">
              Could not load AI usage data: {aiUsage.error.message}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              {aiUsage.features.map((f) => {
                const Icon = FEATURE_ICONS[f.feature] ?? Zap
                return (
                  <StatCard
                    key={f.feature}
                    icon={Icon}
                    label={FEATURE_LABELS[f.feature] ?? f.feature}
                    value={f.total}
                    sub={`+${f.last7} this week · +${f.last30} this month · ${f.totalCredits.toLocaleString()} credits`}
                  />
                )
              })}
            </div>

            {/* Top AI users */}
            {aiUsage.topUsers.length > 0 && (
              <div
                className="rounded-xl border bg-card overflow-hidden"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="px-5 py-4 border-b flex items-center justify-between"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <h3 className="font-serif text-lg font-semibold">Top AI users by credits</h3>
                  <Zap className="size-4 text-muted-foreground" />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr
                        className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <th className="px-5 py-3 font-medium">#</th>
                        <th className="px-5 py-3 font-medium">User</th>
                        <th className="px-5 py-3 font-medium">Email</th>
                        <th className="px-5 py-3 font-medium text-right">Credits used</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aiUsage.topUsers.map((u, idx) => (
                        <tr
                          key={u.userId}
                          className={idx !== aiUsage.topUsers.length - 1 ? 'border-b' : ''}
                          style={{ borderColor: 'var(--border)' }}
                        >
                          <td className="px-5 py-3 text-muted-foreground">{idx + 1}</td>
                          <td className="px-5 py-3 font-medium text-foreground">{u.name}</td>
                          <td className="px-5 py-3 text-muted-foreground">{u.email ?? '—'}</td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-foreground">
                            {u.credits.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Comments & Collaboration                                            */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Comments &amp; collaboration</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={MessageSquare}
            label="Total comments"
            value={comments.total}
            sub={`+${comments.last7} this week · +${comments.last30} this month`}
          />
          <StatCard
            icon={MessageSquare}
            label="Human comments"
            value={comments.human}
            sub={`${comments.total > 0 ? Math.round((comments.human / comments.total) * 100) : 0}% of total`}
          />
          <StatCard
            icon={Bot}
            label="AI comments"
            value={comments.ai}
            sub={`${comments.total > 0 ? Math.round((comments.ai / comments.total) * 100) : 0}% of total`}
          />
          <StatCard
            icon={MessageSquare}
            label="Resolution rate"
            value={comments.resolutionRate}
            sub={`${comments.resolved}/${comments.rootComments} threads resolved`}
          />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon={Share2}
            label="Docs with collaborators"
            value={collab.docsWithCollaborators}
          />
          <StatCard
            icon={Share2}
            label="Docs shared"
            value={collab.docsShared}
            sub={`${collab.totalShares} total shares`}
          />
          <StatCard
            icon={Highlighter}
            label="Highlights"
            value={collab.totalHighlights}
          />
          <StatCard
            icon={Layers}
            label="Sites"
            value={collab.sitesCount}
          />
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Publishing & Visibility                                             */}
      {/* ------------------------------------------------------------------ */}
      <section>
        <h2 className="font-serif text-xl font-semibold mb-4">Publishing &amp; visibility</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={Globe}
            label="Published docs"
            value={collab.docsPublished}
          />
          <StatCard
            icon={Link2}
            label="Link-shared docs"
            value={collab.docsWithShareCode}
          />
        </div>

        {collab.visibilityBreakdown.length > 0 && (
          <div
            className="rounded-xl border bg-card overflow-hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <h3 className="font-serif text-lg font-semibold">Visibility breakdown</h3>
              <Globe className="size-4 text-muted-foreground" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr
                    className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <th className="px-5 py-3 font-medium">Visibility</th>
                    <th className="px-5 py-3 font-medium text-right">Count</th>
                    <th className="px-5 py-3 font-medium text-right">%</th>
                  </tr>
                </thead>
                <tbody>
                  {collab.visibilityBreakdown.map((v, idx) => {
                    const totalDocs = collab.visibilityBreakdown.reduce((s, x) => s + x.count, 0)
                    return (
                      <tr
                        key={v.visibility}
                        className={idx !== collab.visibilityBreakdown.length - 1 ? 'border-b' : ''}
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <td className="px-5 py-3 capitalize text-foreground">{v.visibility}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-semibold text-foreground">
                          {v.count.toLocaleString()}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">
                          {totalDocs > 0 ? Math.round((v.count / totalDocs) * 100) : 0}%
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
