import Link from 'next/link'
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  FileCheck2,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UserRoundCheck,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { EnterpriseContactForm } from '@/components/enterprise/enterprise-contact-form'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Enterprise — HTML Docs',
  description:
    'Governed HTML document workspaces with controlled external sharing, SAML SSO, team onboarding, and an auditable administration layer.',
  path: '/enterprise',
  keywords: ['enterprise HTML collaboration', 'governed AI artifacts', 'SAML HTML workspace'],
})

const outcomes = [
  {
    icon: Building2,
    title: 'One governed workspace',
    body: 'Bring employees, team documents, roles, and company domains into a clear company boundary.',
  },
  {
    icon: LockKeyhole,
    title: 'External sharing you control',
    body: 'Block external access, limit it to verified domains, or allow it—with public links and link editing governed separately.',
  },
  {
    icon: KeyRound,
    title: 'SAML SSO ready',
    body: 'Connect Microsoft Entra ID, Okta, Google Workspace, or another SAML 2.0 identity provider through Supabase Auth.',
  },
  {
    icon: FileCheck2,
    title: 'A visible audit trail',
    body: 'Workspace, membership, domain, SSO, and document-sharing changes are recorded for administrator review.',
  },
]

const rollout = [
  {
    title: 'Discovery and policy design',
    copy: 'Confirm employee population, internal domains, guest workflows, data classification, and the identity provider.',
  },
  {
    title: 'Configured pilot',
    copy: 'Provision the workspace, connect SSO, apply sharing defaults, and invite a small champion group with real documents.',
  },
  {
    title: 'Validation and enablement',
    copy: 'Test join, edit, comment, external-review, revoke, and recovery paths; then train admins and champions.',
  },
  {
    title: 'Company rollout',
    copy: 'Open approved access, monitor adoption and audit events, and run the first external-access review.',
  },
]

export default function EnterprisePage() {
  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="overflow-hidden border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-16 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
          <div className="self-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold">
              <ShieldCheck className="size-3.5" />
              Enterprise workspaces
            </div>
            <h1 className="mt-6 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              Beautiful documents.
              <br />
              Company-grade control.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Give every employee a fast way to create and collaborate on
              polished HTML documents—inside a workspace your administrators
              can govern.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#contact"
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground hover:bg-accent-deep"
              >
                Plan your rollout
                <ArrowRight className="size-4" />
              </a>
              <Link
                href="/pricing"
                className="inline-flex items-center rounded-lg border border-border bg-card px-5 py-3 text-sm font-semibold hover:bg-muted"
              >
                Compare plans
              </Link>
            </div>
          </div>

          <div className="relative min-h-[410px] rounded-2xl bg-[#20201d] p-5 text-[#f4f2e8] shadow-[0_28px_80px_rgba(21,21,19,0.20)] sm:p-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-5">
              <div>
                <p className="text-sm font-semibold">Acme workspace</p>
                <p className="mt-1 text-xs text-white/55">Enterprise readiness</p>
              </div>
              <span className="rounded-full bg-[#f0dc55] px-2.5 py-1 text-xs font-semibold text-[#151513]">
                4 of 4 ready
              </span>
            </div>
            <div className="mt-6 space-y-1">
              {[
                ['Company domain verified', 'acme.com'],
                ['Sharing policy applied', 'Verified domains only'],
                ['SAML SSO connected', 'Microsoft Entra ID'],
                ['Admin recovery owner', 'Confirmed'],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-center gap-3 rounded-xl px-3 py-3.5 transition-colors hover:bg-white/[0.04]"
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-[#f0dc55]/15">
                    <BadgeCheck className="size-4 text-[#f0dc55]" />
                  </span>
                  <span className="min-w-0 flex-1 text-sm">{label}</span>
                  <span className="max-w-40 truncate text-right text-xs text-white/55">
                    {value}
                  </span>
                </div>
              ))}
            </div>
            <div className="absolute inset-x-7 bottom-7 flex items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3 text-xs text-white/65">
              <UserRoundCheck className="size-4 text-[#f0dc55]" />
              Employees reach their first shared document in one guided session.
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8">
          <div className="max-w-2xl">
            <h2 className="font-serif text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">
              Control the boundary without slowing the work.
            </h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              Enterprise controls sit around the same direct creation and editing
              experience your teams already understand.
            </p>
          </div>
          <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2">
            {outcomes.map((outcome) => (
              <div key={outcome.title} className="flex gap-4 border-t border-border pt-5">
                <outcome.icon className="mt-0.5 size-5 shrink-0" />
                <div>
                  <h3 className="font-sans text-base font-semibold">{outcome.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    {outcome.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.7fr_1.3fr]">
            <div>
              <p className="text-sm font-semibold">A rollout people can trust</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.02em]">
                Pilot first. Scale with evidence.
              </h2>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                The onboarding plan is built around a real document workflow,
                not a generic feature tour.
              </p>
            </div>
            <ol className="divide-y divide-border border-y border-border">
              {rollout.map((step, index) => (
                <li
                  key={step.title}
                  className="grid gap-2 py-5 sm:grid-cols-[2rem_13rem_1fr] sm:gap-4"
                >
                  <span className="font-mono text-xs text-muted-foreground">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="text-sm font-semibold">{step.title}</span>
                  <span className="text-sm leading-6 text-muted-foreground">
                    {step.copy}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-20 bg-[#efeddc]">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-16 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:py-20">
          <div className="self-center">
            <p className="text-sm font-semibold">Contact HTML Docs</p>
            <h2 className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-[-0.025em]">
              Tell us what “ready” means for your company.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-7 text-[#555449]">
              We’ll turn your identity, sharing, security-review, and employee
              rollout requirements into a concrete pilot plan.
            </p>
            <div className="mt-8 space-y-3 text-sm text-[#555449]">
              <p className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-[#151513]" />
                SSO and domain setup review
              </p>
              <p className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-[#151513]" />
                External-sharing policy workshop
              </p>
              <p className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-[#151513]" />
                Pilot success criteria and onboarding schedule
              </p>
            </div>
          </div>
          <EnterpriseContactForm />
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
