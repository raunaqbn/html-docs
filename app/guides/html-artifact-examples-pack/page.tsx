import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Download, ExternalLink, FileCode2, MessageSquareText, Quote } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'
import manifest from '@/public/research/html-artifact-examples-pack-2026.json'

const title = 'Open HTML Artifact Examples Pack 2026 | HTML Docs'
const description =
  'Five reproducible, single-file HTML examples with before and after files, transparent review prompts, revision notes, and one verifiable download bundle.'
const path = '/guides/html-artifact-examples-pack'
const { markdown: markdownCitation, html: htmlCitation } = manifest.citation

export const metadata: Metadata = createPageMetadata({
  title,
  description,
  path,
  keywords: ['HTML artifact examples', 'AI generated HTML examples', 'HTML review workflow'],
  type: 'article',
})

export const revalidate = 86400

const examples = [
  {
    id: 'roadmap',
    title: 'Product roadmap',
    use: 'A leadership-ready roadmap with priorities, owners, confidence, and decision dates.',
    review: 'Make ownership and uncertainty scannable without turning the page into a project-management app.',
    revision: 'Added owner labels, confidence states, and a decision-needed callout.',
  },
  {
    id: 'incident-retrospective',
    title: 'Incident retrospective',
    use: 'A blameless operational summary with impact, timeline, causes, and follow-up actions.',
    review: 'Separate observed facts from causes and make every follow-up action accountable.',
    revision: 'Split evidence from analysis and added owners plus due dates to each action.',
  },
  {
    id: 'api-integration-guide',
    title: 'API integration guide',
    use: 'A compact developer guide with prerequisites, a request example, and failure handling.',
    review: 'Help a first-time integrator reach a successful request without guessing hidden prerequisites.',
    revision: 'Added copyable setup steps, response expectations, and a troubleshooting table.',
  },
  {
    id: 'research-comparison',
    title: 'Research comparison',
    use: 'A source-aware comparison that keeps claims, evidence dates, and limitations visible.',
    review: 'Make the evidence trail as easy to inspect as the recommendation.',
    revision: 'Added source dates, confidence notes, and an explicit limitations section.',
  },
  {
    id: 'customer-onboarding',
    title: 'Customer onboarding plan',
    use: 'A shared 30-day rollout plan with milestones, success signals, and escalation paths.',
    review: 'Clarify who owns each handoff and how the team knows the rollout is healthy.',
    revision: 'Added accountable roles, measurable exit criteria, and escalation contacts.',
  },
] as const

export default function HtmlArtifactExamplesPackPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          name: title,
          description,
          url: `${SITE_URL}${path}`,
          creator: { '@type': 'Person', name: manifest.author },
          publisher: { '@type': 'Organization', name: manifest.publisher, url: SITE_URL },
          datePublished: manifest.published_at,
          dateModified: manifest.updated_at,
          version: manifest.version,
          citation: manifest.citation.plain,
          license: 'https://creativecommons.org/publicdomain/zero/1.0/',
          isAccessibleForFree: true,
          distribution: [
            {
              '@type': 'DataDownload',
              encodingFormat: 'application/zip',
              contentUrl: manifest.bundle_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'application/json',
              contentUrl: manifest.json_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'text/markdown',
              contentUrl: manifest.markdown_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'application/schema+json',
              contentUrl: manifest.schema_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'application/x-bibtex',
              contentUrl: manifest.bibtex_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'text/x-citation-file-format',
              contentUrl: manifest.citation_file_url,
            },
            {
              '@type': 'DataDownload',
              encodingFormat: 'text/plain',
              contentUrl: manifest.checksum_manifest_url,
            },
          ],
        }}
      />
      <AppNav />
      <section className="border-b border-border bg-[#11130f] text-white">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 md:py-24">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
            Open examples pack · version {manifest.version}
          </p>
          <h1 className="mt-5 max-w-4xl font-sans text-[clamp(2.25rem,5vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
            Five HTML artifacts. Every revision is inspectable.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
            Download the source, open the revised result, and inspect the exact review prompt and change summary. No accounts, generated testimonials, or hidden methodology.
          </p>
          <p className="mt-4 text-sm leading-6 text-white/55">
            By {manifest.author} · Published 30 Aug. 2026 · Updated 24 Oct. 2026 ·{' '}
            <a
              href="https://creativecommons.org/publicdomain/zero/1.0/"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-white/30 underline-offset-4 hover:text-white"
            >
              CC0 1.0
            </a>
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="/research/html-artifact-examples-pack-2026.zip"
              download
              className="inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-4 py-2.5 text-sm font-semibold text-[#11130f]"
            >
              <Download className="size-4" aria-hidden="true" />
              Download complete pack
            </a>
            <a
              href="/research/html-artifact-examples-pack-2026.json"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download manifest
            </a>
            <a
              href="/research/html-artifact-examples-pack-schema-2026.json"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download JSON Schema
            </a>
            <a
              href="/research/html-artifact-examples-pack-2026.md"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download Markdown
            </a>
            <a
              href="/research/html-artifact-examples-pack-2026.bib"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download BibTeX
            </a>
            <a
              href="/research/html-artifact-examples-pack-2026.cff"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download CFF
            </a>
            <a
              href="/research/html-artifact-examples-pack-2026.sha256"
              download
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              Download checksums
            </a>
            <Link
              href="/guides/html-artifact-collaboration-checklist"
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Use the evaluation checklist <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
          <div className="grid gap-5 lg:grid-cols-2">
            {examples.map((example, index) => (
              <article key={example.id} className="rounded-2xl border border-border bg-card p-6 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">
                  Example {String(index + 1).padStart(2, '0')}
                </p>
                <h2 className="mt-3 font-serif text-2xl font-semibold">{example.title}</h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{example.use}</p>
                <div className="mt-5 rounded-xl bg-muted/50 p-4">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-foreground">
                    <MessageSquareText className="size-4 text-accent" aria-hidden="true" />
                    Demonstration review prompt
                  </p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{example.review}</p>
                  <p className="mt-3 text-sm leading-6"><strong>Revision:</strong> {example.revision}</p>
                </div>
                <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
                  <a
                    href={`/research/html-artifact-examples/${example.id}-source.html`}
                    download
                    className="inline-flex items-center gap-1.5 text-accent hover:text-accent-deep"
                  >
                    <FileCode2 className="size-4" aria-hidden="true" /> Source HTML
                  </a>
                  <a
                    href={`/research/html-artifact-examples/${example.id}-revised.html`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-accent hover:text-accent-deep"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" /> Revised result
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 sm:px-8 md:grid-cols-[1fr_1.2fr] md:py-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">Reproducible by design</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">What each example includes</h2>
          </div>
          <ul className="grid gap-3 text-sm leading-6 text-muted-foreground sm:grid-cols-2">
            <li className="rounded-xl border border-border bg-background p-4">A portable, dependency-free source HTML file.</li>
            <li className="rounded-xl border border-border bg-background p-4">A revised HTML result at a stable public URL.</li>
            <li className="rounded-xl border border-border bg-background p-4">A clearly labeled demonstration review prompt.</li>
            <li className="rounded-xl border border-border bg-background p-4">One ZIP bundle plus a validated manifest, JSON Schema, and SHA-256 checksums.</li>
          </ul>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[1fr_1.2fr] md:py-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">Methodology and citation</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">Built to be checked—and cited</h2>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Each synthetic example starts with a dependency-free source HTML file. A clearly labeled demonstration review prompt identifies one testable weakness. The revised file addresses only that prompt so readers can inspect the change without a fabricated customer, reviewer, or outcome.
            </p>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              The complete ZIP keeps the ten examples, a plain-language README, and an internal checksum manifest together. The public manifest also records the bundle digest, so readers can verify the archive before extracting it.
            </p>
            <div className="mt-5 rounded-xl border border-border bg-card p-5">
              <p className="text-xs font-bold uppercase tracking-[.12em] text-foreground">Verify the complete pack</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Verify the downloaded archive, extract it, then verify every included source, revision, and README:
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-muted/50 p-4 text-xs leading-5 text-muted-foreground"><code>{`shasum -a 256 html-artifact-examples-pack-2026.zip
unzip html-artifact-examples-pack-2026.zip
cd html-artifact-examples-pack-2026
shasum -a 256 -c CHECKSUMS.sha256`}</code></pre>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                Validate the public manifest against the pinned draft 2020-12 schema:
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-muted/50 p-4 text-xs leading-5 text-muted-foreground"><code>{`npx --yes --package=ajv-cli@5.0.0 --package=ajv-formats@3.0.1 \\
  ajv validate --spec=draft2020 -c ajv-formats \\
  -s html-artifact-examples-pack-schema-2026.json \\
  -d html-artifact-examples-pack-2026.json`}</code></pre>
            </div>
          </div>
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-foreground">
                <Quote className="size-4 text-accent" aria-hidden="true" /> Markdown citation
              </p>
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-5 text-muted-foreground"><code>{markdownCitation}</code></pre>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-foreground">
                <Quote className="size-4 text-accent" aria-hidden="true" /> HTML citation
              </p>
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 text-xs leading-5 text-muted-foreground"><code>{htmlCitation}</code></pre>
            </div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}
