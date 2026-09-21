import { generateText } from 'ai'
import { isOpenRouterConfigured, openrouterChatModel } from '@/lib/ai/openrouter'

export const runtime = 'nodejs'
export const maxDuration = 60

type RefineRequestBody = {
  regionContent: string
  selectedText: string
  instruction: string
}

export async function POST(req: Request) {
  if (!isOpenRouterConfigured()) {
    return Response.json({ error: 'OPENROUTER_API_KEY is not configured.' }, { status: 500 })
  }

  let body: RefineRequestBody
  try {
    body = (await req.json()) as RefineRequestBody
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const { regionContent, selectedText, instruction } = body
  if (!regionContent || !instruction) {
    return Response.json({ error: 'Missing regionContent or instruction.' }, { status: 400 })
  }

  const model = process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini'

  const systemPrompt = [
    'You are a writing assistant that refines HTML content based on user feedback.',
    'You will be given the full HTML content of an editable region, the user\'s selected text within it (if any), and their refinement instruction.',
    '',
    'Rules:',
    '- If selected text is provided, ONLY modify that portion of the content. Keep everything else exactly the same.',
    '- If no selected text is provided, refine the entire region content.',
    '- When the instruction requires structural changes (converting paragraphs to bullet lists, creating tables, splitting into headings, etc.), make the appropriate HTML structure changes. Use proper semantic HTML: <ul>/<ol> with <li> for lists, <table> for tables, <h1>-<h6> for headings, <blockquote> for quotes.',
    '- For simple text edits (rewording, fixing typos, shortening), preserve the existing HTML structure.',
    '- Return ONLY the refined HTML content. No explanation, no markdown fences, no preamble.',
    '- Never use markdown-style formatting (dashes, asterisks, indentation) as a substitute for proper HTML elements. If the user asks for bullet points, return <ul><li> elements, not lines starting with "- ".',
    '- The output must be valid HTML that can replace the original region content directly.',
  ].join('\n')

  const userPrompt = [
    '## Region Content (full HTML):',
    regionContent,
    '',
    selectedText ? `## Selected Text:\n${selectedText}\n` : '## Selected Text:\n(none — refine the entire region)\n',
    `## Instruction:\n${instruction}`,
  ].join('\n')

  try {
    const result = await generateText({
      model: openrouterChatModel(model),
      system: systemPrompt,
      prompt: userPrompt,
    })

    return Response.json({ refinedContent: result.text })
  } catch (error) {
    console.error('[refine] AI generation failed:', error)
    return Response.json(
      { error: error instanceof Error ? error.message : 'AI refinement failed.' },
      { status: 500 },
    )
  }
}
