import { NextResponse } from 'next/server'
import { generateText } from 'ai'
import { openrouterChatModel } from '@/lib/ai/openrouter'

export const runtime = 'nodejs'
export const maxDuration = 120

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

interface CleanupBody {
  documentId?: unknown
  sessionId?: unknown
  rawTranscript?: unknown
  userInstruction?: unknown
  chatHistory?: unknown
}

interface CleanupBlock {
  tag: string
  html: string
}

const SYSTEM_PROMPT = `You are an expert meeting-notes editor. You have a raw, unedited transcript from a meeting recording. The user will tell you how they want it structured, cleaned up, or transformed.

Rules:
- Remove filler words (um, uh, like, you know, I mean, so, basically, actually, right) unless told otherwise.
- Fix grammar and punctuation. Write in clear, concise prose.
- Do NOT invent facts, names, dates, or decisions not in the transcript.
- If the transcript is short, produce proportionally short output — don't pad.
- Follow the user's instructions precisely. If they ask for bullet points, use bullet points. If they ask for a summary, summarize. If they ask for action items, extract action items.

Return a JSON object with two fields:
- "summary": a 1-2 sentence description of what you did (shown to the user as a chat response)
- "blocks": an array of content blocks, each with:
  - "tag": one of "h2", "h3", "p", "li", "blockquote"
  - "html": the inner HTML content

For bullet lists, emit each bullet as a separate block with tag "li".
Emit section headings as "h2" or "h3" blocks before their content.

Return ONLY valid JSON. No markdown fences, no commentary outside the JSON.`

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'OPENAI_API_KEY is not configured.' },
      { status: 500 },
    )
  }

  let body: CleanupBody
  try {
    body = (await req.json()) as CleanupBody
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 })
  }

  const rawTranscript =
    typeof body.rawTranscript === 'string' ? body.rawTranscript.trim() : ''
  if (!rawTranscript) {
    return NextResponse.json(
      { error: '`rawTranscript` is required.' },
      { status: 400 },
    )
  }

  const userInstruction =
    typeof body.userInstruction === 'string'
      ? body.userInstruction.trim()
      : 'Structure this as polished meeting notes with sections for Summary, Key Discussion Points, Decisions, Action Items, and Next Steps.'

  const chatHistory = Array.isArray(body.chatHistory)
    ? (body.chatHistory as ChatMessage[]).filter(
        (m) =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string',
      )
    : []

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  // Build messages: system prompt with transcript context, then chat
  // history (if any), then the current user instruction.
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = []

  // First user message provides the transcript
  messages.push({
    role: 'user',
    content: `Here is the raw meeting transcript:\n\n${rawTranscript}`,
  })

  // Replay prior chat turns (if refining iteratively)
  for (const msg of chatHistory.slice(0, -1)) {
    // Skip the last user message — we'll use userInstruction instead
    messages.push({ role: msg.role, content: msg.content })
  }

  // Current instruction
  messages.push({
    role: 'user',
    content: userInstruction,
  })

  try {
    const result = await generateText({
      model: openrouterChatModel(model),
      system: SYSTEM_PROMPT,
      messages,
    })

    const text = result.text.trim()
    const cleaned = text
      .replace(/^```json?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()

    let blocks: CleanupBlock[]
    let summary: string | undefined
    try {
      const parsed = JSON.parse(cleaned) as {
        blocks?: CleanupBlock[]
        summary?: string
      }
      if (!Array.isArray(parsed.blocks)) {
        throw new Error('Missing blocks array')
      }
      blocks = parsed.blocks.filter(
        (b): b is CleanupBlock =>
          typeof b.tag === 'string' && typeof b.html === 'string',
      )
      summary = typeof parsed.summary === 'string' ? parsed.summary : undefined
    } catch {
      console.error(
        '[transcribe/cleanup] Failed to parse AI response:',
        cleaned.slice(0, 500),
      )
      return NextResponse.json(
        { error: 'AI returned invalid format. Please try again.' },
        { status: 502 },
      )
    }

    return NextResponse.json({ blocks, summary })
  } catch (err) {
    console.error('[transcribe/cleanup] generateText failed:', err)
    return NextResponse.json(
      { error: 'AI cleanup failed. Please try again.' },
      { status: 502 },
    )
  }
}
