'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { getUserPlan } from '@/lib/billing-ops'
import type { Site } from '@/lib/site-ops'

/**
 * Custom domains for sites (docs.acme.com → /site/<slug>).
 *
 * Flow:
 *   1. attachDomain(siteId, domain)   — validates, stores unverified,
 *      registers the domain on the Vercel project (when VERCEL_API_TOKEN
 *      + VERCEL_PROJECT_ID are configured), and returns the DNS records
 *      the user must create.
 *   2. checkDomain(siteId)            — polls Vercel verification; stamps
 *      domain_verified_at when the domain resolves + is verified.
 *   3. removeDomain(siteId)           — detaches everywhere.
 *
 * Serving: middleware.ts rewrites requests whose Host matches a VERIFIED
 * custom domain to /site/<slug>/<path>.
 *
 * Plan-gated to business (custom domains are the classic team-plan hook).
 */

const DOMAIN_REGEX =
  /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

const VERCEL_API = 'https://api.vercel.com'

function vercelConfigured(): boolean {
  return !!process.env.VERCEL_API_TOKEN && !!process.env.VERCEL_PROJECT_ID
}

async function vercelFetch(path: string, init?: RequestInit) {
  const teamId = process.env.VERCEL_TEAM_ID
  const url = `${VERCEL_API}${path}${teamId ? `${path.includes('?') ? '&' : '?'}teamId=${teamId}` : ''}`
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.VERCEL_API_TOKEN}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
}

async function requireSiteOwner(siteId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { error: 'Sign in first.' as const }

  const admin = createAdminClient()
  const { data } = await admin.from('sites').select('*').eq('id', siteId).maybeSingle()
  if (!data) return { error: 'Site not found.' as const }
  const site = data as Site & { custom_domain?: string | null; domain_verified_at?: string | null }
  if (site.owner_id !== user.id && !isAdmin(user)) {
    return { error: 'You do not own this site.' as const }
  }
  return { admin, site, user }
}

export interface DomainStatus {
  domain: string | null
  verified: boolean
  /** DNS records the user needs (present while unverified). */
  records?: Array<{ type: string; name: string; value: string }>
  note?: string
}

export async function attachDomain(
  siteId: string,
  rawDomain: string,
): Promise<{ ok: true; status: DomainStatus } | { ok: false; error: string }> {
  const ctx = await requireSiteOwner(siteId)
  if ('error' in ctx) return { ok: false, error: ctx.error }
  const { admin, site, user } = ctx

  const domain = rawDomain.trim().toLowerCase().replace(/\.$/, '')
  if (!DOMAIN_REGEX.test(domain)) {
    return { ok: false, error: 'Enter a valid domain like docs.example.com.' }
  }
  const appHost = (process.env.NEXT_PUBLIC_SHARE_BASE_URL ?? 'https://www.html-docs.com')
    .replace(/^https?:\/\//, '')
  if (domain === appHost || domain.endsWith('.html-docs.com')) {
    return { ok: false, error: 'That domain is reserved.' }
  }

  // Plan gate: business only (admins bypass for support).
  if (!isAdmin(user)) {
    const plan = await getUserPlan(admin, site.owner_id)
    if (!plan.grandfathered && plan.plan !== 'business') {
      return {
        ok: false,
        error: 'Custom domains are available on the Business plan.',
      }
    }
  }

  // Uniqueness across sites.
  const { data: clash } = await admin
    .from('sites')
    .select('id')
    .eq('custom_domain', domain)
    .neq('id', site.id)
    .maybeSingle()
  if (clash) return { ok: false, error: 'That domain is attached to another site.' }

  // Register with Vercel (best-effort — without API credentials the
  // domain is stored and can be verified once ops attaches it manually).
  let records: DomainStatus['records']
  let note: string | undefined
  if (vercelConfigured()) {
    const res = await vercelFetch(
      `/v10/projects/${process.env.VERCEL_PROJECT_ID}/domains`,
      { method: 'POST', body: JSON.stringify({ name: domain }) },
    )
    const body = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string }
      verification?: Array<{ type: string; domain: string; value: string }>
    }
    if (!res.ok && body.error?.code !== 'domain_already_in_use_by_project') {
      console.error('[domains] vercel attach failed:', body.error)
      return {
        ok: false,
        error: body.error?.message ?? 'Could not register the domain. Try again.',
      }
    }
    records = (body.verification ?? []).map((v) => ({
      type: v.type,
      name: v.domain,
      value: v.value,
    }))
    if (records.length === 0) {
      records = [
        { type: 'CNAME', name: domain, value: 'cname.vercel-dns.com' },
      ]
    }
  } else {
    note = 'Domain saved. Automatic verification is not configured on this deployment — contact support to finish setup.'
    records = [{ type: 'CNAME', name: domain, value: 'cname.vercel-dns.com' }]
  }

  const { error } = await admin
    .from('sites')
    .update({
      custom_domain: domain,
      domain_verified_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', site.id)
  if (error) {
    if ((error as { code?: string }).code === '23505') {
      return { ok: false, error: 'That domain is attached to another site.' }
    }
    return { ok: false, error: 'Failed to save the domain.' }
  }

  return { ok: true, status: { domain, verified: false, records, note } }
}

export async function checkDomain(
  siteId: string,
): Promise<{ ok: true; status: DomainStatus } | { ok: false; error: string }> {
  const ctx = await requireSiteOwner(siteId)
  if ('error' in ctx) return { ok: false, error: ctx.error }
  const { admin, site } = ctx
  const domain = site.custom_domain
  if (!domain) return { ok: true, status: { domain: null, verified: false } }

  if (!vercelConfigured()) {
    return {
      ok: true,
      status: {
        domain,
        verified: !!site.domain_verified_at,
        note: 'Automatic verification is not configured on this deployment.',
      },
    }
  }

  const res = await vercelFetch(
    `/v9/projects/${process.env.VERCEL_PROJECT_ID}/domains/${encodeURIComponent(domain)}`,
  )
  const body = (await res.json().catch(() => ({}))) as {
    verified?: boolean
    verification?: Array<{ type: string; domain: string; value: string }>
  }

  if (body.verified) {
    await admin
      .from('sites')
      .update({ domain_verified_at: new Date().toISOString() })
      .eq('id', site.id)
    revalidatePath(`/site/${site.slug}`)
    return { ok: true, status: { domain, verified: true } }
  }

  // Ask Vercel to re-attempt TXT verification, then report records.
  await vercelFetch(
    `/v9/projects/${process.env.VERCEL_PROJECT_ID}/domains/${encodeURIComponent(domain)}/verify`,
    { method: 'POST' },
  ).catch(() => {})

  return {
    ok: true,
    status: {
      domain,
      verified: false,
      records: (body.verification ?? []).map((v) => ({
        type: v.type,
        name: v.domain,
        value: v.value,
      })),
    },
  }
}

export async function removeDomain(
  siteId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireSiteOwner(siteId)
  if ('error' in ctx) return { ok: false, error: ctx.error }
  const { admin, site } = ctx
  const domain = site.custom_domain
  if (!domain) return { ok: true }

  if (vercelConfigured()) {
    await vercelFetch(
      `/v9/projects/${process.env.VERCEL_PROJECT_ID}/domains/${encodeURIComponent(domain)}`,
      { method: 'DELETE' },
    ).catch(() => {})
  }

  const { error } = await admin
    .from('sites')
    .update({ custom_domain: null, domain_verified_at: null })
    .eq('id', site.id)
  if (error) return { ok: false, error: 'Failed to remove the domain.' }
  return { ok: true }
}
