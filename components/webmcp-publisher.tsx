'use client'

import { useEffect } from 'react'

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>
}

type WebMCPTool = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute: (input: { html_content: string; title?: string; slug?: string }) => Promise<ToolResult>
}

type ModelContext = {
  registerTool: (tool: WebMCPTool, options?: { signal?: AbortSignal }) => Promise<void> | void
}

declare global {
  interface Document {
    modelContext?: ModelContext
  }

  interface Navigator {
    /** @deprecated WebMCP moved this surface to document.modelContext. */
    modelContext?: ModelContext
  }
}

function toolResponse(text: string): ToolResult {
  return { content: [{ type: 'text', text }] }
}

/**
 * Makes HTML Docs publishable by browser-native agents. WebMCP is still an
 * emerging API, so we feature-detect the current document API and the older
 * navigator alias without loading a polyfill for ordinary visitors.
 */
export function WebMcpPublisher() {
  useEffect(() => {
    const modelContext = document.modelContext ?? navigator.modelContext
    if (!modelContext) return

    const controller = new AbortController()
    const register = async () => {
      try {
        await modelContext.registerTool(
          {
            name: 'publish_html_docs_page',
            description:
              'Publish an HTML page to HTML Docs and return its live URL, editor URL, and update token. This creates a publicly hosted page.',
            inputSchema: {
              type: 'object',
              properties: {
                html_content: {
                  type: 'string',
                  description: 'A complete or partial HTML document to publish (maximum 2 MB).',
                },
                title: {
                  type: 'string',
                  description: 'Optional document title used in the editor and page metadata.',
                },
                slug: {
                  type: 'string',
                  description:
                    'Optional public URL slug: lowercase letters, numbers, and hyphens only.',
                },
              },
              required: ['html_content'],
              additionalProperties: false,
            },
            async execute({ html_content, title, slug }) {
              if (typeof html_content !== 'string' || !html_content.trim()) {
                return toolResponse('Publishing failed: html_content is required.')
              }

              const headers: Record<string, string> = {
                'Content-Type': 'application/json',
              }
              if (typeof slug === 'string' && slug.trim()) headers['X-Slug'] = slug.trim()

              try {
                const response = await fetch('/api/v1/docs', {
                  method: 'POST',
                  headers,
                  body: JSON.stringify({ html: html_content, title }),
                })
                const body = (await response.json().catch(() => null)) as
                  | { id?: string; url?: string; editUrl?: string; token?: string; error?: string }
                  | null

                if (!response.ok || !body?.url) {
                  return toolResponse(`Publishing failed: ${body?.error ?? `HTTP ${response.status}`}`)
                }

                return toolResponse(
                  JSON.stringify({
                    id: body.id,
                    url: body.url,
                    editUrl: body.editUrl,
                    token: body.token,
                    message: 'Published successfully. Keep token private; it authorizes future updates.',
                  }),
                )
              } catch {
                return toolResponse('Publishing failed: unable to reach the HTML Docs API.')
              }
            },
          },
          { signal: controller.signal },
        )
      } catch {
        // Browsers can disable WebMCP with Permissions Policy or reject a
        // duplicate registration during development. The normal UI remains
        // fully usable in either case.
      }
    }

    void register()
    return () => controller.abort()
  }, [])

  return null
}
