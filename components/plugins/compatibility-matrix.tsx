import matrix from '@/public/research/html-docs-agent-compatibility-matrix-2026.json'

const datasetJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Dataset',
  '@id': matrix.canonical_url,
  name: matrix.name,
  description:
    'Verified installation and compatibility paths for connecting HTML Docs to major AI clients through hosted MCP, plugins, and local installers.',
  url: matrix.canonical_url,
  creator: {
    '@type': 'Person',
    name: matrix.author,
  },
  publisher: {
    '@type': 'Organization',
    name: matrix.publisher,
    url: 'https://www.html-docs.com/',
  },
  datePublished: matrix.date_published,
  dateModified: matrix.date_modified,
  version: matrix.version,
  citation: matrix.citation,
  isAccessibleForFree: true,
  keywords: [
    'MCP compatibility',
    'AI agent publishing',
    'Claude MCP',
    'ChatGPT MCP',
    'Codex MCP',
    'Cursor MCP',
    'Meta Muse connectors',
  ],
  distribution: [
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: matrix.json_url,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl: matrix.csv_url,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'text/markdown',
      contentUrl: matrix.markdown_url,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/schema+json',
      contentUrl: matrix.schema_url,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/x-bibtex',
      contentUrl: matrix.bibtex_url,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'text/x-citation-file-format',
      contentUrl: matrix.citation_file_url,
    },
  ],
}

const downloadClass =
  'inline-flex min-h-10 items-center rounded-md border border-foreground/15 px-3.5 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'

