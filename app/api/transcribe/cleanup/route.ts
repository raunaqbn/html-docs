import { NextResponse } from 'next/server'
import { generateText } from 'ai'
import { openai } from '@ai-sdk/openai'

export const runtime = 'nodejs'
export const maxDuration = 120

interface CleanupBody {
  documentId?: unknown
  sessionId?: unknown
  rawTranscript?: unknown
}

interface CleanupBlock {
  tag: string
  html: string
}

const CLEANUP_SYSTEM_PROMPT = `You are an expert meeting-notes editor. The user will give you a raw, unedited transcript of a meeting. Your job is to transform it into polished, structured meeting notes.

Rules:
- Remove filler words (um, uh, like, you know, I mean, so, basically, actually, right).
- Fix grammar and punctuation. Write in clear, concise prose.
- Organize into logical sections. Only include sections that have actual content from the transcript.
- Use these section headings as appropriate:
  • Meeting Summary (1-3 sentence overview)
  • Key Discussion Points
  • Decisions Made
  • Action Items (include owner name if identifiable from the transcript)
  • Next Steps
- Do NOT invent facts, names, dates, or decisions not in the transcript.
- If the transcript is very short or has little substance, produce a shorter output — don't pad.

Return your response as a JSON object with a "blocks" array. Each block has:
- "tag": one of "h2", "p", "li"
- "html": the inner HTML content

For bullet lists, emit each bullet as a separate block with tag "li".
Before each list, emit an "h2" block for the section heading.

Example output:
{
  "blocks": [
    { "tag": "h2", "html": "Meeting Summary" },
    { "tag": "p", "html": "The team discussed the Q3 roadmap and agreed on priorities." },
    { "tag": "h2", "html": "Action Items" },
    { "tag": "li", "html": "Alice: Draft the RFC by Friday" },
    { "tag": "li", "html": "Bob: Set up the staging environment" }
  ]
}

Return ONLY valid JSON. No markdown fences, no commentary.`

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

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  try {
    const result = await generateText({
      model: openai(model),
      system: CLEANUP_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `Raw meeting transcript:\n\n${rawTranscript}`,
        },
      ],
    })

    const text = result.text.trim()
    // Strip markdown code fences if the model wrapped the JSON
    const cleaned = text
      .replace(/^```json?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()

    let blocks: CleanupBlock[]
    try {
      const parsed = JSON.parse(cleaned) as { blocks?: CleanupBlock[] }
      if (!Array.isArray(parsed.blocks)) {
        throw new Error('Missing blocks array')
      }
      blocks = parsed.blocks.filter(
        (b): b is CleanupBlock =>
          typeof b.tag === 'string' && typeof b.html === 'string',
      )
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

    return NextResponse.json({ blocks })
  } catch (err) {
    console.error('[transcribe/cleanup] generateText failed:', err)
    return NextResponse.json(
      { error: 'AI cleanup failed. Please try again.' },
      { status: 502 },
    )
  }
}
