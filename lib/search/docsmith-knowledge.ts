import type { RetrievedChunk } from '@/lib/search/retrieve'
import {
  prepareKnowledgeSources,
  type KnowledgeAnswerSource,
} from '@/lib/search/answer-core'

/**
 * Shape retrieved chunks for Docsmith's personal-library search tool.
 * Owners always land in the editor, even when the index stores a public URL.
 */
export function prepareDocsmithKnowledgeSources(
  hits: RetrievedChunk[],
): KnowledgeAnswerSource[] {
  return prepareKnowledgeSources(hits).map((source) => ({
    ...source,
    url: `/documents/${source.documentId}`,
  }))
}
