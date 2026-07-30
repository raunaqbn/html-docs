'use client'

import { useState } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { submitEnterpriseLead } from '@/lib/actions/enterprise'

const fieldClass =
  'mt-1.5 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-citron-signal'

export function EnterpriseContactForm() {
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSubmitting(true)
    setError('')
    try {
      const result = await submitEnterpriseLead({
        name: String(form.get('name') || ''),
        workEmail: String(form.get('workEmail') || ''),
        company: String(form.get('company') || ''),
        roleTitle: String(form.get('roleTitle') || ''),
        employeeCount: String(form.get('employeeCount') || ''),
        identityProvider: String(form.get('identityProvider') || ''),
        primaryUseCase: String(form.get('primaryUseCase') || ''),
        timeline: String(form.get('timeline') || ''),
        notes: String(form.get('notes') || ''),
        website: String(form.get('website') || ''),
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setSent(true)
    } catch {
      setError('Could not send your request. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <div className="flex min-h-80 flex-col justify-center rounded-2xl bg-card p-8 shadow-[0_20px_60px_rgba(21,21,19,0.10)]">
        <div className="flex size-11 items-center justify-center rounded-full bg-accent-soft">
          <Check className="size-5" />
        </div>
        <h3 className="mt-5 font-serif text-2xl">We have your request.</h3>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
          We’ll review your requirements and follow up with a proposed pilot,
          security checklist, and onboarding timeline.
        </p>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-card p-6 shadow-[0_20px_60px_rgba(21,21,19,0.10)] sm:p-8"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Name
          <input name="name" required autoComplete="name" className={fieldClass} />
        </label>
        <label className="text-sm font-medium">
          Work email
          <input
            name="workEmail"
            type="email"
            required
            autoComplete="email"
            className={fieldClass}
          />
        </label>
        <label className="text-sm font-medium">
          Company
          <input
            name="company"
            required
            autoComplete="organization"
            className={fieldClass}
          />
        </label>
        <label className="text-sm font-medium">
          Role
          <input
            name="roleTitle"
            autoComplete="organization-title"
            className={fieldClass}
          />
        </label>
        <label className="text-sm font-medium">
          Company size
          <select name="employeeCount" className={fieldClass} defaultValue="">
            <option value="" disabled>Select a range</option>
            <option>1–49 employees</option>
            <option>50–249 employees</option>
            <option>250–999 employees</option>
            <option>1,000–4,999 employees</option>
            <option>5,000+ employees</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Identity provider
          <select name="identityProvider" className={fieldClass} defaultValue="">
            <option value="" disabled>Select if known</option>
            <option>Microsoft Entra ID</option>
            <option>Okta</option>
            <option>Google Workspace</option>
            <option>OneLogin</option>
            <option>Ping Identity</option>
            <option>Other SAML 2.0 provider</option>
            <option>Not sure yet</option>
          </select>
        </label>
        <label className="text-sm font-medium sm:col-span-2">
          What will your team create or share?
          <textarea
            name="primaryUseCase"
            rows={3}
            className={fieldClass}
            placeholder="Customer deliverables, internal knowledge, implementation plans…"
          />
        </label>
        <label className="text-sm font-medium">
          Target timeline
          <select name="timeline" className={fieldClass} defaultValue="">
            <option value="" disabled>Select a timeline</option>
            <option>As soon as possible</option>
            <option>Within 30 days</option>
            <option>This quarter</option>
            <option>Exploring</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Anything procurement should know?
          <input name="notes" className={fieldClass} placeholder="Security review, pilot size…" />
        </label>
      </div>
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />
      {error && (
        <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-60"
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
        {submitting ? 'Sending request…' : 'Plan my enterprise rollout'}
        {!submitting ? <ArrowRight className="size-4" /> : null}
      </button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        No generic sales sequence. We’ll use this only to plan your evaluation.
      </p>
    </form>
  )
}
