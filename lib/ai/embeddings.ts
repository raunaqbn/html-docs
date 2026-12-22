/**
 * Embeddings helper for Workspace semantic search.
 *
 * GATEWAY EXEMPTION: chat completions route through OpenRouter
 * (`lib/ai/openrouter.ts`), but OpenRouter serves no embeddings endpoint, so
 * this calls the OpenAI embeddings endpoint directly and needs OPENAI_API_KEY.
 * Model: text-embedding-3-small (1536-d) — cheap and strong for RAG.
 *
 * Server-only: never import into a client bundle (reads the API key).
 */

import 'server-only'

const OPENAI_API_KEY = process.env.OPENAI_API_KEY
const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small'
const EMBED_BATCH_SIZE = 100

/** Embedding dimensionality — must match `vector(1536)` in document_chunks.sql. */
export const EMBED_DIM = 1536

/** Batch-embed texts. Returns one vector per input, in order. */
export async function embedTexts(texts: string[], timeoutMs = 30_000): Promise<number[][]> {
  if (texts.length === 0) return []
  if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set')

  const embeddings: number[][] = []
  for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBED_BATCH_SIZE)
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({ model: EMBED_MODEL, input: batch }),
    })
    if (!res.ok) {
      throw new Error(`OpenAI embeddings failed: ${res.status} ${await res.text()}`)
    }
    const json = (await res.json()) as {
      data: { embedding: number[]; index: number }[]
    }
    embeddings.push(
      ...json.data
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((d) => d.embedding),
    )
  }
  return embeddings
}

/** Embed a single text. */
export async function embedText(text: string): Promise<number[]> {
  const [vec] = await embedTexts([text], 5_000)
  return vec
}

/**
 * Format an embedding as a pgvector literal (`[0.1,0.2,…]`) for insertion via
 * supabase-js / RPC params, which send JSON rather than a native vector.
 */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(',')}]`
}
