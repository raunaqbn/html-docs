/**
 * Streaming chat endpoint for the in-document AI panel ("Docsmith").
 *
 * Why a route handler and not a server action: the panel uses
 * `useChat` from `@ai-sdk/react` which expects the SSE/streaming
 * UIMessage protocol from the AI SDK v5. Server actions return JSON,
 * not a stream.
 *
 * Tool surface — `proposeEdits`: the model can propose replacing the
 * content of one or more existing editable regions. The client
 * renders accept/reject cards from the tool call's input; nothing is
 * applied to the document until the user accepts (which then calls
 * `applyChatEdit` from `lib/actions/chat.ts`). Keeping the model out
 * of the write path is a hard rule: every doc mutation is consented.
 *
 * Persistence: on stream finish we write BOTH the final user message
 * and the assistant message to `ai_chat_messages` (admin client, no
 * RLS). The `parts` JSONB preserves tool calls so the cards survive
 * a reload.
 */

import { openai } from '@ai-sdk/openai'
import { convertToModelMessages, streamText, tool, type UIMessage } from 'ai'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
// Allow longer streaming windows than the Vercel default — a multi-tool
// turn over a large doc can take 30s+ before the first token.
export const maxDuration = 120

const DOCSMITH_NAME = 'Docsmith'

type ChatRequestBody = {
  messages: UIMessage[]
  documentId: string
  // Markdown form of the doc, computed on the client (the markdown
  // exporter uses DOMParser and can't run server-side).
  documentMarkdown: string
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

  const { messages, documentId, documentMarkdown } = body
  if (!documentId || !Array.isArray(messages) || !messages.length) {
    return new Response('Missing documentId or messages.', { status: 400 })
  }

  // Auth is best-effort — public docs can be chatted with anonymously.
  // We just record the user_id when we have one for future analytics.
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

  const systemPrompt = [
    `You are ${DOCSMITH_NAME}, an AI writing collaborator embedded in a document editor.`,
    'You help the user think about, revise, and extend the document they are working on.',
    '',
    'Document context (markdown form, may be truncated):',
    '---',
    documentMarkdown || '(empty document)',
    '---',
    '',
    'Behavior rules:',
    '- Ground every answer in the document content above. If the answer is not in the document, say so plainly.',
    '- Keep prose replies tight; the panel is narrow and users skim.',
    '- When the user asks for a rewrite, expansion, summary, or fix to a SPECIFIC section, propose the change with the proposeEdits tool — do NOT just paste the new text into the chat. The tool surfaces an accept/reject card the user can apply with one click.',
    '- For one-off questions / brainstorming / explanations, just answer in chat. Do not propose edits when the user only asked a question.',
    '- proposeEdits inputs must be VALID HTML for a single block (e.g. <p>...</p>, <h2>...</h2>, <ul>...</ul>). Do not wrap multiple blocks; propose them as separate edits.',
    '- The user already sees the document — do not restate large sections of it back to them.',
  ].join('\n')

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  const result = streamText({
    model: openai(model),
    system: systemPrompt,
    messages: convertToModelMessages(messages),
    tools: {
      proposeEdits: tool({
        description:
          'Propose one or more edits to existing editable regions. Each proposal renders as an accept/reject card in the chat panel; nothing is applied until the user accepts. Use this whenever the user asks for a rewrite, expansion, fix, or replacement of a specific block.',
        inputSchema: z.object({
          edits: z
            .array(
              z.object({
                regionKey: z
                  .string()
                  .describe(
                    'The region_key of the block to replace. Region keys are NOT visible to you in this prompt — you should ONLY call this tool after the user has selected a block / mentioned one explicitly. If you do not have a regionKey, ask the user to click the block they want changed instead of guessing.',
                  ),
                newHtml: z
                  .string()
                  .describe(
                    'The new HTML to use as the block content. Must be a single block-level element (e.g. <p>, <h2>, <ul>, <blockquote>).',
                  ),
                rationale: z
                  .string()
                  .describe('One short sentence explaining the change so the user knows what they are accepting.')
                  .optional(),
              }),
            )
            .min(1),
        }),
        // No `execute` — this is a "client tool". The SDK forwards the
        // call to the UI; the panel renders the card and (on accept)
        // calls `applyChatEdit` directly. The model never sees a
        // result for this tool because the user, not the server, is
        // the one who decides whether to apply.
      }),
    },
    onFinish: async ({ response }) => {
      // Persist the final user turn + the assistant turn. We do this
      // here (not in the route's request body handling) so the parts
      // array reflects the FINAL streamed shape, including any tool
      // calls the model emitted.
      try {
        const admin = createAdminClient()
        const lastUser = [...messages].reverse().find((m) => m.role === 'user')
        const rows: Array<{
          document_id: string
          role: 'user' | 'assistant'
          content: string
          parts: unknown
          user_id: string | null
        }> = []
        if (lastUser) {
          rows.push({
            document_id: documentId,
            role: 'user',
            content: extractText(lastUser),
            parts: lastUser.parts ?? null,
            user_id: userId,
          })
        }
        for (const m of response.messages) {
          if (m.role !== 'assistant') continue
          rows.push({
            document_id: documentId,
            role: 'assistant',
            content: extractTextFromContent(m.content),
            parts: m.content,
            user_id: null,
          })
        }
        if (rows.length) {
          const { error } = await admin.from('ai_chat_messages').insert(rows)
          if (error) console.error('[chat] persist failed:', error)
        }
      } catch (e) {
        console.error('[chat] onFinish persistence threw:', e)
      }
    },
  })

  return result.toUIMessageStreamResponse()
}

/**
 * Pull the human-readable text out of a UIMessage. We only persist
 * this for at-a-glance browsing in admin tooling / Supabase studio —
 * the `parts` blob is the source of truth on reload.
 */
function extractText(msg: UIMessage): string {
  if (!Array.isArray(msg.parts)) return ''
  return msg.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 8_000)
}

function extractTextFromContent(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content
    .map((p) => {
      if (p && typeof p === 'object' && 'type' in p && p.type === 'text' && 'text' in p) {
        return String(p.text ?? '')
      }
      return ''
    })
    .filter(Boolean)
    .join('\n')
    .slice(0, 8_000)
}
