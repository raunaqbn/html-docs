import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, Download, ExternalLink, Timer } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'
import protocol from '@/public/research/html-artifact-sharing-benchmark-2026.json'

const title = 'Open HTML Artifact Sharing Benchmark Protocol 2026 | HTML Docs'
const description =
  'A vendor-neutral, reproducible protocol for testing ten parts of an HTML artifact sharing workflow, with a frozen HTML fixture and downloadable evidence scorecard.'
const path = '/guides/html-artifact-sharing-benchmark'
const citation = protocol.citation

export const metadata: Metadata = createPageMetadata({
  title,
  description,
  path,
  keywords: ['HTML artifact sharing benchmark', 'AI artifact benchmark', 'HTML collaboration comparison'],
  type: 'article',
})

export const revalidate = 86400

const criteria = [
  { id: 'B1', name: 'Durable URL', test: 'Publish a revision and confirm the original HTTPS URL still resolves to the current artifact.' },
  { id: 'B2', name: 'Rendered review', test: 'Open the artifact signed out and complete its primary interaction without downloading a file.' },
  { id: 'B3', name: 'Contextual feedback', test: 'Attach feedback to a section or passage, reload, and confirm that the context is preserved.' },
  { id: 'B4', name: 'Version recovery', test: 'Create two revisions, identify both, and restore or export the earlier state.' },
  { id: 'B5', name: 'Agent read and update', test: 'Use a documented API, CLI, or MCP interface to read state and update one defined region.' },
  { id: 'B6', name: 'Access control', test: 'Verify the declared public, unlisted, or restricted state in a separate signed-out session.' },
  { id: 'B7', name: 'Sharing metadata', test: 'Record the canonical URL, robots directive, title, description, and preview image exposed by the page.' },
  { id: 'B8', name: 'Portability', test: 'Export the artifact and verify that its meaningful content remains usable outside the product.' },
  { id: 'B9', name: 'Setup time', test: 'Measure from a clean start until a second person can open the first reviewable URL.' },
  { id: 'B10', name: 'Price transparency', test: 'Record the tested plan, price source URL, access date, and any limit encountered during the run.' },
] as const

const scoreLevels = [
  { score: 2, label: 'Reproducible pass', meaning: 'The test succeeds through a documented, generally available workflow and the evidence is saved.' },
  { score: 1, label: 'Qualified pass', meaning: 'The outcome is possible, but requires a documented workaround, higher plan, or material side channel.' },
  { score: 0, label: 'Not verified', meaning: 'The capability is absent, the test fails, or the available evidence is insufficient.' },
] as const

export default function HtmlArtifactSharingBenchmarkPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: 'Open HTML Artifact Sharing Benchmark Protocol 2026',
            description,
            mainEntityOfPage: `${SITE_URL}${path}`,
            author: { '@type': 'Person', name: protocol.author },
            publisher: { '@type': 'Organization', name: protocol.publisher, url: SITE_URL },
            datePublished: protocol.published_at,
            dateModified: protocol.updated_at,
            citation,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: 'Open HTML Artifact Sharing Benchmark Protocol 2026',
            description,
            url: `${SITE_URL}${path}`,
            creator: { '@type': 'Person', name: protocol.author },
            publisher: { '@type': 'Organization', name: protocol.publisher, url: SITE_URL },
            datePublished: protocol.published_at,
            dateModified: protocol.updated_at,
            version: protocol.version,
            citation,
            license: 'https://creativecommons.org/publicdomain/zero/1.0/',
            isAccessibleForFree: true,
            distribution: [
              { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: protocol.json_url },
              { '@type': 'DataDownload', encodingFormat: 'text/markdown', contentUrl: protocol.markdown_url },
              { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: protocol.scorecard_url },
              { '@type': 'DataDownload', encodingFormat: 'text/html', contentUrl: protocol.fixture_url },
              { '@type': 'DataDownload', encodingFormat: 'application/schema+json', contentUrl: protocol.result_schema_url },
              { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: protocol.result_example_url },
              { '@type': 'DataDownload', encodingFormat: 'text/markdown', contentUrl: protocol.run_template_url },
              { '@type': 'DataDownload', encodingFormat: 'application/x-bibtex', contentUrl: protocol.bibtex_url },
              { '@type': 'DataDownload', encodingFormat: 'text/x-citation-file-format', contentUrl: protocol.citation_file_url },
            ],
          },
        ]}
      />
      <AppNav />
      <article>
        <header className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-5xl px-6 py-14 sm:px-8 md:py-20">
            <nav aria-label="Breadcrumb" className="text-xs text-white/45">
              <Link href="/guides" className="hover:text-white">Guides</Link>
              <span aria-hidden="true"> / </span>
              <span>Open benchmark protocol</span>
            </nav>
            <p className="mt-8 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">Vendor-neutral protocol · version {protocol.version}</p>
            <h1 className="mt-4 max-w-4xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              Test an HTML artifact handoff with evidence—not feature claims.
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
              Ten repeatable tests cover publishing, review, recovery, automation, access, portability, setup time, and price transparency. This release publishes the protocol, frozen fixture, blank scorecard, and machine-validatable result format; it does not claim vendor results.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3 text-sm text-white/55">
              <span>By {protocol.author}</span><span aria-hidden="true">·</span>
              <time dateTime={protocol.published_at}>August 31, 2026</time><span aria-hidden="true">·</span>
              <span>Updated October 19, 2026</span><span aria-hidden="true">·</span>
              <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer" className="underline underline-offset-4">CC0 1.0</a>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/research/html-artifact-sharing-benchmark-scorecard-2026.csv" download className="inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f]">
                <Download className="size-4" aria-hidden="true" /> Download blank scorecard
              </a>
              <a href="/research/html-artifact-sharing-benchmark-2026.json" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download protocol JSON
              </a>
              <a href="/research/html-artifact-sharing-benchmark-2026.md" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download protocol Markdown
              </a>
              <a href="/research/html-artifact-sharing-benchmark-fixture-2026.html" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download frozen fixture
              </a>
              <a href="/research/html-artifact-sharing-benchmark-run-template-2026.md" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download run worksheet
              </a>
            </div>
          </div>
        </header>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[1.1fr_.9fr] md:py-20">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Methodology</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold">One artifact, three roles, one evidence bar.</h2>
              <ol className="mt-6 space-y-4 text-sm leading-7 text-muted-foreground">
                <li><strong className="text-foreground">1. Use the frozen test artifact.</strong> Download the versioned fixture and verify its SHA-256 checksum before every run. It includes headings, a table, a link, an image alternative, a stable update region, sharing metadata, and one interaction.</li>
                <li><strong className="text-foreground">2. Start clean.</strong> Record the product, plan, date, browser, region, and whether an account or payment method is required.</li>
                <li><strong className="text-foreground">3. Test three roles.</strong> Repeat as publisher, signed-out reviewer, and API, CLI, or MCP client where supported.</li>
                <li><strong className="text-foreground">4. Save primary evidence.</strong> Capture the tested URL, elapsed time, response or screenshot, documentation URL, and limitation for every score.</li>
                <li><strong className="text-foreground">5. Recheck volatile facts.</strong> Verify prices and plan limits on the access date; never carry them forward without a fresh source.</li>
              </ol>
            </div>
            <aside className="rounded-2xl border border-border bg-muted/30 p-6">
              <Timer className="size-5 text-accent" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-2xl font-semibold">Timing boundary</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Start the clock before account setup, installation, or upload. Stop when a second person can open the first reviewable URL. Record human waiting time separately from active setup time.</p>
              <h3 className="mt-6 text-sm font-semibold">Required disclosure</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Name the tester’s relationship to every evaluated product. HTML Docs results must be labeled first-party and should not be used as independent validation.</p>
            </aside>
          </div>
        </section>

        <section className="border-b border-border bg-muted/20">
          <div className="mx-auto grid max-w-5xl gap-8 px-6 py-14 sm:px-8 md:grid-cols-[1fr_auto] md:items-center md:py-20">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Frozen fixture</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold">Run every product against the exact same file.</h2>
              <p className="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground">Fixture HASB-2026-F1 is dependency-free and 5,047 bytes. It provides a stable paragraph for comments and agent updates, required semantic elements, explicit sharing metadata, an accessible image alternative, and a deterministic button interaction.</p>
              <code className="mt-5 block overflow-x-auto rounded-xl border border-border bg-background p-4 text-xs leading-6">SHA-256 fe6f01956e9ac8e8424872bb40d862e5852d9ff3d28d359066045aed45dc3fb8</code>
            </div>
            <div className="flex flex-col gap-3">
              <a href="/research/html-artifact-sharing-benchmark-fixture-2026.html" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-lg bg-foreground px-5 py-3 text-sm font-semibold text-background">
                Open rendered fixture <ExternalLink className="size-4" aria-hidden="true" />
              </a>
              <a href="/research/html-artifact-sharing-benchmark-fixture-2026.html" download className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-5 py-3 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download HTML
              </a>
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-muted/20">
          <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">The protocol</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">Ten tests. Twenty possible points.</h2>
            <div className="mt-9 grid gap-4 md:grid-cols-2">
              {criteria.map((criterion) => (
                <article key={criterion.id} className="rounded-2xl border border-border bg-background p-6">
                  <span className="font-mono text-xs font-bold text-accent">{criterion.id}</span>
                  <h3 className="mt-3 font-serif text-2xl font-semibold">{criterion.name}</h3>
                  <p className="mt-3 flex gap-3 text-sm leading-6 text-muted-foreground"><CheckCircle2 className="mt-1 size-4 shrink-0 text-accent" aria-hidden="true" />{criterion.test}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-5xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Scoring</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">Conservative by default.</h2>
            <div className="mt-7 grid gap-4 md:grid-cols-3">
              {scoreLevels.map((level) => (
                <article key={level.score} className="rounded-2xl border border-border p-6">
                  <p className="font-mono text-3xl font-bold text-accent">{level.score}</p>
                  <h3 className="mt-3 font-semibold">{level.label}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{level.meaning}</p>
                </article>
              ))}
            </div>
            <p className="mt-6 text-sm leading-6 text-muted-foreground">Do not rank products with missing evidence. Publish the individual test records, plan constraints, and access dates beside any aggregate.</p>
          </div>
        </section>

        <section className="border-b border-border bg-muted/20">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[1fr_1fr] md:py-20">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Portable results</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold">Publish evidence in a format others can check.</h2>
              <p className="mt-4 text-sm leading-7 text-muted-foreground">
                The draft 2020-12 JSON Schema requires all ten criterion IDs exactly once, binds each score to its status, requires evidence for a pass, preserves the tested plan and environment, and makes the tester relationship explicit. The downloadable example is intentionally blank and contains no vendor result.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="/research/html-artifact-sharing-benchmark-run-template-2026.md" download className="inline-flex items-center gap-2 rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background">
                  <Download className="size-4" aria-hidden="true" /> Record a benchmark run
                </a>
                <a href="/research/html-artifact-sharing-benchmark-result-example-2026.json" download className="inline-flex items-center gap-2 rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background">
                  <Download className="size-4" aria-hidden="true" /> Start with valid JSON
                </a>
                <a href="/research/html-artifact-sharing-benchmark-result-schema-2026.json" download className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold">
                  <Download className="size-4" aria-hidden="true" /> Download schema
                </a>
              </div>
            </div>
            <aside className="rounded-2xl border border-border bg-background p-6">
              <h3 className="text-sm font-semibold">Validate a completed result</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Download the schema beside your result, then run the pinned validator.</p>
              <pre className="mt-4 overflow-x-auto rounded-lg bg-[#11130f] p-4 text-[11px] leading-5 text-[#d8ff45]"><code>{`npx --yes \\
  --package=ajv-cli@5.0.0 \\
  --package=ajv-formats@3.0.1 \\
  ajv validate --spec=draft2020 \\
  -c ajv-formats \\
  -s html-artifact-sharing-benchmark-result-schema-2026.json \\
  -d your-result.json`}</code></pre>
            </aside>
          </div>
        </section>

        <section className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-5xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#d8ff45]">Citation</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">Reuse the protocol with attribution.</h2>
            <code className="mt-6 block overflow-x-auto rounded-xl border border-white/15 bg-black/30 p-5 text-sm leading-7 text-[#d8ff45]">{citation}</code>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href="/research/html-artifact-sharing-benchmark-2026.bib" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download BibTeX
              </a>
              <a href="/research/html-artifact-sharing-benchmark-2026.cff" download className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold">
                <Download className="size-4" aria-hidden="true" /> Download CFF
              </a>
              <a href="https://json-schema.org/draft/2020-12/json-schema-core.html" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold">
                JSON Schema 2020-12 source <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-12 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div><h2 className="font-serif text-2xl font-semibold">Need the deeper collaboration checks?</h2><p className="mt-2 text-sm text-muted-foreground">Use the 15-point checklist when review safety and agent continuity need a fuller audit.</p></div>
            <Link href="/guides/html-artifact-collaboration-checklist" className="inline-flex shrink-0 items-center gap-2 font-semibold text-accent">Open the checklist <ArrowRight className="size-4" aria-hidden="true" /></Link>
          </div>
        </section>
      </article>
      <SiteFooter />
    </main>
  )
}
