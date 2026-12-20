import {
  ArrowUpRight,
  Check,
  CircleAlert,
  CircleDashed,
  Clock3,
  ExternalLink,
  GitPullRequest,
  Link2,
  Mail,
  Radar,
  Target,
} from 'lucide-react'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { notFound } from 'next/navigation'
import { isAdmin } from '@/lib/auth/admin'
import { createClient } from '@/lib/supabase/server'

type Placement = {
  destination: string
  url: string
  target: string
  status: string
  type: string
  verified_at?: string
  submitted_at?: string
  next_action?: string
}

type Prospect = {
  name: string
  url: string
  channel: string
  priority: number
  status: string
  target: string
  notes?: string
}

type Outreach = {
  recipient: string
  organization: string
  channel: string
  subject: string
  status: string
  sent_at?: string
  follow_up_on?: string | null
  target: string
}

type CampaignData = {
  campaign: {
    name: string
    started_at: string
    domain: string
    target_referring_domains?: number
  }
  placements: Placement[]
  prospects: Prospect[]
  outreach?: Outreach[]
  last_run: {
    at: string
    summary: string
  }
  automation: {
    status: string
    schedule: string
    notification_policy: string
  }
}

// The outreach ledger contains personal contact details. Provision it privately.
async function readCampaign(): Promise<CampaignData | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!isAdmin(user)) notFound()

  try {
    const file = path.join(process.cwd(), 'marketing/backlinks/campaign.json')
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

const VERIFIED_STATUSES = new Set(['live', 'merged'])
const ACTIVE_STATUSES = new Set([
  'open',
  'pending-glama',
  'awaiting-glama-indexing',
  'submitted',
  'fork-branch-live',
])
const READY_STATUSES = new Set([
  'ready',
  'ready-needs-browser-confirmation',
  'qualify-author',
])
const ACTIONABLE_PROSPECT_STATUSES = new Set([
  ...READY_STATUSES,
  'research',
])

function label(value: string) {
  return value.replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function shortTarget(url: string) {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname === '/' ? '' : parsed.pathname}`
  } catch {
    return url
  }
}

function formatRunAt(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date)
}

function statusStyle(status: string) {
  if (VERIFIED_STATUSES.has(status)) {
    return {
      icon: Check,
      className:
        'bg-[var(--callout-green-bg)] text-[var(--callout-green)] border-[color:var(--callout-green)]/20',
    }
  }
  if (ACTIVE_STATUSES.has(status)) {
    return {
      icon: Clock3,
      className:
        'bg-[var(--callout-blue-bg)] text-[var(--callout-blue)] border-[color:var(--callout-blue)]/20',
    }
  }
  if (status.includes('blocked') || status.includes('failed') || status === 'bounced') {
    return {
      icon: CircleAlert,
      className:
        'bg-[var(--callout-red-bg)] text-[var(--callout-red)] border-[color:var(--callout-red)]/20',
    }
  }
  return {
    icon: CircleDashed,
    className:
      'bg-[var(--callout-amber-bg)] text-[var(--callout-amber)] border-[color:var(--callout-amber)]/20',
  }
}

function isTerminalStatus(status: string) {
  return (
    status === 'stale' ||
    status === 'bounced' ||
    status.includes('blocked') ||
    status.includes('failed')
  )
}

function StatusBadge({ status }: { status: string }) {
  const style = statusStyle(status)
  const Icon = style.icon
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${style.className}`}
    >
      <Icon className="size-3" aria-hidden="true" />
      {label(status)}
    </span>
  )
}

