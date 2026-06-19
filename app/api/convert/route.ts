/**
 * POST /api/convert
 *
 * Converts pasted content (plaintext, HTML, markdown) into a polished
 * HTML document in a single LLM pass that combines the chosen
 * transformation with the chosen output format.
 *
 * Streams the OpenAI response as SSE so the client can show
 * incremental progress and render the preview as chunks arrive.
 */

import {
  buildBeautifySystemPrompt,
  buildBeautifyUserPrompt,
  type ConvertRequest,
} from '@/lib/beautify'

export const runtime = 'nodejs'
export const maxDuration = 120

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return Response.json(
      { error: 'OPENAI_API_KEY is not configured on the server.' },
      { status: 500 },
    )
  }

  let body: ConvertRequest
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  if (!body.content?.trim()) {
    return Response.json({ error: 'Content is required.' }, { status: 400 })
  }

  // Cap input size (~200KB ≈ 50-60K tokens)
  if (body.content.length > 200_000) {
    return Response.json(
      { error: 'Content is too large. Please use a shorter document.' },
      { status: 400 },
    )
  }

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'
  const systemPrompt = buildBeautifySystemPrompt(body)
  const userPrompt = buildBeautifyUserPrompt(body)

  let response: Response
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(240_000),
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[convert] OpenAI request failed:', msg)
    return Response.json(
      { error: `OpenAI request failed: ${msg}` },
      { status: 502 },
    )
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    console.error('[convert] OpenAI non-2xx:', response.status, errBody.slice(0, 500))
    return Response.json(
      { error: `OpenAI returned ${response.status}` },
      { status: 502 },
    )
  }

  // Stream the SSE response through to the client. Each chunk is a
  // JSON line: { content: "..." } or { done: true }.
  const reader = response.body?.getReader()
  if (!reader) {
    return Response.json({ error: 'No response body.' }, { status: 502 })
  }

  const encoder = new TextEncoder()
  const decoder = new TextDecoder()

  const stream = new ReadableStream({
    async pull(controller) {
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
          controller.close()
          return
        }
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          if (data === '[DONE]') {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
            controller.close()
            return
          }
          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta?.content
            if (delta) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ content: delta })}\n\n`),
              )
            }
          } catch {
            // skip malformed chunks
          }
        }
      }
    },
    cancel() {
      reader.cancel()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
