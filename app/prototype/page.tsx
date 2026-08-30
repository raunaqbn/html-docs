import type { Metadata } from 'next'
import Link from 'next/link'
import { HtmlDocsLogo } from '@/components/html-docs-logo'
import styles from './prototype.module.css'

const CLAUDE_CONNECTOR_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'

export const metadata: Metadata = {
  title: 'HTML Docs — Research-note landing prototype',
  description: 'A restrained editorial landing-page direction for HTML Docs.',
  robots: { index: false, follow: false },
}

const workflow = [
  { name: 'AI conversation', detail: 'Ask' },
  { name: 'HTML webpage', detail: 'Build' },
  { name: 'Shared drive', detail: 'Organize' },
  { name: 'Comments + versions', detail: 'Improve' },
]

const artifacts = [
  { name: 'product-brief.html', kind: 'Launch brief', updated: 'Today', status: 'In review' },
  { name: 'agent-research.html', kind: 'Research notes', updated: 'Yesterday', status: '12 comments' },
  { name: 'launch-plan.html', kind: 'Go-to-market', updated: '4 days ago', status: 'Shared' },
  { name: 'onboarding-flow.html', kind: 'Team guide', updated: '1 week ago', status: 'Private' },
]

const capabilities = [
  ['The webpage', 'Keep the design, structure, and interactions your AI created.'],
  ['The conversation', 'Move finished work out of chat without losing its context.'],
  ['The review', 'Collect comments on the page instead of in a separate thread.'],
  ['The history', 'Revise the same link and return to an earlier version when needed.'],
]

