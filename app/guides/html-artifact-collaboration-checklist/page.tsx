import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'

const title = 'HTML Artifact Collaboration Checklist 2026 | HTML Docs'
const description =
  'A reproducible 15-point checklist for evaluating HTML artifact sharing, review, versioning, provenance, concurrent updates, agent access, search controls, accessibility, and security.'
const path = '/guides/html-artifact-collaboration-checklist'

export const metadata: Metadata = createPageMetadata({
  title,
  description,
  path,
  keywords: [
    'HTML artifact collaboration checklist',
    'HTML sharing checklist',
    'AI artifact review',
  ],
  type: 'article',
})

export const revalidate = 86400

const checklist = [
  {
    id: 'A1',
    category: 'Access',
    criterion: 'Stable HTTPS URL',
    passSignal: 'The artifact opens at one durable HTTPS URL after revisions.',
    evidence: 'Save the URL, publish a revision, and confirm the original URL still resolves.',
  },
  {
    id: 'A2',
    category: 'Access',
    criterion: 'Explicit access mode',
    passSignal: 'Public, unlisted, and restricted states are distinguishable before sharing.',
    evidence: 'Record the selected state and test it in a signed-out browser.',
  },
  {
    id: 'A3',
    category: 'Access',
    criterion: 'Rendered browser view',
    passSignal: 'A reviewer can use the artifact without downloading or running local files.',
    evidence: 'Open the link on a second device and test its primary interaction.',
  },
  {
    id: 'R1',
    category: 'Review',
    criterion: 'Contextual feedback',
    passSignal: 'Feedback can point to a section, element, or selected passage.',
    evidence: 'Leave a comment on one specific part and confirm its context survives reload.',
  },
  {
    id: 'R2',
    category: 'Review',
    criterion: 'Resolvable discussion',
    passSignal: 'Comments support replies and an explicit resolved or reopened state.',
    evidence: 'Reply, resolve the thread, reload, and reopen it.',
  },
  {
    id: 'R3',
    category: 'Review',
    criterion: 'Version recovery',
    passSignal: 'Prior versions are identifiable and can be inspected or restored.',
    evidence: 'Make two changes, identify both versions, and restore the first.',
  },
  {
    id: 'G1',
    category: 'Agent continuity',
    criterion: 'Machine-readable state',
    passSignal: 'A documented interface can read the artifact and its review state.',
    evidence: 'Save one successful API, CLI, or MCP response and its documentation URL.',
  },
  {
    id: 'G2',
    category: 'Agent continuity',
    criterion: 'Scoped updates',
    passSignal: 'Automation can update a defined region without republishing unrelated content.',
    evidence: 'Change one region and confirm an unrelated region is byte-for-byte unchanged.',
  },
  {
    id: 'G3',
    category: 'Agent continuity',
    criterion: 'Durable identifiers',
    passSignal: 'The document and editable regions keep stable identifiers across revisions.',
    evidence: 'Compare identifiers before and after an update and record any remapping.',
  },
  {
    id: 'G4',
    category: 'Agent continuity',
    criterion: 'Concurrent update safety',
    passSignal: 'Parallel edits merge safely or a stale write is rejected before it overwrites newer work.',
    evidence: 'Open two clients at the same revision, save independent edits, then attempt one stale write and confirm the system preserves both accepted changes or surfaces an explicit conflict.',
    source: {
      label: 'RFC 9110 conditional requests',
      url: 'https://www.rfc-editor.org/rfc/rfc9110.html#section-13',
    },
  },
  {
    id: 'P1',
    category: 'Provenance',
    criterion: 'Authorship and revision provenance',
    passSignal: 'Each tested revision records a stable identifier, generation time, and responsible human or software agent.',
    evidence: 'Publish one change, then save the revision identifier, timestamp, and attributable actor or agent from the UI or machine-readable history.',
    source: {
      label: 'W3C PROV-O',
      url: 'https://www.w3.org/TR/prov-o/',
    },
  },
  {
    id: 'T1',
    category: 'Trust and discovery',
    criterion: 'Indexing intent',
    passSignal: 'Canonical URL and index or noindex intent are visible and consistent.',
    evidence: 'Inspect the canonical link and robots directive on the rendered page.',
    source: {
      label: 'Google canonical guidance',
      url: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    },
  },
  {
    id: 'T2',
    category: 'Trust and discovery',
    criterion: 'Share preview metadata',
    passSignal: 'Title, description, image, and canonical page URL are declared for sharing.',
    evidence: 'Inspect the Open Graph properties and validate the image URL.',
    source: { label: 'Open Graph protocol', url: 'https://ogp.me/' },
  },
  {
    id: 'T3',
    category: 'Trust and discovery',
    criterion: 'Accessible reading path',
    passSignal: 'Headings, landmarks, keyboard use, contrast, and text alternatives are tested.',
    evidence: 'Run keyboard and automated checks, then record remaining manual findings.',
    source: { label: 'WCAG 2.2', url: 'https://www.w3.org/TR/WCAG22/' },
  },
  {
    id: 'T4',
    category: 'Trust and discovery',
    criterion: 'Active content boundary',
    passSignal: 'Scripts and embedded resources run inside a documented security boundary.',
    evidence: 'Record the content policy or isolation model and test one blocked resource.',
    source: {
      label: 'OWASP CSP guidance',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html',
    },
  },
] as const

