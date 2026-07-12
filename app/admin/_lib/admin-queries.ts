/**
 * Shared data-loading functions for the admin dashboard.
 *
 * Each function takes the admin Supabase client and returns typed data.
 * Server-only — never import from a 'use client' module.
 */

import type { createAdminClient } from '@/lib/supabase/admin'

type AdminClient = ReturnType<typeof createAdminClient>

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const SEVEN_DAYS_AGO = () =>
  new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
export const THIRTY_DAYS_AGO = () =>
  new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
const FOURTEEN_DAYS_AGO = () =>
  new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UserSummary {
  id: string
  display_name: string | null
  email: string | null
}

export interface TopUser {
  user: UserSummary | null
  docCount: number
}

interface PageViewRow {
  path: string
  visitor_id: string
  user_id: string | null
  created_at: string
}

export interface DauEntry {
  date: string
  visitors: number
  users: number
}

/** Error from a Supabase query — may include a Postgres code. */
export type QueryError = { message: string; code?: string } | null

// ---------------------------------------------------------------------------
// Overview queries (Tab 1)
// ---------------------------------------------------------------------------

export interface OverviewStats {
  docsTotal: number
  usersTotal: number
  commentsTotal: number
  suggestionsTotal: number
  docsLast7: number
  docsLast30: number
  usersLast7: number
  commentsLast7: number
  recentUsers: { id: string; email: string | null; display_name: string | null; created_at: string }[]
  topUsers: TopUser[]
  usersById: Record<string, UserSummary>
  // page views
  pageViewsError: QueryError
  viewsTotal: number
  viewsLast7: number
  viewsLast30: number
  uniqueVisitorsLast7: number
  topPages: { path: string; count: number }[]
  dauSeries: DauEntry[]
  dauToday: number
  dauUsersToday: number
  mauVisitors: number
  mauUsers: number
}

