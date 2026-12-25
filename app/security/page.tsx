import Link from 'next/link'
import {
  ArrowRight,
  Code2,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { createPageMetadata } from '@/lib/seo'

const faqs = [
  {
    question: 'Are standalone published pages indexed by default?',
    answer:
      'No. A standalone page is noindex by default. Its owner must explicitly list it in Artifacts and open it to search indexing. Obvious test and QA slugs remain excluded.',
  },
  {
    question: 'Does a noindex page become private?',
    answer:
      'No. Noindex controls search discovery, not access. Anyone who has a public published URL may still open it. Use private access for confidential material.',
  },
  {
    question: 'Can published HTML execute JavaScript?',
    answer:
      'Yes. Published artifacts can preserve browser interactions and scripts. Treat HTML as executable code, review it before publishing, and never embed credentials or private secrets.',
  },
  {
    question: 'Does webdocs claim a compliance certification?',
    answer:
      'This page does not claim SOC 2, ISO 27001, HIPAA, or another certification. Enterprise buyers should validate required controls during rollout planning.',
  },
]

export const metadata = createPageMetadata({
  title: 'Security and Publishing Controls — webdocs',
  description:
    'Understand webdocs visibility, search indexing, executable HTML, access controls, sharing links, and enterprise governance before you publish.',
  path: '/security',
  keywords: ['webdocs security', 'HTML publishing privacy', 'AI artifact access controls'],
})

export const revalidate = 3600

export default function SecurityPage() {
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

      <section className="border-b border-border bg-[#11130f] text-white">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 md:py-24">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#d8ff45]">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Security and trust
          </div>
          <h1 className="mt-6 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
            Know what a link means before you publish it.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
            webdocs supports private collaboration, link sharing, and public
            publishing. These controls solve different problems. This page
            explains the boundaries plainly—including the risks of executable HTML.
          </p>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: LockKeyhole,
              title: 'Private',
              body: 'Authentication and document or workspace permissions control access.',
            },
            {
              icon: KeyRound,
              title: 'Shared by link',
              body: 'The URL or token is the access secret. Keep it out of public channels.',
            },
            {
              icon: EyeOff,
              title: 'Published, noindex',
              body: 'Anyone with the URL can open it, but search indexing is disabled by default.',
            },
            {
              icon: ShieldCheck,
              title: 'Public and listed',
              body: 'The owner explicitly opts into Artifacts discovery and search indexing.',
            },
          ].map((item) => (
            <article key={item.title} className="bg-background p-6">
              <item.icon className="size-5 text-accent" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-2xl font-semibold">{item.title}</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-8 md:py-20 lg:grid-cols-[.85fr_1.15fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">
              Executable content
            </p>
            <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
              Treat HTML as code, because it is.
            </h2>
          </div>
          <div className="space-y-5 text-base leading-8 text-muted-foreground">
            <p>
              Published HTML can include JavaScript, remote assets, forms, and
              interactive libraries. That flexibility is why an AI artifact can be
              more useful than a screenshot—and why the source deserves review.
            </p>
            <p>
              The block editor uses Shadow DOM to contain styles and removes
              script tags when rendering. The content still shares the app’s
              origin. Present loads a same-origin page in an iframe without a
              sandbox. Published HTML on the webdocs domain can also run scripts
              on that origin. Avoid opening or publishing untrusted HTML.
            </p>
            <p>
              The default Content Security Policy restricts base URLs, framing
              and form submissions to the same origin and blocks embedded
              objects. It does not restrict script sources.
            </p>
            <p>
              Standard document review links have no automatic expiry. Set the
              document to private to end general link access. Check collaborator
              permissions separately and unpublish any public copies.
            </p>
            <p>
              To report abuse or request a takedown, email{' '}
              <a className="underline" href="mailto:support@html-docs.com">support@html-docs.com</a>{' '}
              with a description and the public page address. Omit private
              links, access tokens and sensitive content.
            </p>
            <p>
              Publish only content you trust. Remove API keys, credentials, private
              datasets, internal endpoints, and any secret embedded in markup or
              scripts. A browser-delivered secret is not a secret.
            </p>
            <div className="rounded-xl border border-border bg-muted/30 p-5">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Code2 className="size-4" aria-hidden="true" />
                Practical boundary
              </div>
              <p className="mt-2 text-sm leading-6">
                Use webdocs for reviewable artifacts. Use a production deployment
                platform and your normal application-security process for software
                with backend services, sensitive runtime data, or uptime requirements.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-muted/25">
        <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
          <h2 className="font-serif text-4xl font-semibold tracking-tight">
            Team and enterprise controls
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              ['Roles and permissions', 'Separate owner, editor, commenter, and viewer responsibilities around documents and folders.'],
              ['Workspace boundaries', 'Keep governed company documents inside a shared workspace rather than personal libraries.'],
              ['Domain controls', 'Verify company domains and apply external-sharing rules to enterprise workflows.'],
              ['SAML SSO', 'Connect a supported SAML 2.0 identity provider for managed employee access.'],
              ['Audit events', 'Record workspace, membership, identity, and sharing changes for administrator review.'],
              ['Private sites', 'Require authenticated folder access and return noindex, nofollow headers with private caching.'],
            ].map(([heading, body]) => (
              <article key={heading} className="rounded-xl border border-border bg-background p-5">
                <h3 className="font-semibold">{heading}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
              </article>
            ))}
          </div>
          <Link
            href="/enterprise"
            className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:text-accent-deep"
          >
            Review enterprise rollout controls <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
          <h2 className="font-serif text-4xl font-semibold tracking-tight">
            Security and indexing FAQ
          </h2>
          <div className="mt-7 divide-y divide-border border-y border-border">
            {faqs.map((faq) => (
              <details key={faq.question} className="py-5">
                <summary className="cursor-pointer list-none font-semibold">
                  {faq.question}
                </summary>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 text-sm leading-6 text-muted-foreground">
            Planning a governed rollout? Use the{' '}
            <Link href="/enterprise#contact" className="font-semibold text-accent">
              enterprise contact form
            </Link>{' '}
            to discuss your identity, access, retention, and review requirements.
          </p>
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}