export function CompatibilityMatrix() {
  return (
    <section id="compatibility-matrix" className="scroll-mt-6 border-t border-foreground/10 py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(datasetJsonLd).replace(/</g, '\\u003c'),
        }}
      />

      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">Compatibility matrix · 2026</p>
          <h2 className="mt-3 text-balance font-sans text-3xl font-semibold tracking-[-0.03em]">
            The shortest verified route for each AI client.
          </h2>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Compare hosted MCP, plugin, and installer paths. Every row links the exact product or vendor source used for verification; plan availability and workspace policy can still change.
          </p>
          <p className="mt-3 text-xs font-medium text-foreground">
            Maintained by {matrix.author} · Version {matrix.version} · Updated October 23, 2026
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href="/research/html-docs-agent-compatibility-matrix-2026.json" className={downloadClass}>
            Download JSON
          </a>
          <a href="/research/html-docs-agent-compatibility-matrix-2026.csv" className={downloadClass}>
            Download CSV
          </a>
          <a href="/research/html-docs-agent-compatibility-matrix-2026.md" className={downloadClass}>
            Markdown
          </a>
          <a href="/research/html-docs-agent-compatibility-matrix-schema-2026.json" className={downloadClass}>
            JSON Schema
          </a>
          <a href="/research/html-docs-agent-compatibility-matrix-2026.bib" className={downloadClass}>
            BibTeX
          </a>
          <a href="/research/html-docs-agent-compatibility-matrix-2026.cff" className={downloadClass}>
            CFF
          </a>
        </div>
      </div>

      <div className="mt-8 overflow-x-auto rounded-lg border border-foreground/10">
        <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
          <caption className="sr-only">HTML Docs setup and compatibility paths by AI client</caption>
          <thead className="border-b border-foreground/10 bg-muted/60 text-xs uppercase tracking-[0.08em] text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Client</th>
              <th className="px-4 py-3 font-semibold">Recommended path</th>
              <th className="px-4 py-3 font-semibold">Connection</th>
              <th className="px-4 py-3 font-semibold">Authentication</th>
              <th className="px-4 py-3 font-semibold">Support</th>
              <th className="px-4 py-3 font-semibold">Evidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-foreground/10">
            {matrix.clients.map((row) => (
              <tr key={row.client} className="align-top">
                <th className="px-4 py-4 font-semibold text-foreground">{row.client}</th>
                <td className="px-4 py-4 text-foreground">{row.recommended_path}</td>
                <td className="max-w-xs px-4 py-4">
                  <code className="break-all text-xs text-foreground">{row.connection}</code>
                </td>
                <td className="px-4 py-4 text-muted-foreground">{row.authentication}</td>
                <td className="max-w-sm px-4 py-4">
                  <span className="inline-flex rounded-full bg-citron-wash px-2.5 py-1 text-xs font-semibold text-foreground">
                    {row.support_level}
                  </span>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">{row.note}</p>
                </td>
                <td className="px-4 py-4">
                  <a
                    href={row.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
                  >
                    Primary source
                  </a>
                  <p className="mt-2 whitespace-nowrap text-xs text-muted-foreground">
                    Verified {row.verified_at}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div id="skill-mcp-pattern" className="mt-10 scroll-mt-6 rounded-xl border border-foreground/10 bg-muted/30 p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Reference pattern</p>
        <h3 className="mt-2 text-balance font-sans text-2xl font-semibold tracking-[-0.025em]">
          {matrix.composition_pattern.name}
        </h3>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
          {matrix.composition_pattern.summary}
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="rounded-lg border border-foreground/10 bg-background p-4">
            <p className="text-sm font-semibold">Skill: production judgment</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{matrix.composition_pattern.skill.role}</p>
            <code className="mt-4 block overflow-x-auto rounded-md bg-muted/60 px-3 py-2.5 text-xs text-foreground">
              {matrix.composition_pattern.skill.install}
            </code>
            <a
              href={matrix.composition_pattern.skill.source}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex text-xs font-medium underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
            >
              Inspect the MIT-licensed skill source
            </a>
          </article>

          <article className="rounded-lg border border-foreground/10 bg-background p-4">
            <p className="text-sm font-semibold">MCP: typed document operations</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{matrix.composition_pattern.mcp.role}</p>
            <code className="mt-4 block overflow-x-auto rounded-md bg-muted/60 px-3 py-2.5 text-xs text-foreground">
              {matrix.composition_pattern.mcp.endpoint}
            </code>
            <a
              href={matrix.composition_pattern.mcp.reference}
              className="mt-3 inline-flex text-xs font-medium underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
            >
              Read the MCP tool reference
            </a>
          </article>
        </div>

        <div className="mt-4 rounded-lg border border-foreground/10 bg-background p-4">
          <p className="text-sm font-semibold">One prompt that uses both layers</p>
          <blockquote className="mt-2 border-l-2 border-citron-mark pl-4 text-sm leading-6 text-muted-foreground">
            {matrix.composition_pattern.example_prompt}
          </blockquote>
        </div>
      </div>

      <div className="mt-6 grid gap-4 text-sm leading-6 text-muted-foreground md:grid-cols-[1fr_auto]">
        <div className="max-w-2xl space-y-3">
          <p>
            <strong className="text-foreground">Methodology.</strong> {matrix.methodology}
          </p>
          <p className="text-xs">{matrix.citation}</p>
        </div>
        <div className="flex flex-col items-start gap-2 font-medium">
          <a href="/developers#mcp-server" className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground">
            HTML Docs MCP reference
          </a>
          <a
            href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            Claude custom connector docs
          </a>
          <a
            href="https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            ChatGPT MCP app docs
          </a>
          <a
            href="https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            Gemini CLI MCP docs
          </a>
          <a
            href="https://muse.ai/platform/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            Meta Muse connector docs
          </a>
          <a
            href="https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/extend-copilot-chat-with-mcp?tool=vscode"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            GitHub Copilot MCP docs
          </a>
          <a
            href="https://docs.devin.ai/desktop/cascade/mcp"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-foreground/20 underline-offset-4 hover:text-foreground"
          >
            Devin Desktop MCP docs
          </a>
        </div>
      </div>
    </section>
  )
}
