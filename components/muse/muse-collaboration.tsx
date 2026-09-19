'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ArrowUpRight, Check, Copy, Download, MessageSquare } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { MUSE_USE_CASES } from '@/lib/muse-use-cases'

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'
const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-foreground/15 px-4 py-2 text-sm font-medium transition-colors hover:bg-muted ${focus}`

function Prompt({ title, text }: { title: string; text: string }) {
  const [status, setStatus] = useState('')
  return (
    <div className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        <button type="button" className={button} onClick={async () => {
          try { await navigator.clipboard.writeText(text); setStatus('Copied. Paste this into Muse.') }
          catch { setStatus('Copy unavailable. Select and copy the prompt below.') }
        }}><Copy className="size-4" aria-hidden="true" />Copy prompt</button>
      </div>
      <p className="mt-4 max-w-[75ch] select-text text-sm leading-7 text-muted-foreground">{text}</p>
      <p role="status" className="mt-2 text-sm text-muted-foreground">{status}</p>
    </div>
  )
}

export function MuseCollaboration() {
  const [selected, setSelected] = useState(0)
  const [revised, setRevised] = useState(false)
  const example = MUSE_USE_CASES[selected]

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <AppNav />
      <div className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:px-8 sm:pt-16">
        <header className="grid items-end gap-8 pb-10 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <p className="flex items-center gap-2.5 text-sm font-medium"><Image src="/images/tool-logos/muse.svg" width={24} height={24} alt="" />Muse + HTML Docs</p>
            <h1 className="mt-5 max-w-3xl text-balance font-serif text-5xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-6xl">Muse makes the draft.<br />Make it yours, together.</h1>
          </div>
          <div>
            <p className="max-w-md text-base leading-7 text-muted-foreground">Give an AI-generated artifact a place where people can review it, leave precise feedback, and help shape the next version.</p>
            <Link href="/plugins#muse" className={`${button} mt-5 border-transparent bg-foreground text-background hover:bg-foreground/85`}>Connect Muse <ArrowRight className="size-4" aria-hidden="true" /></Link>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Custom setup available. Official Muse directory submission is under review.</p>
          </div>
        </header>

        <section aria-labelledby="examples-heading" className="border-t border-foreground/15 pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="examples-heading" className="text-lg font-semibold">One artifact. A better next version.</h2>
            <p className="text-xs text-muted-foreground">Interactive examples · fictional content and feedback</p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2" aria-label="Choose a collaboration example">
            {MUSE_USE_CASES.map((item, index) => <button key={item.id} type="button" aria-pressed={selected === index} className={`${button} ${selected === index ? 'border-foreground bg-foreground text-background hover:bg-foreground/85' : ''}`} onClick={() => { setSelected(index); setRevised(false) }}>{item.label}</button>)}
          </div>

          <div key={example.id} className="mt-8">
            <div className="mb-7 grid gap-3 md:grid-cols-[1.1fr_1fr] md:gap-10">
              <div><p className="text-sm text-muted-foreground">{example.audience}</p><h3 className="mt-2 text-balance font-serif text-3xl font-semibold leading-tight">{example.title}</h3></div>
              <p className="self-end text-sm leading-7 text-muted-foreground">{example.summary}</p>
            </div>

            <div className="overflow-hidden rounded-xl border border-foreground/15">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-foreground/10 bg-muted/50 px-5 py-3">
                <span className="text-sm font-semibold">{example.artifact}</span>
                <span className="text-xs text-muted-foreground">{example.people}</span>
              </div>
              <div className="grid lg:grid-cols-[1.6fr_1fr]">
                <article className="bg-card p-6 sm:p-9" aria-label="Example artifact">
                  <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground"><span>{example.kind}</span><span>{revised ? 'Revised example' : 'First draft example'}</span></div>
                  <h4 className="mt-7 max-w-lg font-serif text-3xl font-semibold leading-tight sm:text-4xl">{example.heading}</h4>
                  <div aria-live="polite" className="mt-6 border-y border-foreground/10 bg-citron-wash/50 py-5 px-4">
                    <p className="text-base leading-7">{revised ? example.after : example.before}</p>
                  </div>
                  <dl className="mt-7 space-y-5">{example.sections.map(([title, content]) => <div key={title}><dt className="text-sm font-semibold">{title}</dt><dd className="mt-1 text-sm leading-6 text-muted-foreground">{content}</dd></div>)}</dl>
                </article>
                <aside className="border-t border-foreground/10 bg-muted/30 p-6 lg:border-l lg:border-t-0 sm:p-8" aria-label="Example review feedback">
                  <p className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="size-4" aria-hidden="true" />The conversation that changes it</p>
                  <p className="mt-6 text-xs font-medium text-muted-foreground">{example.reviewer}</p>
                  <blockquote className="mt-3 text-lg leading-8">“{example.feedback}”</blockquote>
                  <p className="mt-5 text-sm leading-6 text-muted-foreground"><strong className="font-medium text-foreground">The decision:</strong> {example.decision}</p>
                  <button type="button" className={`${button} mt-6 w-full bg-card`} onClick={() => setRevised(!revised)}>{revised ? 'Show the first draft' : 'See the revised example'}<ArrowRight className="size-4" aria-hidden="true" /></button>
                  {revised && <div role="status" className="mt-5"><p className="flex items-center gap-2 text-sm font-semibold"><Check className="size-4" aria-hidden="true" />What changed</p><p className="mt-2 text-sm leading-6 text-muted-foreground">{example.change}</p></div>}
                  <p className="mt-5 text-xs leading-5 text-muted-foreground">This demonstration switches between authored examples. It does not run Muse or save changes.</p>
                </aside>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <a href={`/examples/muse/${example.id}.html`} target="_blank" rel="noreferrer" className={button}>Open complete example <ArrowUpRight className="size-4" aria-hidden="true" /></a>
              <a href={`/examples/muse/${example.id}.html`} download className={button}><Download className="size-4" aria-hidden="true" />Download HTML starter</a>
            </div>

            <section aria-labelledby="prompts-heading" className="mt-12 border-t border-foreground/15 pt-7">
              <h2 id="prompts-heading" className="font-serif text-2xl font-semibold">Try this with your own material.</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Connect HTML Docs first. Give Muse your source material, then invite collaborators using the document’s sharing controls.</p>
              <div className="divide-y divide-foreground/10">
                <Prompt title="1. Create the artifact" text={example.create} />
                <Prompt title="2. Revise after review" text={example.revise} />
              </div>
            </section>
          </div>
        </section>

        <section className="mt-10 grid gap-8 border-y border-foreground/15 py-9 md:grid-cols-[1fr_1.3fr]" aria-labelledby="workflow-heading">
          <h2 id="workflow-heading" className="max-w-sm font-serif text-3xl font-semibold">The useful part starts<br />after the first draft.</h2>
          <ol className="space-y-5 text-sm leading-6">
            <li><strong>Create privately.</strong><span className="text-muted-foreground"> Ask Muse to save the work to your connected HTML Docs account.</span></li>
            <li><strong>Invite the right people.</strong><span className="text-muted-foreground"> Choose who can view or edit. Leave comments on the exact passage that needs attention.</span></li>
            <li><strong>Make the next revision explicit.</strong><span className="text-muted-foreground"> Give Muse the document link and the changes you approve. Review the result and keep working from the same artifact.</span></li>
          </ol>
        </section>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-5"><p className="max-w-xl text-sm leading-6 text-muted-foreground">The examples are HTML documents. Native image, audio, and video editing are not demonstrated here. Muse availability and connector approval depend on Meta.</p><Link href="/plugins#muse" className={button}>Set up HTML Docs for Muse <ArrowRight className="size-4" aria-hidden="true" /></Link></div>
      </div>
      <SiteFooter />
    </main>
  )
}
