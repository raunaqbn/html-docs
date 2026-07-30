'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import { isAdmin } from '@/lib/auth/admin'
import { durableRateLimit } from '@/lib/rate-limit-durable'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type EnterpriseLeadStatus =
  | 'new'
  | 'contacted'
  | 'discovery'
  | 'pilot'
  | 'won'
  | 'closed'

export interface EnterpriseLead {
  id: string
  name: string
  work_email: string
  company: string
  role_title: string | null
  employee_count: string | null
  identity_provider: string | null
  primary_use_case: string | null
  timeline: string | null
  notes: string | null
  source: string
  status: EnterpriseLeadStatus
  owner_user_id: string | null
  workspace_id: string | null
  created_at: string
  updated_at: string
}

export async function submitEnterpriseLead(input: {
  name: string
  workEmail: string
  company: string
  roleTitle?: string
  employeeCount?: string
  identityProvider?: string
  primaryUseCase?: string
  timeline?: string
  notes?: string
  website?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // Honeypot. Return success so automated submitters do not learn the filter.
  if (input.website?.trim()) return { ok: true }

  const name = input.name.trim()
  const workEmail = input.workEmail.trim().toLowerCase()
  const company = input.company.trim()
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: 'Enter your name.' }
  }
  if (!EMAIL_REGEX.test(workEmail) || workEmail.length > 254) {
    return { ok: false, error: 'Enter a valid work email.' }
  }
  if (company.length < 2 || company.length > 160) {
    return { ok: false, error: 'Enter your company name.' }
  }

  const requestHeaders = await headers()
  const forwardedFor = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim()
  const rateKey = `enterprise-lead:${forwardedFor || workEmail}`
  const rate = await durableRateLimit(rateKey, 5, 60 * 60)
  if (!rate.ok) {
    return {
      ok: false,
      error: 'We received your request. Please wait before submitting again.',
    }
  }

  const admin = createAdminClient()
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { data: duplicate } = await admin
    .from('enterprise_leads')
    .select('id')
    .eq('work_email', workEmail)
    .gte('created_at', oneHourAgo)
    .maybeSingle()
  if (duplicate) return { ok: true }

  const { error } = await admin.from('enterprise_leads').insert({
    name,
    work_email: workEmail,
    company,
    role_title: input.roleTitle?.trim().slice(0, 160) || null,
    employee_count: input.employeeCount?.trim().slice(0, 80) || null,
    identity_provider: input.identityProvider?.trim().slice(0, 120) || null,
    primary_use_case: input.primaryUseCase?.trim().slice(0, 1000) || null,
    timeline: input.timeline?.trim().slice(0, 120) || null,
    notes: input.notes?.trim().slice(0, 3000) || null,
    source: 'enterprise_page',
  })
  if (error) {
    console.error('[enterprise] lead insert failed:', error.message)
    return { ok: false, error: 'Could not send your request. Please try again.' }
  }
  revalidatePath('/admin/enterprise')
  return { ok: true }
}

async function requireSystemAdmin() {
  const user = await getCachedUser()
  if (!isAdmin(user)) throw new Error('Not authorized')
  return user!
}

export async function listEnterpriseLeads(): Promise<EnterpriseLead[]> {
  await requireSystemAdmin()
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('enterprise_leads')
    .select(
      'id, name, work_email, company, role_title, employee_count, identity_provider, primary_use_case, timeline, notes, source, status, owner_user_id, workspace_id, created_at, updated_at',
    )
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw new Error('Could not load enterprise leads')
  return (data ?? []) as EnterpriseLead[]
}

export async function updateEnterpriseLeadStatus(
  leadId: string,
  status: EnterpriseLeadStatus,
): Promise<void> {
  const user = await requireSystemAdmin()
  if (!['new', 'contacted', 'discovery', 'pilot', 'won', 'closed'].includes(status)) {
    throw new Error('Invalid status')
  }
  const admin = createAdminClient()
  const { error } = await admin
    .from('enterprise_leads')
    .update({
      status,
      owner_user_id: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', leadId)
  if (error) throw new Error('Could not update lead')
  revalidatePath('/admin/enterprise')
}
