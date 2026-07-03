/**
 * Streaming chat endpoint for Docsmith document CREATION mode.
 *
 * Unlike the in-document `/api/chat` route, this one has no existing
 * document context. Instead of proposeEdits / insertBlocks, it
 * exposes a single `createDocument` client tool that generates a
 * complete HTML document from the conversation.
 *
 * Persistence: messages are written to `ai_chat_messages` keyed by a
 * client-generated session ID (format: `chat-session-{uuid}`). When
 * the user accepts and the document is created, the chat history can
 * optionally be migrated to the real document ID.
 */

import { openai } from '@ai-sdk/openai'
import { convertToModelMessages, streamText, tool, type UIMessage } from 'ai'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { checkAndDebitCredits } from '@/lib/billing-ops'
import {
  getDocumentContentForContext,
  fetchUrlContent,
} from '@/lib/actions/sources'

export const runtime = 'nodejs'
export const maxDuration = 120

type ChatRequestBody = {
  messages: UIMessage[]
  sessionId: string
  sources?: Array<
    | { type: 'document'; documentId: string; title: string }
    | { type: 'url'; url: string; title?: string }
  >
}

export async function POST(req: Request) {
  if (!process.env.OPENAI_API_KEY) {
    return new Response('OPENAI_API_KEY is not configured.', { status: 500 })
  }

  let body: ChatRequestBody
  try {
    body = (await req.json()) as ChatRequestBody
  } catch {
    return new Response('Invalid JSON body.', { status: 400 })
  }

  const { messages, sessionId, sources } = body
  if (!sessionId || !Array.isArray(messages) || !messages.length) {
    return new Response('Missing sessionId or messages.', { status: 400 })
  }

  // Auth — best-effort, same as editing route.
  let userId: string | null = null
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    userId = user?.id ?? null
  } catch {
    userId = null
  }

  // AI-credit gate — signed-in users only, same policy as the edit route.
  if (userId) {
    const gate = await checkAndDebitCredits(createAdminClient(), userId, 'chat')
    if (!gate.ok) {
      return new Response(
        JSON.stringify({
          error: `Out of AI credits (${gate.used}/${gate.allowance} used). Upgrade at /pricing to keep going.`,
        }),
        { status: 402, headers: { 'Content-Type': 'application/json' } },
      )
    }
  }

  // ── Resolve attached sources ──────────────────────────────────────
  let sourcesBlock = ''
  if (sources?.length) {
    const resolved = await Promise.all(
      sources.map(async (src, i) => {
        const num = i + 1
        if (src.type === 'document') {
          try {
            const content = await getDocumentContentForContext(src.documentId)
            if (!content)
              return `[Source ${num}: Document "${src.title}"] (empty or inaccessible)`
            return `[Source ${num}: Document "${src.title}"]\n${content}`
          } catch {
            return `[Source ${num}: Document "${src.title}"] (could not load)`
          }
        }
        if (src.type === 'url') {
          try {
            const result = await fetchUrlContent(src.url)
            if (result.error)
              return `[Source ${num}: URL "${src.url}"] (${result.error})`
            if (!result.content)
              return `[Source ${num}: URL "${src.url}"] (no content)`
            const label = result.title || src.url
            return `[Source ${num}: URL "${label}"]\n${result.content}`
          } catch {
            return `[Source ${num}: URL "${src.url}"] (fetch failed)`
          }
        }
        return null
      }),
    )
    const filtered = resolved.filter(Boolean)
    if (filtered.length) {
      sourcesBlock = [
        '',
        '═══ ATTACHED SOURCES ═══',
        'The user attached the following sources as additional context for the document they want to create. Use them to inform the content, structure, and tone of the generated document.',
        '',
        ...filtered,
        '',
        '═════════════════════════',
        '',
      ].join('\n')
    }
  }

  const systemPrompt = [
    'You are Docsmith — a document creation assistant on HTML Docs.',
    '',
    'The user wants to create a new document. Have a short conversation to understand what they need before generating.',
    sourcesBlock,
    'How to behave:',
    '- DO NOT immediately generate a document on the first message. Have at least 1-2 exchanges first to understand what the user wants.',
    '- Ask clarifying questions: audience, tone, length, structure, what sections to include, what data or content to cover.',
    '- Only create the document once you have a clear picture of what they want, OR the user explicitly says "go ahead" / "create it" / "just make it".',
    '- Exception: if the user provides an extremely detailed prompt with all the specifics (audience, structure, content, tone), you may create immediately.',
    '- You have TWO tools:',
    '  • createDocument — generates a complete HTML document. Call this when you have enough info to build what the user wants.',
    '  • webSearch — look something up on the internet. Use when the user asks about current events, facts, or data you need for the document. Search BEFORE creating rather than guessing.',
    '',
    'Image support:',
    '- The user can attach screenshots and images to their messages. When you receive images, analyze them and incorporate what you see into the document.',
    '- For example: if the user sends a screenshot of a design they like, replicate its style. If they send a photo, describe or reference it.',
    '- If the user sends an image without much text, ask what they want done with it.',
    '',
    'Document quality rules:',
    '- The HTML should be rich, well-structured, and styled with inline CSS on every element.',
    '- Use semantic HTML: h1-h4 for headings, p for paragraphs, ul/ol for lists, table for data, blockquote for callouts, pre/code for code blocks.',
    '- Style attractively: use a cohesive color palette, good typography (font-family, sizes, weights, line-height), spacing (margin, padding), and visual hierarchy.',
    '- Width: the outermost wrapper element MUST use style="max-width: 1100px; margin: 0 auto; width: 100%; padding: 0 24px;" so the document fills a comfortable reading width. Do NOT use narrow max-widths like 700px or 750px — the editor viewport is wide and the document should use it.',
    '- Do NOT use external CSS files, <style> blocks, scripts, or frameworks like Tailwind. Everything is inline styles.',
    '- Do NOT include <html>, <head>, or <body> wrappers — just the body content.',
    '- For structure-heavy docs (reports, PRDs, proposals): use section headings, eyebrow labels, cards with borders/bg, and clear visual hierarchy.',
    '- For simple docs (notes, letters, short pages): keep it clean and minimal.',
    '- Images: use placeholder divs with bg color and descriptive text if the user mentions images/diagrams.',
    '',
    'Reply style:',
    '- Brief and direct. No preamble ("Great idea!", "Sure thing!") or filler.',
    '- When you do create, call createDocument — the user sees a preview card.',
    '- After creating, if the user asks for changes, update the HTML and call createDocument again with the revised version. Do not describe the changes — just create the updated document.',
    '- After creating, ask briefly if they want changes. One sentence max.',
  ].join('\n')

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  // Backfill tool results for client tools (same pattern as editing route).
  const sanitizedMessages = backfillToolResults(messages)

  const result = streamText({
    model: openai(model),
    system: systemPrompt,
    messages: convertToModelMessages(sanitizedMessages),
    tools: {
      webSearch: openai.tools.webSearch({}),
      createDocument: tool({
        description:
          'Create a new HTML document based on the conversation. The document will be previewed in a card and the user can accept to open it in the editor.',
        inputSchema: z.object({
          title: z
            .string()
            .describe('Document title — concise and descriptive.'),
          html: z
            .string()
            .describe(
              'Complete HTML content for the document body. Use semantic HTML with inline styles for attractive presentation. No external dependencies, no <html>/<head>/<body> wrappers.',
            ),
        }),
        // Server-side execute that returns immediately. The client
        // renders a preview card from the tool call input (title + html).
        // Must NOT be a client tool (no execute) because unresolved
        // client tools block follow-up messages in the AI SDK.
        execute: async ({ title }) => {
          return { status: 'preview_ready', title }
        },
      }),
    },
  })

  return result.toUIMessageStreamResponse({
    originalMessages: sanitizedMessages,
    onFinish: async ({ messages: finalMessages }) => {
      try {
        const admin = createAdminClient()
        const fresh = finalMessages.slice(sanitizedMessages.length - 1)
        if (!fresh.length) return
        const rows: Array<{
          session_id: string
          role: 'user' | 'assistant'
          content: string
          parts: unknown
          user_id: string | null
        }> = []
        for (const m of fresh) {
          if (m.role !== 'user' && m.role !== 'assistant') continue
          rows.push({
            session_id: sessionId,
            role: m.role,
            content: extractText(m),
            parts: m.parts ?? null,
            user_id: m.role === 'user' ? userId : null,
          })
        }
        if (rows.length) {
          const { error } = await admin.from('chat_session_messages').insert(rows)
          if (error) console.error('[chat/create] persist failed:', error)
        }

        // Auto-title the session from the first user message
        if (sanitizedMessages.length <= 1) {
          const firstUser = finalMessages.find((m) => m.role === 'user')
          if (firstUser) {
            const title = extractText(firstUser).slice(0, 100) || 'New chat'
            await admin
              .from('chat_sessions')
              .update({ title, updated_at: new Date().toISOString() })
              .eq('id', sessionId)
          }
        }
      } catch (e) {
        console.error('[chat/create] onFinish persistence threw:', e)
      }
    },
  })
}

function extractText(msg: UIMessage): string {
  if (!Array.isArray(msg.parts)) return ''
  return msg.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 8_000)
}

function backfillToolResults(messages: UIMessage[]): UIMessage[] {
  return messages.map((m) => {
    if (m.role !== 'assistant' || !Array.isArray(m.parts)) return m
    let touched = false
    const newParts = m.parts.map((p) => {
      const part = p as { type?: string; state?: string; output?: unknown }
      if (
        typeof part.type === 'string' &&
        part.type.startsWith('tool-') &&
        part.state !== 'output-available' &&
        part.state !== 'output-error' &&
        part.output === undefined
      ) {
        touched = true
        return {
          ...part,
          state: 'output-available',
          output: { delivered: true },
        }
      }
      return p
    })
    return touched ? ({ ...m, parts: newParts } as UIMessage) : m
  })
}
