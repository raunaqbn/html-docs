import { Building2, Clock3, Sparkles } from 'lucide-react'
import { listEnterpriseLeads } from '@/lib/actions/enterprise'
import { EnterpriseLeadsTable } from '@/components/admin/enterprise-leads-table'
import { StatCard } from '@/components/admin/stat-card'

export default async function AdminEnterprisePage() {
  const leads = await listEnterpriseLeads()
  const active = leads.filter((lead) =>
    ['contacted', 'discovery', 'pilot'].includes(lead.status),
  ).length
  const newLeads = leads.filter((lead) => lead.status === 'new').length
  const pilots = leads.filter((lead) => lead.status === 'pilot').length

  return (
    <div className="space-y-9">
      <div>
        <p className="eyebrow mb-3">Sales workspace</p>
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] md:text-4xl">
          Enterprise pipeline
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Every enterprise contact request, the onboarding context they supplied,
          and the next stage in the evaluation.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Building2} label="New requests" value={newLeads} />
        <StatCard icon={Clock3} label="Active evaluations" value={active} />
        <StatCard icon={Sparkles} label="Pilots" value={pilots} />
      </section>

      <EnterpriseLeadsTable initialLeads={leads} />
    </div>
  )
}