export async function getOverviewStats(admin: AdminClient): Promise<OverviewStats> {
  const [
    docsTotal,
    usersTotal,
    commentsTotal,
    suggestionsTotal,
    docsLast7,
    docsLast30,
    usersLast7,
    commentsLast7,
    recentUsersRes,
  ] = await Promise.all([
    admin.from('documents').select('*', { count: 'exact', head: true }),
    admin.from('users').select('*', { count: 'exact', head: true }),
    admin.from('document_comments').select('*', { count: 'exact', head: true }),
    admin.from('document_suggestions').select('*', { count: 'exact', head: true }),
    admin.from('documents').select('*', { count: 'exact', head: true }).gte('created_at', SEVEN_DAYS_AGO()),
    admin.from('documents').select('*', { count: 'exact', head: true }).gte('created_at', THIRTY_DAYS_AGO()),
    admin.from('users').select('*', { count: 'exact', head: true }).gte('created_at', SEVEN_DAYS_AGO()),
    admin.from('document_comments').select('*', { count: 'exact', head: true }).gte('created_at', SEVEN_DAYS_AGO()),
    admin.from('users').select('id, email, display_name, created_at').order('created_at', { ascending: false }).limit(10),
  ])

  // Top users by doc count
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

  const allOwnerIds = topOwnerIds.map(([id]) => id)
  let usersById: Record<string, UserSummary> = {}
  if (allOwnerIds.length > 0) {
    const { data: ownerRows } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', allOwnerIds)
    usersById = (ownerRows ?? []).reduce<Record<string, UserSummary>>((acc, u) => {
      acc[u.id] = u as UserSummary
      return acc
    }, {})
  }
  const topUsers: TopUser[] = topOwnerIds.map(([id, docCount]) => ({
    user: usersById[id] ?? null,
    docCount,
  }))

  // Page views
  const [viewsTotalRes, viewsLast7Res, viewsLast30Res, viewsRowsRes] = await Promise.all([
    admin.from('page_views').select('*', { count: 'exact', head: true }),
    admin.from('page_views').select('*', { count: 'exact', head: true }).gte('created_at', SEVEN_DAYS_AGO()),
    admin.from('page_views').select('*', { count: 'exact', head: true }).gte('created_at', THIRTY_DAYS_AGO()),
    admin.from('page_views').select('path, visitor_id, user_id, created_at').gte('created_at', THIRTY_DAYS_AGO()).limit(50_000),
  ])

  const pageViewsError = viewsTotalRes.error ?? viewsLast7Res.error ?? viewsLast30Res.error ?? viewsRowsRes.error ?? null
  const rows30d = (viewsRowsRes.data ?? []) as PageViewRow[]
  const rows7d = rows30d.filter((r) => r.created_at >= SEVEN_DAYS_AGO())
  const uniqueVisitorsLast7 = new Set(rows7d.map((r) => r.visitor_id)).size

  const pageCounts = new Map<string, number>()
  for (const row of rows7d) {
    pageCounts.set(row.path, (pageCounts.get(row.path) ?? 0) + 1)
  }
  const topPages = Array.from(pageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([path, count]) => ({ path, count }))

  // DAU series
  const today = new Date()
  const dauMap = new Map<string, Set<string>>()
  const dauAuthMap = new Map<string, Set<string>>()
  for (const row of rows30d) {
    const day = row.created_at.slice(0, 10)
    if (!dauMap.has(day)) dauMap.set(day, new Set())
    dauMap.get(day)!.add(row.visitor_id)
    if (row.user_id) {
      if (!dauAuthMap.has(day)) dauAuthMap.set(day, new Set())
      dauAuthMap.get(day)!.add(row.user_id)
    }
  }
  const dauSeries: DauEntry[] = []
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
  const mauVisitors = new Set(rows30d.map((r) => r.visitor_id)).size
  const mauUsers = new Set(rows30d.filter((r) => r.user_id).map((r) => r.user_id)).size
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
    recentUsers: (recentUsersRes.data ?? []) as OverviewStats['recentUsers'],
    topUsers,
    usersById,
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

// ---------------------------------------------------------------------------
// Feature Analytics queries (Tab 2)
// ---------------------------------------------------------------------------

export interface DocumentCreationStats {
  total: number
  blank: number
  aiGenerated: number
  imported: number
  last7Total: number
  last30Total: number
  last7Blank: number
  last7Ai: number
  last30Blank: number
  last30Ai: number
}

export async function getDocumentCreationStats(admin: AdminClient): Promise<DocumentCreationStats> {
  const [allDocsRes, blankDocsRes, aiEventsRes, last7Res, last30Res, last7BlankRes, last30BlankRes] =
    await Promise.all([
      admin.from('documents').select('*', { count: 'exact', head: true }),
      admin.from('documents').select('*', { count: 'exact', head: true }).eq('is_blank', true),
      admin.from('ai_usage_events').select('document_id').eq('feature', 'generate').not('document_id', 'is', null).limit(50_000),
      admin.from('documents').select('*', { count: 'exact', head: true }).gte('created_at', SEVEN_DAYS_AGO()),
      admin.from('documents').select('*', { count: 'exact', head: true }).gte('created_at', THIRTY_DAYS_AGO()),
      admin.from('documents').select('*', { count: 'exact', head: true }).eq('is_blank', true).gte('created_at', SEVEN_DAYS_AGO()),
      admin.from('documents').select('*', { count: 'exact', head: true }).eq('is_blank', true).gte('created_at', THIRTY_DAYS_AGO()),
    ])

  const aiDocIds = new Set((aiEventsRes.data ?? []).map((r: { document_id: string }) => r.document_id))
  const total = allDocsRes.count ?? 0
  const blank = blankDocsRes.count ?? 0
  const aiGenerated = aiDocIds.size

  // For 7d/30d AI counts, fetch recent ai_usage_events
  const [ai7Res, ai30Res] = await Promise.all([
    admin.from('ai_usage_events').select('document_id').eq('feature', 'generate').not('document_id', 'is', null).gte('created_at', SEVEN_DAYS_AGO()).limit(50_000),
    admin.from('ai_usage_events').select('document_id').eq('feature', 'generate').not('document_id', 'is', null).gte('created_at', THIRTY_DAYS_AGO()).limit(50_000),
  ])

  return {
    total,
    blank,
    aiGenerated,
    imported: Math.max(0, total - blank - aiGenerated),
    last7Total: last7Res.count ?? 0,
    last30Total: last30Res.count ?? 0,
    last7Blank: last7BlankRes.count ?? 0,
    last7Ai: new Set((ai7Res.data ?? []).map((r: { document_id: string }) => r.document_id)).size,
    last30Blank: last30BlankRes.count ?? 0,
    last30Ai: new Set((ai30Res.data ?? []).map((r: { document_id: string }) => r.document_id)).size,
  }
}

export interface AiFeatureUsage {
  feature: string
  total: number
  last7: number
  last30: number
  totalCredits: number
}

export interface AiUsageBreakdown {
  features: AiFeatureUsage[]
  topUsers: { userId: string; name: string; email: string | null; credits: number }[]
  error: QueryError
}

export async function getAiUsageBreakdown(admin: AdminClient): Promise<AiUsageBreakdown> {
  const { data: allEvents, error } = await admin
    .from('ai_usage_events')
    .select('user_id, feature, credits, created_at')
    .limit(50_000)

  if (error) return { features: [], topUsers: [], error }

  const rows = allEvents ?? []
  const featureMap = new Map<string, { total: number; last7: number; last30: number; totalCredits: number }>()
  const userCredits = new Map<string, number>()
  const sevenAgo = SEVEN_DAYS_AGO()
  const thirtyAgo = THIRTY_DAYS_AGO()

  for (const row of rows) {
    const f = row.feature as string
    if (!featureMap.has(f)) featureMap.set(f, { total: 0, last7: 0, last30: 0, totalCredits: 0 })
    const entry = featureMap.get(f)!
    entry.total++
    entry.totalCredits += Number(row.credits) || 0
    if (row.created_at >= sevenAgo) entry.last7++
    if (row.created_at >= thirtyAgo) entry.last30++

    if (row.user_id) {
      userCredits.set(row.user_id, (userCredits.get(row.user_id) ?? 0) + (Number(row.credits) || 0))
    }
  }

  const features: AiFeatureUsage[] = Array.from(featureMap.entries())
    .map(([feature, stats]) => ({ feature, ...stats }))
    .sort((a, b) => b.total - a.total)

  // Resolve top 10 AI users
  const topUserIds = Array.from(userCredits.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)

  let topUsers: AiUsageBreakdown['topUsers'] = []
  if (topUserIds.length > 0) {
    const { data: userRows } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', topUserIds.map(([id]) => id))
    const byId = (userRows ?? []).reduce<Record<string, UserSummary>>((acc, u) => {
      acc[u.id] = u as UserSummary
      return acc
    }, {})
    topUsers = topUserIds.map(([id, credits]) => ({
      userId: id,
      name: byId[id]?.display_name || byId[id]?.email?.split('@')[0] || id.slice(0, 8),
      email: byId[id]?.email ?? null,
      credits,
    }))
  }

  return { features, topUsers, error: null }
}

export interface CommentStats {
  total: number
  last7: number
  last30: number
  human: number
  ai: number
  rootComments: number
  resolved: number
  resolutionRate: number
}

export async function getCommentStats(admin: AdminClient): Promise<CommentStats> {
  const { data: comments } = await admin
    .from('document_comments')
    .select('parent_id, author_type, resolved, created_at')
    .limit(50_000)

  const rows = comments ?? []
  const sevenAgo = SEVEN_DAYS_AGO()
  const thirtyAgo = THIRTY_DAYS_AGO()
  let total = 0, last7 = 0, last30 = 0, human = 0, ai = 0, rootComments = 0, resolved = 0

  for (const r of rows) {
    total++
    if (r.created_at >= sevenAgo) last7++
    if (r.created_at >= thirtyAgo) last30++
    if (r.author_type === 'agent') ai++
    else human++
    if (!r.parent_id) {
      rootComments++
      if (r.resolved) resolved++
    }
  }

  return {
    total, last7, last30, human, ai, rootComments, resolved,
    resolutionRate: rootComments > 0 ? Math.round((resolved / rootComments) * 100) : 0,
  }
}

export interface CollaborationStats {
  docsWithCollaborators: number
  docsShared: number
  totalShares: number
  totalHighlights: number
  docsPublished: number
  docsWithShareCode: number
  visibilityBreakdown: { visibility: string; count: number }[]
  sitesCount: number
}

export async function getCollaborationStats(admin: AdminClient): Promise<CollaborationStats> {
  const [collabRes, sharedRes, highlightsRes, publishedRes, shareCodeRes, sitesRes, docsVisRes] =
    await Promise.all([
      admin.from('document_collaborators').select('document_id').limit(50_000),
      admin.from('shared_documents').select('document_id').limit(50_000),
      admin.from('highlights').select('*', { count: 'exact', head: true }),
      admin.from('documents').select('*', { count: 'exact', head: true }).not('published_slug', 'is', null),
      admin.from('documents').select('*', { count: 'exact', head: true }).not('share_code', 'is', null),
      admin.from('sites').select('*', { count: 'exact', head: true }),
      admin.from('documents').select('visibility').limit(50_000),
    ])

  const docsWithCollaborators = new Set((collabRes.data ?? []).map((r: { document_id: string }) => r.document_id)).size
  const docsShared = new Set((sharedRes.data ?? []).map((r: { document_id: string }) => r.document_id)).size
  const totalShares = (sharedRes.data ?? []).length

  const visCounts = new Map<string, number>()
  for (const row of (docsVisRes.data ?? []) as { visibility: string | null }[]) {
    const v = row.visibility ?? 'unknown'
    visCounts.set(v, (visCounts.get(v) ?? 0) + 1)
  }
  const visibilityBreakdown = Array.from(visCounts.entries())
    .map(([visibility, count]) => ({ visibility, count }))
    .sort((a, b) => b.count - a.count)

  return {
    docsWithCollaborators,
    docsShared,
    totalShares,
    totalHighlights: highlightsRes.count ?? 0,
    docsPublished: publishedRes.count ?? 0,
    docsWithShareCode: shareCodeRes.count ?? 0,
    visibilityBreakdown,
    sitesCount: sitesRes.count ?? 0,
  }
}

// ---------------------------------------------------------------------------
// Retention queries (Tab 3)
// ---------------------------------------------------------------------------

export interface FunnelStage {
  label: string
  count: number
  pct: number // % of total signups
  conversionFromPrev: number // % from previous stage
}

export async function getFeatureFunnel(admin: AdminClient): Promise<FunnelStage[]> {
  // Fetch all users
  const { data: allUsers } = await admin.from('users').select('id, created_at').limit(50_000)
  const users = allUsers ?? []
  const totalUsers = users.length
  if (totalUsers === 0) return []

  const userIds = users.map((u) => u.id as string)

  // Stage 2: created a doc
  const { data: docOwners } = await admin
    .from('documents')
    .select('owner_id')
    .not('owner_id', 'is', null)
    .limit(50_000)
  const createdDoc = new Set((docOwners ?? []).map((r: { owner_id: string }) => r.owner_id))

  // Stage 3: used AI
  const { data: aiUsers } = await admin
    .from('ai_usage_events')
    .select('user_id')
    .limit(50_000)
  const usedAi = new Set((aiUsers ?? []).map((r: { user_id: string }) => r.user_id))

  // Stage 4: shared or published
  const { data: sharedRows } = await admin
    .from('shared_documents')
    .select('document_id')
    .limit(50_000)
  const sharedDocIds = new Set((sharedRows ?? []).map((r: { document_id: string }) => r.document_id))
  const { data: publishedDocs } = await admin
    .from('documents')
    .select('owner_id')
    .not('published_slug', 'is', null)
    .limit(50_000)
  const publishedOwners = new Set((publishedDocs ?? []).map((r: { owner_id: string }) => r.owner_id))
  // Also get owners of shared docs
  const { data: sharedDocOwners } = sharedDocIds.size > 0
    ? await admin.from('documents').select('owner_id').in('id', Array.from(sharedDocIds).slice(0, 1000)).limit(50_000)
    : { data: [] }
  const sharedOrPublished = new Set([
    ...publishedOwners,
    ...(sharedDocOwners ?? []).map((r: { owner_id: string | null }) => r.owner_id).filter((id): id is string => !!id),
  ])

  // Stage 5: returned (2+ active days from page_views)
  const { data: pvRows } = await admin
    .from('page_views')
    .select('user_id, created_at')
    .not('user_id', 'is', null)
    .limit(50_000)
  const userDays = new Map<string, Set<string>>()
  for (const r of (pvRows ?? []) as { user_id: string; created_at: string }[]) {
    if (!userDays.has(r.user_id)) userDays.set(r.user_id, new Set())
    userDays.get(r.user_id)!.add(r.created_at.slice(0, 10))
  }
  const returned = new Set(Array.from(userDays.entries()).filter(([, days]) => days.size >= 2).map(([id]) => id))

  // Stage 6: active this week
  const sevenAgo = SEVEN_DAYS_AGO()
  const activeThisWeek = new Set<string>()
  for (const r of (pvRows ?? []) as { user_id: string; created_at: string }[]) {
    if (r.created_at >= sevenAgo) activeThisWeek.add(r.user_id)
  }

  const stages = [
    { label: 'Signed up', count: totalUsers },
    { label: 'Created a document', count: userIds.filter((id) => createdDoc.has(id)).length },
    { label: 'Used AI feature', count: userIds.filter((id) => usedAi.has(id)).length },
    { label: 'Shared / published', count: userIds.filter((id) => sharedOrPublished.has(id)).length },
    { label: 'Returned (2+ days)', count: userIds.filter((id) => returned.has(id)).length },
    { label: 'Active this week', count: userIds.filter((id) => activeThisWeek.has(id)).length },
  ]

  return stages.map((s, i) => ({
    ...s,
    pct: totalUsers > 0 ? Math.round((s.count / totalUsers) * 100) : 0,
    conversionFromPrev: i === 0 ? 100 : (stages[i - 1].count > 0 ? Math.round((s.count / stages[i - 1].count) * 100) : 0),
  }))
}

export interface CohortRow {
  label: string
  size: number
  weeks: number[] // retention % for week 0, 1, 2, ...
}

export async function getRetentionCohorts(admin: AdminClient): Promise<CohortRow[]> {
  const { data: allUsers } = await admin.from('users').select('id, created_at').order('created_at', { ascending: true }).limit(50_000)
  const users = allUsers ?? []
  if (users.length === 0) return []

  const { data: pvRows } = await admin
    .from('page_views')
    .select('user_id, created_at')
    .not('user_id', 'is', null)
    .limit(50_000)

  // Build user → set of active week numbers (offset from signup)
  const userActiveWeeks = new Map<string, Set<number>>()
  const userSignup = new Map<string, Date>()
  for (const u of users) {
    userSignup.set(u.id as string, new Date(u.created_at as string))
  }
  for (const r of (pvRows ?? []) as { user_id: string; created_at: string }[]) {
    const signup = userSignup.get(r.user_id)
    if (!signup) continue
    const daysSince = Math.floor((new Date(r.created_at).getTime() - signup.getTime()) / (1000 * 60 * 60 * 24))
    if (daysSince < 0) continue
    const weekOffset = Math.floor(daysSince / 7)
    if (!userActiveWeeks.has(r.user_id)) userActiveWeeks.set(r.user_id, new Set())
    userActiveWeeks.get(r.user_id)!.add(weekOffset)
  }

  // Group users into signup-week cohorts
  const cohortMap = new Map<string, { users: string[]; weekStart: Date }>()
  for (const u of users) {
    const signup = new Date(u.created_at as string)
    // Get Monday of signup week
    const day = signup.getDay()
    const monday = new Date(signup)
    monday.setDate(monday.getDate() - ((day + 6) % 7))
    const key = monday.toISOString().slice(0, 10)
    if (!cohortMap.has(key)) cohortMap.set(key, { users: [], weekStart: monday })
    cohortMap.get(key)!.users.push(u.id as string)
  }

  const now = new Date()
  const cohorts = Array.from(cohortMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12) // Last 12 weeks

  return cohorts.map(([, cohort]) => {
    const weeksElapsed = Math.floor((now.getTime() - cohort.weekStart.getTime()) / (1000 * 60 * 60 * 24 * 7))
    const maxWeeks = Math.min(weeksElapsed + 1, 12)
    const weeks: number[] = []
    for (let w = 0; w < maxWeeks; w++) {
      const activeCount = cohort.users.filter((uid) => userActiveWeeks.get(uid)?.has(w)).length
      weeks.push(cohort.users.length > 0 ? Math.round((activeCount / cohort.users.length) * 100) : 0)
    }
    const endDate = new Date(cohort.weekStart)
    endDate.setDate(endDate.getDate() + 6)
    return {
      label: `${cohort.weekStart.toLocaleDateString('en', { month: 'short', day: 'numeric' })}–${endDate.toLocaleDateString('en', { month: 'short', day: 'numeric' })}`,
      size: cohort.users.length,
      weeks,
    }
  })
}

export interface DropoffBucket {
  label: string
  count: number
}

export async function getDropoffAnalysis(admin: AdminClient): Promise<{ byTime: DropoffBucket[]; totalInactive: number }> {
  const { data: allUsers } = await admin.from('users').select('id, created_at').limit(50_000)
  const users = allUsers ?? []

  const { data: pvRows } = await admin
    .from('page_views')
    .select('user_id, created_at')
    .not('user_id', 'is', null)
    .limit(50_000)

  // Find last activity per user
  const lastActivity = new Map<string, string>()
  for (const r of (pvRows ?? []) as { user_id: string; created_at: string }[]) {
    const prev = lastActivity.get(r.user_id)
    if (!prev || r.created_at > prev) lastActivity.set(r.user_id, r.created_at)
  }

  const now = new Date()
  const fourteenAgo = FOURTEEN_DAYS_AGO()
  const buckets = { '< 1 day': 0, '1–7 days': 0, '1–2 weeks': 0, '2–4 weeks': 0, '> 1 month': 0 }

  let totalInactive = 0
  for (const u of users) {
    const last = lastActivity.get(u.id as string) ?? u.created_at as string
    if (last >= fourteenAgo) continue // still active
    totalInactive++
    const daysSince = Math.floor((now.getTime() - new Date(last).getTime()) / (1000 * 60 * 60 * 24))
    if (daysSince < 1) buckets['< 1 day']++
    else if (daysSince <= 7) buckets['1–7 days']++
    else if (daysSince <= 14) buckets['1–2 weeks']++
    else if (daysSince <= 30) buckets['2–4 weeks']++
    else buckets['> 1 month']++
  }

  return {
    totalInactive,
    byTime: Object.entries(buckets).map(([label, count]) => ({ label, count })),
  }
}

// ---------------------------------------------------------------------------
// Activity queries (Tab 4)
// ---------------------------------------------------------------------------

export interface CreationActivity {
  dauSeries: { date: string; creators: number; docsCreated: number }[]
  dauToday: number
  wauThisWeek: number
  mauThisMonth: number
}

export async function getCreationActivity(admin: AdminClient): Promise<CreationActivity> {
  const { data: recentDocs } = await admin
    .from('documents')
    .select('owner_id, created_at')
    .gte('created_at', THIRTY_DAYS_AGO())
    .not('owner_id', 'is', null)
    .limit(50_000)

  const rows = (recentDocs ?? []) as { owner_id: string; created_at: string }[]
  const today = new Date()
  const dayCreators = new Map<string, Set<string>>()
  const dayDocs = new Map<string, number>()

  for (const r of rows) {
    const day = r.created_at.slice(0, 10)
    if (!dayCreators.has(day)) dayCreators.set(day, new Set())
    dayCreators.get(day)!.add(r.owner_id)
    dayDocs.set(day, (dayDocs.get(day) ?? 0) + 1)
  }

  const dauSeries: CreationActivity['dauSeries'] = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    dauSeries.push({
      date: key,
      creators: dayCreators.get(key)?.size ?? 0,
      docsCreated: dayDocs.get(key) ?? 0,
    })
  }

  const todayKey = today.toISOString().slice(0, 10)
  const sevenAgo = SEVEN_DAYS_AGO()

  // WAU: distinct creators in last 7 days
  const weekCreators = new Set<string>()
  const monthCreators = new Set<string>()
  for (const r of rows) {
    monthCreators.add(r.owner_id)
    if (r.created_at >= sevenAgo) weekCreators.add(r.owner_id)
  }

  return {
    dauSeries,
    dauToday: dayCreators.get(todayKey)?.size ?? 0,
    wauThisWeek: weekCreators.size,
    mauThisMonth: monthCreators.size,
  }
}