const sourceLinks = [
  {
    label: 'Google Search: canonical URLs',
    url: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    use: 'Canonical selection and duplicate URL handling.',
  },
  {
    label: 'Google Search: robots meta tags',
    url: 'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
    use: 'Explicit index and noindex controls.',
  },
  {
    label: 'Open Graph protocol',
    url: 'https://ogp.me/',
    use: 'Minimum metadata for link previews.',
  },
  {
    label: 'W3C Web Content Accessibility Guidelines 2.2',
    url: 'https://www.w3.org/TR/WCAG22/',
    use: 'Accessibility success criteria and conformance.',
  },
  {
    label: 'W3C PROV-O: The PROV Ontology',
    url: 'https://www.w3.org/TR/prov-o/',
    use: 'Interoperable attribution of entities and revisions to human or software agents.',
  },
  {
    label: 'IETF RFC 9110: Conditional Requests',
    url: 'https://www.rfc-editor.org/rfc/rfc9110.html#section-13',
    use: 'Preconditions and validators that prevent one client from overwriting another client’s parallel update.',
  },
  {
    label: 'OWASP Content Security Policy Cheat Sheet',
    url: 'https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html',
    use: 'Security boundaries for active HTML content.',
  },
] as const

const citation =
  'Naidu, Raunaq. “HTML Artifact Collaboration Checklist 2026.” HTML Docs, version 1.9, updated 20 Oct. 2026, https://www.html-docs.com/guides/html-artifact-collaboration-checklist.'
const markdownCitation =
  '[HTML Artifact Collaboration Checklist 2026](https://www.html-docs.com/guides/html-artifact-collaboration-checklist) — Raunaq Naidu, HTML Docs, version 1.9, updated 20 Oct. 2026.'
const htmlCitation =
  '<cite><a href="https://www.html-docs.com/guides/html-artifact-collaboration-checklist">HTML Artifact Collaboration Checklist 2026</a></cite> — Raunaq Naidu, HTML Docs, version 1.9, updated 20 Oct. 2026.'

export default function HtmlArtifactCollaborationChecklistPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: 'HTML Artifact Collaboration Checklist 2026',
            description,
            mainEntityOfPage: `${SITE_URL}${path}`,
            author: { '@type': 'Person', name: 'Raunaq Naidu' },
            publisher: { '@type': 'Organization', name: 'HTML Docs', url: SITE_URL },
            datePublished: '2026-08-04',
            dateModified: '2026-10-20',
            inLanguage: 'en-US',
            citation,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_URL}/guides` },
              {
                '@type': 'ListItem',
                position: 3,
                name: 'HTML Artifact Collaboration Checklist 2026',
                item: `${SITE_URL}${path}`,
              },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: 'HTML Artifact Collaboration Checklist 2026',
            description,
            url: `${SITE_URL}${path}`,
            creator: { '@type': 'Person', name: 'Raunaq Naidu' },
            publisher: { '@type': 'Organization', name: 'HTML Docs', url: SITE_URL },
            datePublished: '2026-08-04',
            dateModified: '2026-10-20',
            distribution: [
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/markdown',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-checklist-2026.md`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/csv',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-checklist-2026.csv`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-checklist-2026.json`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/x-bibtex',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-checklist-2026.bib`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/x-citation-file-format',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-checklist-2026.cff`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/markdown',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-audit-template-2026.md`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/schema+json',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-audit-schema-2026.json`,
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: `${SITE_URL}/research/html-artifact-collaboration-audit-example-2026.json`,
              },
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
              <span>Research checklist</span>
            </nav>
            <p className="mt-8 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
              Open evaluation framework · 2026 edition
            </p>
            <h1 className="mt-4 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              HTML Artifact Collaboration Checklist
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
              Fifteen reproducible checks for deciding whether a live HTML artifact is merely
              shareable—or ready for review, revision, automation, and responsible discovery.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3 text-sm text-white/55">
              <span>By Raunaq Naidu</span>
              <span aria-hidden="true">·</span>
              <time dateTime="2026-08-04">August 4, 2026</time>
              <span aria-hidden="true">·</span>
              <span>Version 1.9 · updated October 20</span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="/research/html-artifact-collaboration-checklist-2026.md"
                download
                className="inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] hover:bg-[#e5ff7c]"
              >
                <Download className="size-4" aria-hidden="true" /> Download Markdown
              </a>
              <a
                href="/research/html-artifact-collaboration-checklist-2026.csv"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download the CSV
              </a>
              <a
                href="/research/html-artifact-collaboration-checklist-2026.json"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download JSON
              </a>
              <a
                href="/research/html-artifact-collaboration-audit-template-2026.md"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download audit template
              </a>
              <a
                href="/research/html-artifact-collaboration-audit-schema-2026.json"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download audit schema
              </a>
              <a
                href="#methodology"
                className="inline-flex items-center rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                Read the methodology
              </a>
            </div>
          </div>
        </header>

        <section id="methodology" className="scroll-mt-20 border-b border-border">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[1.15fr_.85fr] md:py-20">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Methodology</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-tight">
                Test the workflow, not the feature list.
              </h2>
              <ol className="mt-6 space-y-4 text-sm leading-7 text-muted-foreground">
                <li><strong className="text-foreground">1. Use one representative artifact.</strong> Include headings, a table, a link, an image with alternative text, and one browser interaction.</li>
                <li><strong className="text-foreground">2. Test three roles.</strong> Repeat the workflow as publisher, signed-out reviewer, and API, CLI, or MCP client.</li>
                <li><strong className="text-foreground">3. Save evidence.</strong> Record the tested URL, date, screenshot or response, and documentation link for every result.</li>
                <li><strong className="text-foreground">4. Score conservatively.</strong> Award 2 for a reproducible pass, 1 for a documented workaround, and 0 when the capability is missing or unverified.</li>
              </ol>
            </div>
            <aside className="rounded-2xl border border-border bg-muted/30 p-6">
              <FileCheck2 className="size-5 text-accent" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-2xl font-semibold">Score interpretation</h2>
              <dl className="mt-5 space-y-4 text-sm">
                <div><dt className="font-semibold">26–30 · Collaboration-ready</dt><dd className="mt-1 text-muted-foreground">The workflow survives review and revision with little manual handoff.</dd></div>
                <div><dt className="font-semibold">17–25 · Shareable with gaps</dt><dd className="mt-1 text-muted-foreground">The artifact works, but feedback or automation still depends on side channels.</dd></div>
                <div><dt className="font-semibold">0–16 · Fragile handoff</dt><dd className="mt-1 text-muted-foreground">Treat the link as a preview, not a durable collaboration record.</dd></div>
              </dl>
              <a
                href="/research/html-artifact-collaboration-audit-example-2026.json"
                download
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:text-accent-deep"
              >
                <Download className="size-4" aria-hidden="true" /> Start from a valid JSON audit
              </a>
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="text-sm font-semibold">Validate a completed audit</h3>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  The schema enforces every criterion ID plus consistent score, status, and evidence states.
                </p>
                <pre className="mt-3 overflow-x-auto rounded-lg bg-[#11130f] p-3 text-[11px] leading-5 text-[#d8ff45]"><code>{`npx --yes \\
  --package=ajv-cli@5.0.0 \\
  --package=ajv-formats@3.0.1 \\
  ajv validate --spec=draft2020 \\
  -c ajv-formats \\
  -s html-artifact-collaboration-audit-schema-2026.json \\
  -d your-audit.json`}</code></pre>
              </div>
            </aside>
          </div>
        </section>

        <section className="border-b border-border bg-muted/20">
          <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">The checklist</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold">Fifteen checks. Thirty possible points.</h2>
              <p className="mt-4 leading-7 text-muted-foreground">Apply the same evidence threshold to every platform. A polished demo is not a pass unless the behavior can be reproduced.</p>
            </div>
            <div className="mt-9 grid gap-4 md:grid-cols-2">
              {checklist.map((item) => (
                <article key={item.id} className="rounded-2xl border border-border bg-background p-6">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-mono text-xs font-bold text-accent">{item.id}</span>
                    <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-bold uppercase tracking-[.1em] text-muted-foreground">{item.category}</span>
                  </div>
                  <h3 className="mt-4 font-serif text-2xl font-semibold">{item.criterion}</h3>
                  <p className="mt-3 flex gap-3 text-sm leading-6 text-foreground">
                    <Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden="true" />
                    <span><strong>Pass signal:</strong> {item.passSignal}</span>
                  </p>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground"><strong className="text-foreground">Evidence:</strong> {item.evidence}</p>
                  {'source' in item && item.source ? (
                    <a href={item.source.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-deep">
                      {item.source.label} <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[.9fr_1.1fr] md:py-20">
            <div>
              <ShieldCheck className="size-6 text-accent" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-3xl font-semibold">Standards and source notes</h2>
              <p className="mt-4 text-sm leading-7 text-muted-foreground">The collaboration checks are workflow tests. The discovery, accessibility, and security checks are anchored to the primary standards and official guidance below.</p>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {sourceLinks.map((source) => (
                <li key={source.url} className="py-4">
                  <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold hover:text-accent">
                    {source.label} <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{source.use}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-5xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#d8ff45]">Citation</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">Reuse the framework with attribution.</h2>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-white/60">The checklist, data files, and audit template may be quoted, adapted, or used in evaluations. Link to this page so readers can inspect the current method and source notes.</p>
            <code className="mt-6 block overflow-x-auto rounded-xl border border-white/15 bg-black/30 p-5 text-sm leading-7 text-[#d8ff45]">{citation}</code>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <article className="rounded-xl border border-white/15 bg-black/20 p-5">
                <h3 className="text-sm font-semibold text-white">Markdown attribution</h3>
                <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-white/65"><code>{markdownCitation}</code></pre>
              </article>
              <article className="rounded-xl border border-white/15 bg-black/20 p-5">
                <h3 className="text-sm font-semibold text-white">HTML attribution</h3>
                <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-white/65"><code>{htmlCitation}</code></pre>
              </article>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href="/research/html-artifact-collaboration-checklist-2026.bib"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download BibTeX
              </a>
              <a
                href="/research/html-artifact-collaboration-checklist-2026.cff"
                download
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10"
              >
                <Download className="size-4" aria-hidden="true" /> Download CFF
              </a>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-12 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-serif text-2xl font-semibold">Run the checklist on a real artifact.</h2>
              <p className="mt-2 text-sm text-muted-foreground">Publish a representative page, then keep the evidence beside the downloaded CSV.</p>
            </div>
            <Link href="/create" className="inline-flex shrink-0 items-center gap-2 font-semibold text-accent hover:text-accent-deep">
              Publish an HTML artifact <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </article>
      <SiteFooter />
    </main>
  )
}
