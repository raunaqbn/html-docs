import Link from 'next/link'
import {
  ArrowRight,
  Bot,
  Database,
  Eye,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { createPageMetadata } from '@/lib/seo'

const guarantees = [
  {
    icon: LockKeyhole,
    title: 'Private documents are access controlled',
    body: 'Signed-in documents start private. Ordinary access is limited to the owner, authorized collaborators, workspace members with the right role, and application processes acting for them.',
  },
  {
    icon: KeyRound,
    title: 'Sharing is an explicit choice',
    body: 'Private, shared-by-link, and public are different states. An unlisted link is a bearer secret: anyone who has it may receive the access you enabled. Public publishing is intentionally open.',
  },
  {
    icon: Database,
    title: 'Data is protected in transit and at rest',
    body: 'HTML Docs uses HTTPS in transit, hosted database encryption at rest, row-level database policies, restricted service credentials, and application authorization checks. Encryption does not make the service zero-knowledge.',
  },
  {
    icon: ShieldCheck,
    title: 'Private content is not an advertising asset',
    body: 'We do not sell private document content, use it for targeted advertising, or use it to train an HTML Docs model. We do not intentionally copy private document bodies into product analytics or security-event metadata.',
  },
  {
    icon: Bot,
    title: 'AI processing is feature scoped',
    body: 'Relevant content may be sent to an AI provider when you invoke or enable an AI-dependent workflow such as Docsmith, Ask, beautification, transcription cleanup, embeddings, or document conversion. Provider terms and retention rules also apply.',
  },
  {
    icon: Eye,
    title: 'Operator access is limited by purpose—not impossible',
    body: 'Authorized operators can technically access production data. We limit that access to operating the service, resolving support you request, investigating security or abuse, restoring reliability, and meeting legal obligations. We do not browse private documents out of curiosity.',
  },
  {
    icon: Trash2,
    title: 'You control deletion and disconnection',
    body: 'You can delete documents and disconnect integrations. Active content is removed promptly; backup copies, where present, age out within 30 days unless law or an active security investigation requires longer retention.',
  },
]

const faqs = [
  {
    question: 'Can the HTML Docs operator read my private documents?',
    answer:
      'Technically, yes. Authorized production credentials and database administration can access stored content. HTML Docs is not a zero-knowledge service. The commitment is to restrict that access to defined operational, support, security, reliability, and legal purposes—not to claim that access is cryptographically impossible.',
  },
  {
    question: 'Are documents end-to-end encrypted?',
    answer:
      'No. Connections and hosted storage are encrypted, but HTML Docs must process document content on its servers to render, edit, search, synchronize, export, and apply requested AI features. Do not describe the product as end-to-end encrypted or zero-knowledge.',
  },
  {
    question: 'Does HTML Docs train AI models on my documents?',
    answer:
      'HTML Docs does not use private document content to train an HTML Docs model. If you use an AI-powered feature, the content needed for that request may be processed by the selected provider. As of this page’s review date, OpenAI’s API and Anthropic’s commercial offerings state that customer inputs and outputs are not used for model training by default, subject to their current terms and opt-in or feedback exceptions.',
  },
  {
    question: 'Does noindex make a page private?',
    answer:
      'No. Noindex is a search-engine instruction, not an access control. A public or unlisted page can still be opened by someone who has its URL. Use private access for confidential material.',
  },
  {
    question: 'What should I avoid storing in HTML Docs?',
    answer:
      'Do not store passwords, private keys, API tokens, or secrets in document markup. Do not use HTML Docs for regulated or highly sensitive data unless the required contracts, product configuration, and internal controls have been reviewed and approved.',
  },
]

export const metadata = createPageMetadata({
  title: '7 Simple Privacy Guarantees for Your HTML Docs Data',
  description:
    'A candid explanation of who can access private HTML Docs data, when content reaches AI providers, what we do not do with documents, and where the privacy limits are.',
  path: '/data-privacy',
  keywords: [
    'HTML Docs data privacy',
    'private HTML documents',
    'AI document privacy',
  ],
  type: 'article',
})

export const revalidate = 3600

export default function DataPrivacyPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: { '@type': 'Answer', text: faq.answer },
          })),
        }}
      />
      <AppNav />

      <article>
        <header className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 md:py-24">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#d8ff45]">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Data privacy, in plain language
            </div>
            <h1 className="mt-6 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              7 simple privacy guarantees for your HTML Docs data.
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
              The useful question is not whether a cloud service says your data is
              “private.” It is who can technically access it, why they may do so,
              and which uses are off limits.
            </p>
            <p className="mt-5 text-xs text-white/45">
              Last reviewed August 16, 2026
            </p>
          </div>
        </header>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-8 md:py-20 lg:grid-cols-[.75fr_1.25fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">
                The honest answer
              </p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
                Your data is not inaccessible to HTML Docs.
              </h2>
            </div>
            <div className="space-y-5 text-base leading-8 text-muted-foreground">
              <p>
                HTML Docs is not end-to-end encrypted or zero-knowledge. The service
                has to process document content to store, render, edit, synchronize,
                search, export, and apply features you request. Authorized production
                operators also have technical means to access stored data.
              </p>
              <p>
                The privacy guarantee is therefore a boundary on access and use—not
                a claim of mathematical impossibility. We restrict ordinary users with
                document permissions, protect privileged credentials, and commit to
                using operator access only for defined operational reasons.
              </p>
              <div className="rounded-xl border border-border bg-muted/30 p-5 text-sm leading-7">
                <strong className="text-foreground">Practical rule:</strong> do not
                put passwords, API keys, private keys, or other secrets inside a
                document. A document system is not a secrets manager.
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-muted/25">
          <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">
              Our commitments
            </p>
            <h2 className="mt-3 max-w-3xl font-serif text-4xl font-semibold tracking-tight">
              Seven boundaries you can hold us to.
            </h2>
            <div className="mt-9 grid gap-5 md:grid-cols-2">
              {guarantees.map((guarantee, index) => (
                <section
                  key={guarantee.title}
                  className={`rounded-xl border border-border bg-background p-6 ${
                    index === guarantees.length - 1 ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <guarantee.icon className="size-5 text-accent" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-serif text-2xl font-semibold">
                    {guarantee.title}
                  </h3>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">
                    {guarantee.body}
                  </p>
                </section>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
            <div className="grid gap-10 lg:grid-cols-[.7fr_1.3fr]">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">
                  Access map
                </p>
                <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
                  Who can receive document data?
                </h2>
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                {[
                  ['You and collaborators', 'According to the document, folder, link, and workspace permissions you choose.'],
                  ['HTML Docs application services', 'When needed to provide storage, rendering, sync, search, export, security, and other requested product behavior.'],
                  ['Authorized operators', 'Only for support you request, service reliability, security or abuse investigation, legal obligations, and tightly scoped administration.'],
                  ['Service providers', 'Only to operate the service or provide a feature you invoke, under their applicable contracts and policies.'],
                  ['Anyone with a public or unlisted link', 'Public pages are open. Unlisted links grant the configured access to whoever possesses the link or token.'],
                ].map(([who, when], index) => (
                  <div
                    key={who}
                    className={`grid gap-2 p-5 sm:grid-cols-[190px_1fr] ${
                      index === 0 ? '' : 'border-t border-border'
                    }`}
                  >
                    <h3 className="font-semibold">{who}</h3>
                    <p className="text-sm leading-6 text-muted-foreground">{when}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-8 md:py-20 lg:grid-cols-[.8fr_1.2fr]">
            <div>
              <Bot className="size-6 text-[#d8ff45]" aria-hidden="true" />
              <h2 className="mt-5 font-serif text-4xl font-semibold tracking-tight">
                The AI boundary
              </h2>
            </div>
            <div className="space-y-5 text-base leading-8 text-white/65">
              <p>
                HTML Docs does not train an HTML Docs model on private document
                content. AI features are different: when you use or enable one, the
                relevant prompt, document passage, transcript, image, or retrieved
                context may be sent to the configured inference provider.
              </p>
              <p>
                As of this page’s review date, OpenAI states that API inputs and
                outputs are not used for model training by default, and Anthropic
                states the same for its commercial offerings unless a customer opts
                in or submits material through an applicable feedback program. Those
                providers control their own retention, abuse-monitoring, and policy
                exceptions, so their current terms remain part of the boundary.
              </p>
              <p className="text-sm text-white/45">
                If content must never leave the core HTML Docs processors, do not use
                AI-dependent features for that content.
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <h2 className="font-serif text-4xl font-semibold tracking-tight">
              Data privacy FAQ
            </h2>
            <div className="mt-7 divide-y divide-border border-y border-border">
              {faqs.map((faq, index) => (
                <details key={faq.question} className="py-5" open={index === 0}>
                  <summary className="cursor-pointer list-none font-semibold">
                    {faq.question}
                  </summary>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-muted/25">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <h2 className="font-serif text-3xl font-semibold tracking-tight">
              Policies and supporting references
            </h2>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">
              This page explains the product boundary in plain language. The formal
              Privacy Policy and Terms of Service control where they differ.
            </p>
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              {[
                ['/privacy', 'Privacy Policy'],
                ['/security', 'Security and publishing controls'],
                ['https://supabase.com/docs/guides/database/postgres/row-level-security', 'Supabase row-level security'],
                ['https://supabase.com/docs/guides/deployment/shared-responsibility-model', 'Supabase shared responsibility'],
                ['https://openai.com/business-data/', 'OpenAI business data privacy'],
                ['https://privacy.anthropic.com/en/articles/7996885-how-do-you-use-personal-data-in-model-training', 'Anthropic commercial data and training'],
              ].map(([href, label]) => {
                const external = href.startsWith('http')
                const className =
                  'inline-flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-sm font-semibold hover:bg-muted/40'
                return external ? (
                  <a key={href} href={href} target="_blank" rel="noreferrer" className={className}>
                    {label}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </a>
                ) : (
                  <Link key={href} href={href} className={className}>
                    {label}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                )
              })}
            </div>
            <p className="mt-8 text-sm leading-7 text-muted-foreground">
              Have a privacy question or deletion request?{' '}
              <Link href="/support" className="font-semibold text-accent">
                Contact support
              </Link>
              .
            </p>
          </div>
        </section>
      </article>

      <SiteFooter />
    </main>
  )
}