export interface ViewershipActivity {
  dauSeries: { date: string; viewers: number; docsViewed: number }[]
  dauToday: number
  wauThisWeek: number
  mauThisMonth: number
  totalUniqueViewers: number
  error: QueryError
}

export async function getViewershipActivity(admin: AdminClient): Promise<ViewershipActivity> {
  // Unique viewership: use page_views filtered to doc paths, deduped by user_id
  const { data: pvRows, error } = await admin
    .from('page_views')
    .select('path, user_id, created_at')
    .not('user_id', 'is', null)
    .gte('created_at', THIRTY_DAYS_AGO())
    .limit(50_000)

  if (error) {
    return { dauSeries: [], dauToday: 0, wauThisWeek: 0, mauThisMonth: 0, totalUniqueViewers: 0, error }
  }

  // Filter to document view paths
  const docViewRows = (pvRows ?? []).filter((r: { path: string }) =>
    r.path.startsWith('/d/') || r.path.startsWith('/documents/')
  ) as { path: string; user_id: string; created_at: string }[]

  const today = new Date()
  const dayViewers = new Map<string, Set<string>>()
  const dayDocs = new Map<string, Set<string>>()

  for (const r of docViewRows) {
    const day = r.created_at.slice(0, 10)
    if (!dayViewers.has(day)) dayViewers.set(day, new Set())
    dayViewers.get(day)!.add(r.user_id)
    if (!dayDocs.has(day)) dayDocs.set(day, new Set())
    // Extract doc ID from path
    const docId = r.path.replace(/^\/(d|documents)\//, '').split('/')[0]
    if (docId) dayDocs.get(day)!.add(docId)
  }

  const dauSeries: ViewershipActivity['dauSeries'] = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    dauSeries.push({
      date: key,
      viewers: dayViewers.get(key)?.size ?? 0,
      docsViewed: dayDocs.get(key)?.size ?? 0,
    })
  }

  const todayKey = today.toISOString().slice(0, 10)
  const sevenAgo = SEVEN_DAYS_AGO()

  const weekViewers = new Set<string>()
  const monthViewers = new Set<string>()
  for (const r of docViewRows) {
    monthViewers.add(r.user_id)
    if (r.created_at >= sevenAgo) weekViewers.add(r.user_id)
  }

  // Total unique viewers all-time from document_views
  // Supabase PostgREST doesn't support COUNT(DISTINCT), so we fetch
  // viewer_ids and deduplicate in JS (capped to avoid huge payloads).
  const { data: allViewerRows } = await admin
    .from('document_views')
    .select('viewer_id')
    .limit(50_000)
  const totalUniqueViewers = new Set((allViewerRows ?? []).map((r: { viewer_id: string }) => r.viewer_id)).size

  return {
    dauSeries,
    dauToday: dayViewers.get(todayKey)?.size ?? 0,
    wauThisWeek: weekViewers.size,
    mauThisMonth: monthViewers.size,
    totalUniqueViewers: totalUniqueViewers ?? 0,
    error: null,
  }
}

