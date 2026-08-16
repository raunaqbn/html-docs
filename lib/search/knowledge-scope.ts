export const DOCSMITH_KNOWLEDGE_SCOPES = [
  'document',
  'library',
  'workspace',
  'internet',
] as const

export type DocsmithKnowledgeScope =
  (typeof DOCSMITH_KNOWLEDGE_SCOPES)[number]

export function normalizeDocsmithKnowledgeScope(
  value: unknown,
): DocsmithKnowledgeScope {
  return DOCSMITH_KNOWLEDGE_SCOPES.includes(
    value as DocsmithKnowledgeScope,
  )
    ? (value as DocsmithKnowledgeScope)
    : 'document'
}
