'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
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
    '- Use ONLY the document content as your source. Do not invent facts.',
    '- If the document does not contain enough information to answer, say so plainly.',
    '- Keep replies short — one to three sentences unless the question genuinely needs more.',
    '- Do not preface with greetings or sign-offs. The reply is a comment thread message.',
    '- Do not repeat existing replies in the thread; address only what the question asks.',
    'Output format: a JSON object {"answers":[{"id":"<comment-id>","answer":"<your reply>"}]}, one entry per question, in input order. No commentary outside the JSON.',
  ].join('\n')

  const userPrompt = `Document:\n\n${documentMarkdown}\n\n---\n\nAnswer the following ${targets.length} comment${targets.length === 1 ? '' : 's'}:\n\n${commentBlocks}`

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'
  let response: Response
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
  } catch (e) {
    console.error('[comment-ai] OpenAI fetch failed:', e)
    return { ok: false, error: 'AI request failed — try again.' }
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    console.error('[comment-ai] OpenAI non-2xx:', response.status, errBody.slice(0, 500))
    return { ok: false, error: `AI returned ${response.status}.` }
  }

  let json: unknown
  try {
    json = await response.json()
  } catch (e) {
    console.error('[comment-ai] OpenAI body parse failed:', e)
    return { ok: false, error: 'Could not parse AI response.' }
  }

  const content =
    (json as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message
      ?.content
  if (!content || typeof content !== 'string') {
    return { ok: false, error: 'AI returned no content.' }
  }

  let parsed: { answers?: Array<{ id?: string; answer?: string }> }
  try {
    parsed = JSON.parse(content)
  } catch (e) {
    console.error('[comment-ai] JSON parse failed; raw:', content.slice(0, 500))
    return { ok: false, error: 'AI returned malformed JSON.' }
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