export interface CombinedDayRow {
  date: string
  creators: number
  viewers: number
  docsCreated: number
  docsViewed: number
  comments: number
  aiUses: number
}

export async function getCombinedActivity(admin: AdminClient): Promise<CombinedDayRow[]> {
  const [creation, viewership] = await Promise.all([
    getCreationActivity(admin),
    getViewershipActivity(admin),
  ])

  // Comments per day
  const { data: commentRows } = await admin
    .from('document_comments')
    .select('created_at')
    .gte('created_at', THIRTY_DAYS_AGO())
    .limit(50_000)
  const dayComments = new Map<string, number>()
  for (const r of (commentRows ?? []) as { created_at: string }[]) {
    const day = r.created_at.slice(0, 10)
    dayComments.set(day, (dayComments.get(day) ?? 0) + 1)
  }

  // AI uses per day
  const { data: aiRows } = await admin
    .from('ai_usage_events')
    .select('created_at')
    .gte('created_at', THIRTY_DAYS_AGO())
    .limit(50_000)
  const dayAi = new Map<string, number>()
  for (const r of (aiRows ?? []) as { created_at: string }[]) {
    const day = r.created_at.slice(0, 10)
    dayAi.set(day, (dayAi.get(day) ?? 0) + 1)
  }

  // Merge
  const viewMap = new Map(viewership.dauSeries.map((d) => [d.date, d]))
  return creation.dauSeries.map((d) => {
    const v = viewMap.get(d.date)
    return {
      date: d.date,
      creators: d.creators,
      viewers: v?.viewers ?? 0,
      docsCreated: d.docsCreated,
      docsViewed: v?.docsViewed ?? 0,
      comments: dayComments.get(d.date) ?? 0,
      aiUses: dayAi.get(d.date) ?? 0,
    }
  })
}

