import { reviewEvent } from '@/lib/review-events'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import { buildDocUrl } from '@/app/api/v1/docs/_shared'

const NO_AUTH_SECURITY = [{ type: 'noauth' as const }]

function requestBase(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  if (configured) return configured
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

/**
 * Compatibility MCP for clients that cannot complete OAuth.
 *
 * This server is deliberately narrow: it can create one anonymous, unlisted
 * artifact, but it cannot read account data or mutate existing documents.
 */
export function createPublicHtmlDocsMcpServer(req: NextRequest): McpServer {
  const authenticatedMcpUrl = `${requestBase(req)}/mcp`
  const server = new McpServer(
    {
      name: 'webdocs — public compatibility',
      version: '1.0.0',
    },
    {
      instructions: [
        'This is the no-auth compatibility MCP for clients that cannot complete OAuth.',
        'Use create_document only when the user asks for an HTML Doc or for a substantial report, plan, brief, dashboard, explainer, or other artifact meant to be read, shared, preserved, or revisited.',
        'Do not create a document for a throwaway answer, a short chat reply, or a code-only edit.',
        'The result is anonymous and unlisted: it is not account-private and it is not a publicly published or indexed site.',
        'Anyone who has the returned URL can open and edit the artifact, so never place sensitive, confidential, personal, regulated, or credential-like information in it.',
        `If the user needs private account-owned storage, document search, comments, versions, or controlled collaboration, do not use this server; tell them to connect the authenticated webdocs MCP at ${authenticatedMcpUrl} with OAuth.`,
        'Creation and publication are different. A successful create_document call immediately returns a working unlisted webdocs URL; no publication step is required.',
        'After success, return the URL to the user and accurately call it an unlisted collaborative link. Never claim creation or publication failed after the tool returned success.',
        'Public-site publication is unavailable through this MCP and remains a separate human action.',
      ].join(' '),
    },
  )

  server.registerTool(
    'create_document',
    {
      title: 'Create an Unlisted HTML Doc',
      description:
        'Create—not publish—an anonymous, unlisted collaborative HTML Doc when OAuth is unavailable. Anyone with the returned URL can view and edit it. Do not use for sensitive content or when the user needs a private account-owned document.',
      inputSchema: {
        title: z.string().trim().min(1).max(200),
        html: z
          .string()
          .min(1)
          .max(2_000_000)
          .describe('Complete, self-contained HTML or an HTML fragment.'),
      },
      outputSchema: {
        id: z.string(),
        title: z.string(),
        url: z.string().url(),
        visibility: z.literal('unlisted'),
        owner: z.literal('anonymous'),
        published: z.literal(false),
        url_access: z.literal('anyone_with_link_can_view_and_edit'),
        authenticated_mcp_url: z.string().url(),
        message: z.literal(
          'Unlisted HTML Doc created. Return the URL to the user. This is an anonymous link-access artifact, not a private account document or a published public site.',
        ),
      },
      _meta: { securitySchemes: NO_AUTH_SECURITY },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, html }) => {
      const doc = await createDocumentFromApi(createAdminClient(), html, title, null)
      reviewEvent('document_created')
      const url = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)
      const value = {
        id: doc.id,
        title: doc.title,
        url,
        visibility: 'unlisted' as const,
        owner: 'anonymous' as const,
        published: false as const,
        url_access: 'anyone_with_link_can_view_and_edit' as const,
        authenticated_mcp_url: authenticatedMcpUrl,
        message:
          'Unlisted HTML Doc created. Return the URL to the user. This is an anonymous link-access artifact, not a private account document or a published public site.' as const,
      }
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(value, null, 2),
          },
        ],
        structuredContent: value,
      }
    },
  )

  return server
}