export default function PrototypePage() {
  return (
    <main className={styles.shell}>
      <div
        className={styles.contract}
        aria-hidden="true"
        dangerouslySetInnerHTML={{
          __html:
            '<!-- THESIS: Present HTML Docs as an artifact index, not a SaaS dashboard. OWN-WORLD: Warm white paper, black sans type, gray metadata, thin rules, one citron terminal mark, square controls. STORY: AI makes a webpage; HTML Docs keeps the page, review, and history together; the visitor opens a drive or connects an agent. FIRST VIEWPORT: Quiet 1100px header, left-aligned 760px proposition, and a four-stage workflow before the fold. FORM: Research-paper index; composition B; ruled-ledger staging; seed omitted because the user brief pinned the direction. -->',
        }}
      />

      <header className={styles.header}>
        <div className={styles.page}>
          <HtmlDocsLogo href="/prototype" size="sm" />
          <nav className={styles.nav} aria-label="Prototype navigation">
            <a href="#index">Index</a>
            <Link href="/plugins">Agents</Link>
            <Link href="/auth/login">Sign in</Link>
          </nav>
        </div>
      </header>

      <div className={styles.page}>
        <section className={styles.hero} aria-labelledby="prototype-heading">
          <p className={styles.kicker}>HTML Docs / shared webpage drive</p>
          <h1 id="prototype-heading">A shared drive for webpages made with AI.</h1>
          <p className={styles.lede}>
            Create, edit, review, and share webpages with your team and AI agents.
            Every page, comment, and version stays organized in one place.
          </p>
          <div className={styles.actions}>
            <Link href="/auth/sign-up" className={styles.primaryAction}>
              Open your artifact drive <span aria-hidden="true">→</span>
            </Link>
            <Link href="/plugins" className={styles.textLink}>
              Install for your AI agent <span aria-hidden="true">↗</span>
            </Link>
          </div>
          <p className={styles.heroNote}>Private by default. Ready to share when you are.</p>
        </section>

        <section className={styles.workflow} aria-labelledby="workflow-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionNumber}>01</p>
            <h2 id="workflow-heading">From conversation to shared work</h2>
          </div>
          <ol className={styles.flowList}>
            {workflow.map((step, index) => (
              <li key={step.name}>
                <span className={styles.flowName}>{step.name}</span>
                <span className={styles.flowDetail}>({step.detail.toLowerCase()})</span>
                {index < workflow.length - 1 && (
                  <span className={styles.flowArrow} aria-hidden="true">→</span>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section id="index" className={styles.section} aria-labelledby="index-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionNumber}>02</p>
            <div>
              <h2 id="index-heading">Your artifact drive</h2>
              <p>Illustrative example · Everything your AI creates, ordered and findable.</p>
            </div>
          </div>

          <div className={styles.ledger} role="table" aria-label="Example artifact drive">
            <div className={`${styles.ledgerRow} ${styles.ledgerHead}`} role="row">
              <span role="columnheader">Name</span>
              <span role="columnheader">Purpose</span>
              <span role="columnheader">Updated</span>
              <span role="columnheader">Status</span>
            </div>
            {artifacts.map((artifact, index) => (
              <div className={styles.ledgerRow} role="row" key={artifact.name}>
                <span className={styles.fileName} role="cell">
                  <span className={styles.rowIndex}>{String(index + 1).padStart(2, '0')}</span>
                  {artifact.name}
                </span>
                <span role="cell">{artifact.kind}</span>
                <span role="cell">{artifact.updated}</span>
                <span role="cell">{artifact.status}</span>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="reason-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionNumber}>03</p>
            <h2 id="reason-heading">Your AI&apos;s best work shouldn&apos;t be buried in chat.</h2>
          </div>
          <div className={styles.comparison}>
            <div>
              <p className={styles.meta}>In chat</p>
              <p>Long answers disappear into conversation. Review and sharing happen somewhere else.</p>
            </div>
            <div>
              <p className={styles.meta}>In HTML Docs</p>
              <p>A structured webpage with sections, visuals, comments, versions, and one link to share.</p>
            </div>
          </div>
          <Link href="/plugins#instinct" className={styles.textLink}>
            Connect your AI <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section className={styles.section} aria-labelledby="together-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionNumber}>04</p>
            <h2 id="together-heading">What stays together</h2>
          </div>
          <dl className={styles.capabilityList}>
            {capabilities.map(([term, description]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={styles.section} aria-labelledby="connect-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionNumber}>05</p>
            <div>
              <h2 id="connect-heading">Works with the tools you already use</h2>
              <p>Connect once, then ask your AI to turn its work into an HTML Docs page.</p>
            </div>
          </div>
          <div className={styles.toolRow}>
            <a href={CLAUDE_CONNECTOR_URL} target="_blank" rel="noreferrer">Claude ↗</a>
            <Link href="/plugins#chatgpt">ChatGPT ↗</Link>
            <Link href="/plugins#instinct">Instinct ↗</Link>
          </div>
          <p className={styles.proofNote}>
            Used by builders at{' '}
            <a href="https://www.ciridae.com/" target="_blank" rel="noreferrer">Ciridae</a>
            {' '}and{' '}
            <a href="https://utkrusht.ai/" target="_blank" rel="noreferrer">Utkrusht</a>.
          </p>
        </section>

        <figure className={styles.quote}>
          <blockquote>
            “I convert my client docs to clean shareable links now instead of sending HTML files.
            Clients just click and read.”
          </blockquote>
          <figcaption>
            Dhilip Subramanian ·{' '}
            <a href="https://x.com/sdhilip/status/2070160094629958029" target="_blank" rel="noreferrer">
              View source ↗
            </a>
          </figcaption>
        </figure>

        <section className={styles.close} aria-labelledby="close-heading">
          <p className={styles.meta}>HTML Docs</p>
          <h2 id="close-heading">Give the webpage a shared home.</h2>
          <Link href="/auth/sign-up" className={styles.primaryAction}>
            Open your artifact drive <span aria-hidden="true">→</span>
          </Link>
        </section>

        <footer className={styles.footer}>
          <span>HTML Docs</span>
          <span>Private by default · San Francisco · 2026</span>
          <span className={styles.footerLinks}>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </span>
        </footer>
      </div>
    </main>
  )
}
