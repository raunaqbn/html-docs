import { getShareBaseUrl } from '@/lib/share-url'

/** A compact, crawler- and agent-oriented map of the product surface. */
export async function GET() {
  const baseUrl = getShareBaseUrl() || 'https://www.html-docs.com'
  const text = `# HTML Docs

> Create, edit, review, and collaborate on HTML documents and sites.

HTML Docs turns HTML or Markdown into a collaborative document with region-level edits, comments, version history, real-time collaboration, PDF export, and webhooks.

## Start here

- API discovery: ${baseUrl}/api/v1/help
- Full API reference: ${baseUrl}/developers
- Agent skill: ${baseUrl}/agents/skill.md
- Agent installation guide: ${baseUrl}/agents
- Plugin and MCP installation: ${baseUrl}/plugins
- Hosted MCP server: ${baseUrl}/mcp
- Public no-auth MCP for clients without OAuth: ${baseUrl}/mcp/public
- HTML how-to library: ${baseUrl}/blog
- AI HTML creation and review guides: ${baseUrl}/guides
- Customer stories: ${baseUrl}/customers
- Product FAQ: ${baseUrl}/faq
- Security, access, and indexing controls: ${baseUrl}/security

## Fastest document workflow

POST HTML, Markdown, or JSON to ${baseUrl}/api/v1/docs. No account or API key is required for an anonymous unlisted document. The response contains { id, url, editUrl, token }. Keep the token private because it authorizes later updates.

Example:
curl -sS -X POST ${baseUrl}/api/v1/docs -H 'Content-Type: text/html' --data-binary @page.html

Authenticated agents can send Authorization: Bearer hdk_... and manage account-owned documents, folders, webhooks, and versions.

The API does not publish documents. A human owner can explicitly publish from Settings > Advanced > Publish in the document editor.

## Core API operations

- POST /api/v1/docs — create a private or unlisted document from HTML or Markdown.
- GET, PUT, PATCH /api/v1/docs/:id — read or replace document content.
- PATCH /api/v1/docs/:id/regions/:regionKey — update one editable region while preserving comment anchors.
- Comments, versions, PDF export, activity, webhooks, search, folders, and multi-page sites are documented at /api/v1/help.

`

  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}