export default async function AdminBacklinksPage() {
  const data = await readCampaign()
  if (!data) {
    return <p>No campaign configured. Add a private marketing/backlinks/campaign.json to this deployment.</p>
  }
  const placements = data.placements
  const prospects = data.prospects
  const outreach = data.outreach ?? []
  const verified = placements.filter((item) => VERIFIED_STATUSES.has(item.status))
  const active = placements.filter((item) => ACTIVE_STATUSES.has(item.status))
  const verifiedDomains = new Set(verified.map((item) => hostname(item.url))).size
  const targetDomains = data.campaign.target_referring_domains ?? 30
  const progress = Math.min((verifiedDomains / targetDomains) * 100, 100)
  const actionQueue = [
    ...placements
      .filter(
        (item) =>
          item.next_action &&
          !VERIFIED_STATUSES.has(item.status) &&
          !isTerminalStatus(item.status),
      )
      .map((item) => ({
        name: item.destination,
        href: item.url,
        detail: item.next_action as string,
        status: item.status,
        priority: item.status === 'awaiting-glama-indexing' ? 0 : 1,
      })),
    ...prospects
      .filter((item) => ACTIONABLE_PROSPECT_STATUSES.has(item.status))
      .map((item) => ({
        name: item.name,
        href: item.url,
        detail: item.notes ?? `Qualify and submit to this ${label(item.channel).toLowerCase()}.`,
        status: item.status,
        priority: item.priority + 1,
      })),
  ]
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 7)

  const channels = Array.from(new Set(prospects.map((item) => item.channel)))
    .map((channel) => ({
      channel,
      total: prospects.filter((item) => item.channel === channel).length,
      ready: prospects.filter(
        (item) => item.channel === channel && READY_STATUSES.has(item.status),
      ).length,
    }))
    .sort((a, b) => b.total - a.total)

  return (
    <div className="space-y-10">
      <span
        aria-hidden="true"
        className="hidden"
        dangerouslySetInnerHTML={{
          __html:
            '<!-- THESIS: Outreach is an editorial deal desk, not a decorative analytics grid. OWN-WORLD: Warm paper, ink rules, citron decisions, compact status stamps. STORY: Verify wins, clear blockers, then advance the next credible placement. FIRST VIEWPORT: Campaign title and live automation sit above one ruled acquisition track and an asymmetric action queue. FORM: Ranked structure five, staged as a priority ledger; seed fc5af4be. -->',
        }}
      />

      <header className="flex flex-col gap-5 border-b border-foreground/15 pb-7 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <p className="eyebrow mb-3">Acquisition desk</p>
          <h1 className="font-serif text-3xl font-semibold leading-[1.1] tracking-[-0.02em] md:text-4xl">
            Backlink outreach
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Editorial placements, directory submissions, and outreach for{' '}
            <a
              className="font-medium text-foreground underline decoration-citron-mark decoration-2 underline-offset-4 hover:bg-citron-wash"
              href={data.campaign.domain}
              target="_blank"
              rel="noreferrer"
            >
              {hostname(data.campaign.domain)}
            </a>
            . Every number below comes from the campaign ledger.
          </p>
        </div>
        <div className="flex items-center gap-3 self-start rounded-lg bg-muted px-4 py-3 md:self-auto">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--callout-green)] opacity-50 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-[var(--callout-green)]" />
          </span>
          <div>
            <p className="text-sm font-semibold">{label(data.automation.status)}</p>
            <p className="text-xs text-muted-foreground">{data.automation.schedule}</p>
          </div>
        </div>
      </header>

      <section
        aria-labelledby="campaign-progress"
        className="overflow-hidden rounded-xl border border-foreground/10 bg-card"
      >
        <div className="grid gap-0 lg:grid-cols-[1.45fr_1fr]">
          <div className="border-b border-foreground/10 p-6 lg:border-b-0 lg:border-r">
            <div className="mb-8 flex items-center justify-between gap-4">
              <div>
                <p id="campaign-progress" className="text-sm font-semibold">
                  Referring-domain target
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Verified domains only; open submissions are not counted as wins.
                </p>
              </div>
              <p className="font-serif text-3xl font-semibold tabular-nums">
                {verifiedDomains}
                <span className="text-lg text-muted-foreground"> / {targetDomains}</span>
              </p>
            </div>
            <div
              className="relative h-3 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={targetDomains}
              aria-valuenow={verifiedDomains}
              aria-label={`${verifiedDomains} of ${targetDomains} referring domains`}
            >
              <div
                className="h-full min-w-1 rounded-full bg-citron-mark transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between text-xs text-muted-foreground">
              <span>Campaign started {data.campaign.started_at}</span>
              <span>{Math.max(targetDomains - verifiedDomains, 0)} domains to target</span>
            </div>
          </div>

          <dl className="grid grid-cols-2 divide-x divide-y divide-foreground/10">
            <div className="p-5">
              <dt className="text-xs text-muted-foreground">Verified links</dt>
              <dd className="mt-2 font-serif text-3xl font-semibold tabular-nums">
                {verified.length}
              </dd>
            </div>
            <div className="p-5">
              <dt className="text-xs text-muted-foreground">Active submissions</dt>
              <dd className="mt-2 font-serif text-3xl font-semibold tabular-nums">
                {active.length}
              </dd>
            </div>
            <div className="p-5">
              <dt className="text-xs text-muted-foreground">Outreach sent</dt>
              <dd className="mt-2 font-serif text-3xl font-semibold tabular-nums">
                {outreach.filter((item) => item.status === 'sent').length}
              </dd>
            </div>
            <div className="p-5">
              <dt className="text-xs text-muted-foreground">Qualified queue</dt>
              <dd className="mt-2 font-serif text-3xl font-semibold tabular-nums">
                {prospects.filter((item) => READY_STATUSES.has(item.status)).length}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.45fr_0.85fr]">
        <div className="overflow-hidden rounded-xl border border-foreground/10 bg-card">
          <div className="flex items-center justify-between border-b border-foreground/10 px-5 py-4">
            <div>
              <h2 className="font-serif text-xl font-semibold">Next actions</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Highest-leverage work, sorted by dependency and priority.
              </p>
            </div>
            <Target className="size-5 text-muted-foreground" aria-hidden="true" />
          </div>
          {actionQueue.length === 0 ? (
            <div className="p-8 text-center">
              <Check className="mx-auto size-6 text-[var(--callout-green)]" />
              <p className="mt-3 text-sm font-medium">The action queue is clear.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                The next automation run will qualify a fresh prospect.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-foreground/10">
              {actionQueue.map((item, index) => (
                <li key={`${item.name}-${item.href}`} className="group flex gap-4 px-5 py-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
                      >
                        {item.name}
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </a>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-2 text-sm leading-5 text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <aside className="space-y-6">
          <div className="rounded-xl bg-foreground p-5 text-background">
            <div className="flex items-center gap-2">
              <Radar className="size-4 text-citron-mark" aria-hidden="true" />
              <h2 className="text-sm font-semibold">Latest campaign run</h2>
            </div>
            <p className="mt-5 font-serif text-2xl font-semibold">
              {formatRunAt(data.last_run.at)}
            </p>
            <p className="mt-3 text-sm leading-6 text-background/70">
              {data.last_run.summary}
            </p>
            <p className="mt-5 border-t border-background/15 pt-4 text-xs text-background/55">
              Notifications: {data.automation.notification_policy}
            </p>
          </div>

          <div className="rounded-xl border border-foreground/10 bg-card p-5">
            <h2 className="font-serif text-lg font-semibold">Prospect mix</h2>
            <div className="mt-5 space-y-4">
              {channels.map((entry) => (
                <div key={entry.channel}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium">{label(entry.channel)}</span>
                    <span className="text-muted-foreground">
                      {entry.ready} ready · {entry.total} total
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-foreground"
                      style={{
                        width: `${Math.max((entry.total / prospects.length) * 100, 4)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </section>

      <section aria-labelledby="placement-ledger">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 id="placement-ledger" className="font-serif text-2xl font-semibold">
              Placement ledger
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Verified backlinks and submissions awaiting an editorial decision.
            </p>
          </div>
          <span className="hidden text-xs text-muted-foreground sm:block">
            {placements.length} records
          </span>
        </div>
        <div className="overflow-hidden rounded-xl border border-foreground/10 bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-muted/65 text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-medium">Destination</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Link target</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-foreground/10">
                {placements.map((placement) => (
                  <tr key={`${placement.destination}-${placement.url}`} className="hover:bg-muted/45">
                    <td className="px-5 py-4">
                      <a
                        href={placement.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                      >
                        {placement.destination}
                        <ExternalLink className="size-3.5 text-muted-foreground" />
                      </a>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={placement.status} />
                    </td>
                    <td className="max-w-[260px] px-4 py-4">
                      <a
                        href={placement.target}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                        title={placement.target}
                      >
                        {shortTarget(placement.target)}
                      </a>
                    </td>
                    <td className="px-4 py-4 text-xs text-muted-foreground">
                      {label(placement.type)}
                    </td>
                    <td className="px-5 py-4 text-right text-xs tabular-nums text-muted-foreground">
                      {placement.verified_at ?? placement.submitted_at ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="mb-4 flex items-center gap-2">
            <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold">Editorial outreach</h2>
          </div>
          <div className="overflow-hidden rounded-xl border border-foreground/10 bg-card">
            {outreach.length === 0 ? (
              <div className="p-8">
                <p className="text-sm font-medium">No editorial emails logged yet.</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Sent messages and follow-up dates will appear here after the
                  first outreach run.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-foreground/10">
                {outreach
                  .slice()
                  .reverse()
                  .slice(0, 8)
                  .map((item) => (
                    <li key={`${item.recipient}-${item.subject}`} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{item.organization}</p>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {item.subject}
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>{item.recipient}</span>
                        {item.sent_at && <span>Sent {item.sent_at}</span>}
                        {item.follow_up_on && <span>Follow up {item.follow_up_on}</span>}
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>

        <div>
          <div className="mb-4 flex items-center gap-2">
            <GitPullRequest className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold">Actionable prospects</h2>
          </div>
          <div className="overflow-hidden rounded-xl border border-foreground/10 bg-card">
            <ul className="divide-y divide-foreground/10">
              {prospects
                .filter((prospect) => ACTIONABLE_PROSPECT_STATUSES.has(prospect.status))
                .slice()
                .sort((a, b) => a.priority - b.priority)
                .slice(0, 8)
                .map((prospect) => (
                  <li key={prospect.url} className="flex items-start gap-4 px-5 py-4">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold">
                      P{prospect.priority}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={prospect.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
                        >
                          {prospect.name}
                          <ExternalLink className="size-3.5 text-muted-foreground" />
                        </a>
                        <StatusBadge status={prospect.status} />
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {label(prospect.channel)} · {shortTarget(prospect.target)}
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-3 border-t border-foreground/15 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-center gap-2">
          <Link2 className="size-3.5" aria-hidden="true" />
          Source: marketing/backlinks/campaign.json
        </p>
        <a
          href="https://www.html-docs.com/agents"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
        >
          Open the agent landing page
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </footer>
    </div>
  )
}
