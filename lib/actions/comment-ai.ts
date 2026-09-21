'use server'

import { generateText } from 'ai'
import { openrouterChatModel } from '@/lib/ai/openrouter'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { checkAndDebitCredits } from '@/lib/billing-ops'
import { getDocumentComments, type Comment } from '@/lib/actions/comments'
import { revalidatePath } from 'next/cache'

const OPENAI_TIMEOUT_MS = 90_000

/**
 * The display name we attribute every AI-generated reply to. The
 * comment panel keys its "this is an AI reply" rendering on
 * `author_id === null && author_name === DOCSMITH_NAME`. Don't
 * change without updating the renderer.
 */
const DOCSMITH_NAME = 'Docsmith'

export type AnswerCommentsResult =
  | { ok: true; count: number }
  | { ok: false; error: string }

/**
 * Answer one OR many comments in a single OpenAI call. The slash
 * menu's "Answer with AI" button calls this with [oneId]; the
 * comment panel's "Answer all" header button calls it with every
 * open root comment id.
 *
 * Why batched: the document context (markdown form) is the bulk of
 * the prompt and is the same for every question. Sending it once
 * with N questions is far cheaper than N round-trips.
 *
 * Why the markdown is passed in (not built here): `htmlToMarkdown`
 * uses `DOMParser`, a browser-only API. Callers compute markdown
 * client-side via `lib/ai/document-context.ts:getDocumentMarkdown`
 * and pass it across the server boundary as a string.
 *
 * Replies are written via the admin client because user_id must be
 * NULL on AI rows (so deleteAiReply can identify them later) — the
 * user-session insert path defaults user_id to auth.uid().
 */
