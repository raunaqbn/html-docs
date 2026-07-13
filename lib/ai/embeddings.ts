/**
 * Embeddings helper for Workspace semantic search.
 *
 * Uses the OpenAI embeddings endpoint directly via fetch, matching the existing
 * OpenAI call style in this repo (e.g. lib/beautify-core.ts). `OPENAI_API_KEY`
 * from env. Model: text-embedding-3-small (1536-d) — cheap and strong for RAG.
 *
 * Server-only: never import into a client bundle (reads the API key).
 */

import 'server-only'

const OPENAI_API_KEY = process.env.OPENAI_API_KEY
const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small'

/** Embedding dimensionality — must match `vector(1536)` in document_chunks.sql. */
export const EMBED_DIM = 1536

/** Batch-embed texts. Returns one vector per input, in order. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []
  if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set')

  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({ model: EMBED_MODEL, input: texts }),
  })
  if (!res.ok) {
    throw new Error(`OpenAI embeddings failed: ${res.status} ${await res.text()}`)
  }
  const json = (await res.json()) as { data: { embedding: number[]; index: number }[] }
  // Preserve request order regardless of response ordering.
  return json.data
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding)
}

/** Embed a single text. */
export async function embedText(text: string): Promise<number[]> {
  const [vec] = await embedTexts([text])
  return vec
}

/**
 * Format an embedding as a pgvector literal (`[0.1,0.2,…]`) for insertion via
 * supabase-js / RPC params, which send JSON rather than a native vector.
 */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(',')}]`
}

/**
 * Split plain text into overlapping chunks for embedding. Callers strip HTML to
 * text first (the indexer reuses the doc's rendered text). Chunks break on
 * paragraph/whitespace boundaries near the target size to avoid mid-word cuts.
 */
export function chunkText(
  text: string,
  opts: { maxChars?: number; overlap?: number } = {},
): string[] {
  const maxChars = opts.maxChars ?? 2000 // ~500 tokens
  const overlap = opts.overlap ?? 200
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [clean]

  const chunks: string[] = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(start + maxChars, clean.length)
    if (end < clean.length) {
      // Prefer a nearby whitespace boundary so we don't split a word.
      const boundary = clean.lastIndexOf(' ', end)
      if (boundary > start + maxChars * 0.6) end = boundary
    }
    chunks.push(clean.slice(start, end).trim())
    if (end >= clean.length) break
    start = Math.max(end - overlap, start + 1)
  }
  return chunks
}