// ---------------------------------------------------------------------------
// All Users queries (Tab 5)
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string
  displayName: string
  email: string | null
  createdAt: string
  plan: string
  docsCreated: number
  lastActive: string | null
  aiCreditsUsed: number
  commentsCount: number
  docsViewed: number
}

export async function getAllUsers(admin: AdminClient): Promise<UserRow[]> {
  const { data: allUsers } = await admin
    .from('users')
    .select('id, display_name, email, created_at')
    .order('created_at', { ascending: false })
    .limit(5000)

  const users = (allUsers ?? []) as { id: string; display_name: string | null; email: string | null; created_at: string }[]
  if (users.length === 0) return []

  // Batch queries for aggregation
  const [docsRes, aiRes, commentsRes, viewsRes, plansRes, pvRes] = await Promise.all([
    admin.from('documents').select('owner_id').not('owner_id', 'is', null).limit(50_000),
    admin.from('ai_usage_events').select('user_id, credits').limit(50_000),
    admin.from('document_comments').select('user_id').limit(50_000),
    admin.from('document_views').select('viewer_id').limit(50_000),
    admin.from('billing_subscriptions').select('user_id, plan').limit(50_000),
    admin.from('page_views').select('user_id, created_at').not('user_id', 'is', null).order('created_at', { ascending: false }).limit(50_000),
  ])

  // Aggregate doc counts
  const docCounts = new Map<string, number>()
  for (const r of (docsRes.data ?? []) as { owner_id: string }[]) {
    docCounts.set(r.owner_id, (docCounts.get(r.owner_id) ?? 0) + 1)
  }

  // Aggregate AI credits
  const aiCredits = new Map<string, number>()
  for (const r of (aiRes.data ?? []) as { user_id: string; credits: number }[]) {
    aiCredits.set(r.user_id, (aiCredits.get(r.user_id) ?? 0) + (Number(r.credits) || 0))
  }

  // Aggregate comment counts
  const commentCounts = new Map<string, number>()
  for (const r of (commentsRes.data ?? []) as { user_id: string }[]) {
    if (r.user_id) commentCounts.set(r.user_id, (commentCounts.get(r.user_id) ?? 0) + 1)
  }

  // Aggregate view counts
  const viewCounts = new Map<string, number>()
  for (const r of (viewsRes.data ?? []) as { viewer_id: string }[]) {
    viewCounts.set(r.viewer_id, (viewCounts.get(r.viewer_id) ?? 0) + 1)
  }

  // Plan map
  const planMap = new Map<string, string>()
  for (const r of (plansRes.data ?? []) as { user_id: string; plan: string }[]) {
    planMap.set(r.user_id, r.plan)
  }

  // Last activity from page_views
  const lastPv = new Map<string, string>()
  for (const r of (pvRes.data ?? []) as { user_id: string; created_at: string }[]) {
    if (!lastPv.has(r.user_id)) lastPv.set(r.user_id, r.created_at) // already ordered desc
  }

  return users.map((u) => ({
    id: u.id,
    displayName: u.display_name || u.email?.split('@')[0] || 'Unknown',
    email: u.email,
    createdAt: u.created_at,
    plan: planMap.get(u.id) ?? 'free',
    docsCreated: docCounts.get(u.id) ?? 0,
    lastActive: lastPv.get(u.id) ?? null,
    aiCreditsUsed: aiCredits.get(u.id) ?? 0,
    commentsCount: commentCounts.get(u.id) ?? 0,
    docsViewed: viewCounts.get(u.id) ?? 0,
  })).sort((a, b) => {
    // Sort by last active (most recent first), null last
    if (!a.lastActive && !b.lastActive) return 0
    if (!a.lastActive) return 1
    if (!b.lastActive) return -1
    return b.lastActive.localeCompare(a.lastActive)
  })
}