export async function answerCommentsWithAI(
  documentId: string,
  commentIds: string[],
  documentMarkdown: string,
): Promise<AnswerCommentsResult> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return { ok: false, error: 'OPENAI_API_KEY is not configured.' }
  }
  if (!commentIds.length) {
    return { ok: true, count: 0 }
  }

  // Credit gate — best-effort auth, same policy as the chat routes:
  // signed-in users are metered, anonymous viewers of public docs
  // stay free behind rate limits.
  {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      const gate = await checkAndDebitCredits(
        createAdminClient(),
        user.id,
        'comment_ai',
        documentId,
      )
      if (!gate.ok) {
        return {
          ok: false,
          error: `Out of AI credits (${gate.used}/${gate.allowance} used). Upgrade your plan to keep using AI answers.`,
        }
      }
    }
  }

  // Pull the full comment tree so we can include replies as
  // additional context for each question (an AI shouldn't restate
  // what's already been answered above it).
  const allComments = await getDocumentComments(documentId)
  const targetSet = new Set(commentIds)
  const targets: Comment[] = []
  for (const c of allComments) {
    if (!c.parent_id && targetSet.has(c.id)) targets.push(c)
  }
  if (!targets.length) {
    return { ok: false, error: 'Selected comments not found.' }
  }

  // Build the user prompt: doc markdown first, then numbered comment
  // blocks. Block format includes the comment id so we can match
  // model output back to the source comment.
  const commentBlocks = targets
    .map((c, i) => {
      const replies = (c.replies ?? [])
        .map((r) => `    ↳ ${r.author_name}: ${r.content}`)
        .join('\n')
      return [
        `### Comment ${i + 1}`,
        `id: ${c.id}`,
        c.selected_text ? `selected text: "${c.selected_text}"` : null,
        `${c.author_name}: ${c.content}`,
        replies ? `existing replies:\n${replies}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n\n')

  const systemPrompt = [
    `You are ${DOCSMITH_NAME}, a concise reviewer-AI inside a collaborative document editor.`,
    'You answer reviewer questions about the document by reading the document content provided in the user message.',
    'Hard rules:',
    '- Prefer the document content as your source. Do not invent facts.',
    '- If the document lacks the information AND the question turns on a verifiable external fact, use the webSearch tool to look it up, then answer. Note briefly when an answer relies on a web source.',
    '- If neither the document nor a web search can answer, say so plainly.',
    '- Keep replies short and information-dense — usually one to three sentences. Expand only when the question genuinely needs it.',
    '- Do not preface with greetings or sign-offs. The reply is a comment thread message.',
    '- Do not repeat existing replies in the thread; address only what the question asks.',
    'Formatting — write the reply in Markdown, and use structure instead of long comma-runs:',
    '- When you name more than two items, options, or trade-offs, use a `-` bulleted list, one item per line — never a comma-separated run-on sentence.',
    '- Use **bold** for the key term or recommendation, and `backticks` for code, identifiers, API names, and literal values.',
    '- Keep paragraphs to two or three sentences; separate distinct points with a blank line.',
    '- Do not use headings — a comment reply is short.',
    'Output format: after any tool use, your FINAL message must be a JSON object {"answers":[{"id":"<comment-id>","answer":"<your reply, as Markdown>"}]}, one entry per question, in input order. The answer string is Markdown — escape every newline inside it as \\n so the JSON stays valid. No commentary or code fences outside the JSON.',
  ].join('\n')

  const userPrompt = `Document:\n\n${documentMarkdown}\n\n---\n\nAnswer the following ${targets.length} comment${targets.length === 1 ? '' : 's'}:\n\n${commentBlocks}`

  const model = process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  // Web search runs through OpenRouter's `:online` model suffix rather than
  // OpenAI's provider-defined `webSearch` tool: OpenRouter implements Chat
  // Completions only, and the Responses-API built-in tool has no equivalent
  // there. The mechanism differs — OpenRouter searches server-side and injects
  // the results into the prompt instead of emitting a tool call — so there is
  // no tool step to come back from, and `stopWhen` is no longer needed to get
  // a non-empty `text`. Search is billed per request on top of tokens.
  let content: string
  try {
    const result = await generateText({
      model: openrouterChatModel(model, { webSearch: true }),
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    })
    content = result.text
  } catch (e) {
    console.error('[comment-ai] OpenAI request failed:', e)
    return { ok: false, error: 'AI request failed — try again.' }
  }

  if (!content || !content.trim()) {
    return { ok: false, error: 'AI returned no content.' }
  }

  let parsed: { answers?: Array<{ id?: string; answer?: string }> }
  // Without Chat Completions' response_format we instruct JSON in the
  // prompt; extractJson tolerates the occasional code fence or stray
  // prose the model may add around it.
  const jsonText = extractJson(content)
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    // Markdown answers carry many newlines. If the model emitted any
    // of them raw (unescaped) inside the answer string, the first
    // parse fails — re-escape control chars inside string literals
    // and retry once before giving up.
    try {
      parsed = JSON.parse(escapeControlCharsInStrings(jsonText))
    } catch {
      console.error('[comment-ai] JSON parse failed; raw:', content.slice(0, 500))
      return { ok: false, error: 'AI returned malformed JSON.' }
    }
  }

  const answers = (parsed.answers ?? []).filter(
    (a): a is { id: string; answer: string } =>
      typeof a?.id === 'string' && typeof a?.answer === 'string' && a.answer.trim().length > 0,
  )
  if (!answers.length) {
    return { ok: false, error: 'AI returned no usable answers.' }
  }

  // Build reply rows. parent_id = the original comment, region_key
  // matches so the reply lives in the same thread. user_id = null
  // so the renderer flags it as AI; user_name = DOCSMITH_NAME.
  const replyRows = answers
    .map((a) => {
      const parent = targets.find((t) => t.id === a.id)
      if (!parent) return null
      return {
        document_id: documentId,
        region_key: parent.region_key,
        parent_id: parent.id,
        user_id: null as string | null,
        user_name: DOCSMITH_NAME,
        content: a.answer.trim(),
        author_type: 'agent',
        agent_name: DOCSMITH_NAME,
      }
    })
    .filter(<T>(r: T | null): r is T => r !== null)

  if (!replyRows.length) {
    return { ok: false, error: 'AI answers did not match any comments.' }
  }

  const admin = createAdminClient()
  const { error: insertErr } = await admin
    .from('document_comments')
    .insert(replyRows)
  if (insertErr) {
    console.error('[comment-ai] reply insert failed:', insertErr)
    return { ok: false, error: 'Could not save AI replies.' }
  }

  // Bust any cached doc reads that include comments.
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)

  return { ok: true, count: replyRows.length }
}

/**
 * Delete an AI-authored reply. The standard deleteComment action
 * gates on `user_id = auth.uid()`, which means AI rows (user_id is
 * NULL) can never be deleted through it. This admin path deletes
 * a row only if its user_id is NULL — defense against accidentally
 * passing a human-authored id.
 */
export async function deleteAiReply(replyId: string): Promise<boolean> {
  // Require an authenticated caller before doing admin writes.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return false

  const admin = createAdminClient()
  // Look up first so we can revalidate the right document path.
  const { data: row } = await admin
    .from('document_comments')
    .select('id, document_id, user_id')
    .eq('id', replyId)
    .single()
  if (!row || row.user_id !== null) return false

  const { error } = await admin
    .from('document_comments')
    .delete()
    .eq('id', replyId)
    .is('user_id', null)
  if (error) {
    console.error('[comment-ai] AI reply delete failed:', error)
    return false
  }
  revalidatePath(`/documents/${row.document_id}`)
  revalidatePath(`/d/${row.document_id}`)
  return true
}

/**
 * Pull a JSON object out of the model's final message. We ask for
 * bare JSON in the prompt, but once tools are in play models
 * occasionally wrap it in a ```json fence or add a sentence around
 * it. Prefer a fenced block; otherwise take the outermost { … }.
 */
export type RefineRegionResult =
  | { ok: true; content: string }
  | { ok: false; error: string }

export async function refineRegionWithComment(
  documentId: string,
  regionKey: string,
  regionContent: string,
  comment: string,
  documentMarkdown: string,
): Promise<RefineRegionResult> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return { ok: false, error: 'OPENAI_API_KEY is not configured.' }
  if (!comment.trim()) return { ok: false, error: 'Comment is empty.' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to use this feature.' }

  const refineGate = await checkAndDebitCredits(createAdminClient(), user.id, 'comment_ai', documentId)
  if (!refineGate.ok) {
    return {
      ok: false,
      error: `Out of AI credits (${refineGate.used}/${refineGate.allowance} used). Upgrade your plan to keep refining.`,
    }
  }

  const systemPrompt = [
    `You are ${DOCSMITH_NAME}, a writing assistant inside a collaborative HTML document editor.`,
    'The user has left a comment/feedback on a specific section of their document.',
    'Your job: rewrite ONLY that section\'s HTML to incorporate the feedback.',
    '',
    'Rules:',
    '- Return ONLY the revised HTML for the region. No commentary, no markdown fences.',
    '- Preserve the existing HTML structure (tags, classes, IDs) as much as possible.',
    '- Apply the feedback precisely — don\'t rewrite parts the feedback doesn\'t address.',
    '- Keep the same tone and voice unless the feedback explicitly asks to change it.',
    '- If the feedback is unclear, make your best interpretation and apply it.',
  ].join('\n')

  const userMessage = [
    '## Full document context (for reference only — do NOT rewrite the whole doc):',
    documentMarkdown,
    '',
    '## Region to refine (this is the HTML you must rewrite):',
    regionContent,
    '',
    '## User feedback to apply:',
    comment,
  ].join('\n')

  try {
    const { text } = await generateText({
      model: openrouterChatModel(
        process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-4o',
      ),
      system: systemPrompt,
      prompt: userMessage,
      abortSignal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    })

    if (!text?.trim()) return { ok: false, error: 'AI returned an empty response.' }
    const cleaned = text.replace(/^```html?\s*/i, '').replace(/\s*```$/i, '').trim()
    return { ok: true, content: cleaned }
  } catch (e) {
    console.error('[comment-ai] refineRegionWithComment failed:', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Refinement failed.' }
  }
}

export type AnswerCommentResult =
  | { ok: true; answer: string }
  | { ok: false; error: string }

export async function answerSingleComment(
  documentId: string,
  regionKey: string,
  comment: string,
  documentMarkdown: string,
): Promise<AnswerCommentResult> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return { ok: false, error: 'OPENAI_API_KEY is not configured.' }
  if (!comment.trim()) return { ok: false, error: 'Comment is empty.' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to use this feature.' }

  const answerGate = await checkAndDebitCredits(createAdminClient(), user.id, 'comment_ai', documentId)
  if (!answerGate.ok) {
    return {
      ok: false,
      error: `Out of AI credits (${answerGate.used}/${answerGate.allowance} used). Upgrade your plan to keep using AI answers.`,
    }
  }

  const systemPrompt = [
    `You are ${DOCSMITH_NAME}, a concise reviewer-AI inside a collaborative document editor.`,
    'The user has asked a question about a specific section of the document.',
    'Answer their question using the document content and any attached sources.',
    '',
    'Rules:',
    '- Be concise and direct — 1-3 sentences unless the question requires more.',
    '- Prefer the document content as your source. Do not invent facts.',
    '- If the document lacks the answer, say so briefly.',
    '- Return ONLY the answer text. No markdown fences, no "Answer:" prefix.',
  ].join('\n')

  const userMessage = [
    '## Document content:',
    documentMarkdown,
    '',
    '## User question:',
    comment,
  ].join('\n')

  try {
    const { text } = await generateText({
      model: openrouterChatModel(
        process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-4o',
      ),
      system: systemPrompt,
      prompt: userMessage,
      abortSignal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    })

    if (!text?.trim()) return { ok: false, error: 'AI returned an empty response.' }
    return { ok: true, answer: text.trim() }
  } catch (e) {
    console.error('[comment-ai] answerSingleComment failed:', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to answer.' }
  }
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fenced) return fenced[1].trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start !== -1 && end > start) return text.slice(start, end + 1)
  return text.trim()
}

/**
 * Repair JSON in which the model left literal control characters
 * (newline / carriage-return / tab) unescaped inside string values —
 * invalid per the JSON spec, but common when a model writes a
 * multi-line Markdown answer by hand. Walks the text tracking whether
 * we're inside a string literal and escapes those characters in place;
 * everything outside strings is untouched.
 */
function escapeControlCharsInStrings(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (escaped) {
      out += ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      out += ch
      escaped = true
      continue
    }
    if (ch === '"') {
      inString = !inString
      out += ch
      continue
    }
    if (inString && ch === '\n') {
      out += '\\n'
    } else if (inString && ch === '\r') {
      out += '\\r'
    } else if (inString && ch === '\t') {
      out += '\\t'
    } else {
      out += ch
    }
  }
  return out
}
