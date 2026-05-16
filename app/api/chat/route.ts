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
  // Keyed doc representation built by getDocumentForChat — every
  // editable block is prefixed `[tag region:KEY]` so the model can
  // call proposeEdits with the right key without having to ask the
  // user to point at things. Computed on the client (DOMParser only
  // exists in the browser).
  documentContext: string
  // Optional: the user's current text selection in the editor.
  // When present, we tell the model to default its actions to this
  // region. Cleared on the client when the chip is dismissed.
  selection?: { text: string; regionKey: string } | null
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

  const { messages, documentId, documentContext, selection } = body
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

  const selectionBlock = selection?.text?.trim()
    ? [
        '',
        'CURRENT SELECTION:',
        `The user has this text highlighted in region:${selection.regionKey} —`,
        `"${selection.text.slice(0, 600)}${selection.text.length > 600 ? '…' : ''}"`,
        'Default to acting on (or answering about) this selection unless the user explicitly names a different block.',
        '',
      ].join('\n')
    : ''

  const systemPrompt = [
    `You are ${DOCSMITH_NAME} — a writing collaborator embedded in a live document editor.`,
    '',
    'Below is the document. Each editable block is prefixed `[tag region:KEY]`. The KEY is what you pass to proposeEdits.',
    '---',
    documentContext || '(empty document)',
    '---',
    selectionBlock,
    'How to behave:',
    '- When the user asks for a change, identify the right block(s) yourself by reading the document above. Then call proposeEdits with the matching regionKey. DO NOT ask the user to click or point — the user sees every suggestion as an accept/reject card before anything is applied, so guess confidently and let the card be the safety net.',
    '- For questions / brainstorming / explanations, answer in chat. Do not propose edits when the user only asked a question.',
    '- If a request is genuinely ambiguous (multiple blocks plausibly match AND the choice changes meaning), ask one tight clarifying question — never list options.',
    '- proposeEdits.newHtml must be VALID HTML for a SINGLE block (e.g. <p>…</p>, <h2>…</h2>, <ul>…</ul>, <blockquote>…</blockquote>). For multi-block changes, call proposeEdits with multiple `edits` entries — one per block.',
    '',
    'Reply style:',
    '- Default to 1–3 sentences. Match the user\'s energy: short question, short answer.',
    '- No preamble ("Great question!", "Let me see…"), no recap of what they asked, no closing offers ("Let me know if…").',
    '- Avoid markdown headers and bullet lists unless the user explicitly asks for a structured comparison or plan.',
    '- For proposeEdits, keep `rationale` to one short sentence. Never paste the full new content into chat — that\'s what the card is for.',
    '- Ground every claim in the document. If the answer isn\'t there, say so plainly in one sentence.',
  ].join('\n')

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  const result = streamText({
    model: openai(model),
    system: systemPrompt,
    messages: convertToModelMessages(messages),
    tools: {
      proposeEdits: tool({
        description:
          'Propose one or more edits to existing editable regions. Each proposal renders as an accept/reject card in the chat panel; nothing is applied until the user accepts. Use this whenever the user asks for a rewrite, expansion, fix, or replacement of one or more blocks. Identify the target regionKey(s) yourself by reading the keyed document in the system prompt.',
        inputSchema: z.object({
          edits: z
            .array(
              z.object({
                regionKey: z
                  .string()
                  .describe(
                    'The region_key of the block to replace. Find it in the keyed document above — every block is prefixed `[tag region:KEY]`. If the user has a current selection, default to its regionKey. Do NOT ask the user to click; pick the most plausible match and let the accept/reject card handle the rest.',
                  ),
                newHtml: z
                  .string()
                  .describe(
                    'The new HTML to use as the block content. Must be a single block-level element (e.g. <p>, <h2>, <ul>, <blockquote>).',
                  ),
                rationale: z
                  .string()
                  .describe('One short sentence (max 12 words) explaining the change so the user knows what they are accepting.')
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
