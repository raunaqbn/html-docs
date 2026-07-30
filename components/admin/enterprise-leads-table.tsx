'use client'

import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { Building2, Mail, Users } from 'lucide-react'
import {
  updateEnterpriseLeadStatus,
  type EnterpriseLead,
  type EnterpriseLeadStatus,
} from '@/lib/actions/enterprise'

const STATUSES: EnterpriseLeadStatus[] = [
  'new',
  'contacted',
  'discovery',
  'pilot',
  'won',
  'closed',
]

export function EnterpriseLeadsTable({
  initialLeads,
}: {
  initialLeads: EnterpriseLead[]
}) {
  const [leads, setLeads] = useState(initialLeads)
  const [updating, setUpdating] = useState<string | null>(null)

  async function changeStatus(id: string, status: EnterpriseLeadStatus) {
    setUpdating(id)
    const previous = leads
    setLeads((rows) => rows.map((row) => (row.id === id ? { ...row, status } : row)))
    try {
      await updateEnterpriseLeadStatus(id, status)
      toast.success(`Lead moved to ${status}`)
    } catch (error) {
      setLeads(previous)
      toast.error(error instanceof Error ? error.message : 'Could not update lead')
    } finally {
      setUpdating(null)
    }
  }

  if (leads.length === 0) {
    return (
      <div className="border-y border-border py-16 text-center">
        <Building2 className="mx-auto size-6 text-muted-foreground" />
        <h2 className="mt-3 font-sans text-base font-semibold">No enterprise requests yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Requests from the enterprise contact form will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="divide-y divide-border border-y border-border">
      {leads.map((lead) => (
        <article key={lead.id} className="grid gap-5 py-6 lg:grid-cols-[1fr_13rem]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="font-sans text-base font-semibold">{lead.company}</h2>
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold capitalize">
                {lead.status}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true })}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-3.5" />
                <a className="hover:text-foreground hover:underline" href={`mailto:${lead.work_email}`}>
                  {lead.name} · {lead.work_email}
                </a>
              </span>
              {lead.employee_count && (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5" />
                  {lead.employee_count}
                </span>
              )}
            </div>
            <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              {lead.role_title && (
                <div>
                  <dt className="text-xs text-muted-foreground">Role</dt>
                  <dd className="mt-0.5">{lead.role_title}</dd>
                </div>
              )}
              {lead.identity_provider && (
                <div>
                  <dt className="text-xs text-muted-foreground">Identity provider</dt>
                  <dd className="mt-0.5">{lead.identity_provider}</dd>
                </div>
              )}
              {lead.timeline && (
                <div>
                  <dt className="text-xs text-muted-foreground">Timeline</dt>
                  <dd className="mt-0.5">{lead.timeline}</dd>
                </div>
              )}
              {lead.primary_use_case && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Use case</dt>
                  <dd className="mt-0.5 leading-6">{lead.primary_use_case}</dd>
                </div>
              )}
              {lead.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Procurement notes</dt>
                  <dd className="mt-0.5 leading-6">{lead.notes}</dd>
                </div>
              )}
            </dl>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Pipeline stage
              <select
                value={lead.status}
                disabled={updating === lead.id}
                onChange={(event) =>
                  changeStatus(lead.id, event.target.value as EnterpriseLeadStatus)
                }
                className="mt-1.5 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-citron-signal disabled:opacity-60"
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status[0].toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </article>
      ))}
    </div>
  )
}
