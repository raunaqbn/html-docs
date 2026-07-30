import { getShareBaseUrl } from '@/lib/share-url'

/** A compact, crawler- and agent-oriented map of the product surface. */
export async function GET() {
  const baseUrl = getShareBaseUrl() || 'https://www.html-docs.com'
  const text = `# HTML Docs

> Create, publish, edit, review, and collaborate on HTML documents and sites.

HTML Docs turns HTML or Markdown into a live hosted page. Pages can then be edited in the browser with region-level edits, comments, version history, real-time collaboration, PDF export, webhooks, and multi-page site publishing.

## Start here

- API discovery: ${baseUrl}/api/v1/help
- Full API reference: ${baseUrl}/developers
- Agent skill: ${baseUrl}/agents/skill.md
- Agent installation guide: ${baseUrl}/agents
- HTML how-to library: ${baseUrl}/blog
- AI HTML publishing and review guides: ${baseUrl}/guides
- Customer stories: ${baseUrl}/customers
- Product FAQ: ${baseUrl}/faq
- Security, access, and indexing controls: ${baseUrl}/security

## Fastest publish workflow

POST HTML, Markdown, or JSON to ${baseUrl}/api/v1/docs. No account or API key is required for an anonymous publish. The response contains { id, url, editUrl, token }. The url is public; keep token private because it authorizes later updates.

Example:
curl -sS -X POST ${baseUrl}/api/v1/docs -H 'Content-Type: text/html' --data-binary @page.html

Use X-Slug: my-page to request a custom public URL slug. Authenticated agents can send Authorization: Bearer hdk_... and manage account-owned documents, folders, sites, webhooks, and versions.

Standalone published pages are noindex by default. A human owner can explicitly list a page in Artifacts and allow search indexing from the publish settings. Public multi-page sites remain indexable; private sites are noindex.

## Core API operations

- POST /api/v1/docs — create and publish from HTML or Markdown.
- GET, PUT, PATCH /api/v1/docs/:id — read or replace document content.
- PATCH /api/v1/docs/:id/regions/:regionKey — update one editable region while preserving comment anchors.
- Comments, versions, PDF export, activity, webhooks, search, folders, and multi-page sites are documented at /api/v1/help.

## Browser agents

On WebMCP-capable browsers, this site exposes the publish_html_docs_page tool. It accepts html_content and optional title and slug, then returns the live URL, editor URL, and update token.
`

  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}
