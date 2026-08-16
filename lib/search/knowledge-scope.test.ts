import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDocsmithKnowledgeScope } from './knowledge-scope'

test('normalizes supported Docsmith knowledge scopes', () => {
  assert.equal(normalizeDocsmithKnowledgeScope('document'), 'document')
  assert.equal(normalizeDocsmithKnowledgeScope('library'), 'library')
  assert.equal(normalizeDocsmithKnowledgeScope('workspace'), 'workspace')
  assert.equal(normalizeDocsmithKnowledgeScope('internet'), 'internet')
})

test('falls back to the open document for invalid knowledge scopes', () => {
  assert.equal(normalizeDocsmithKnowledgeScope('everything'), 'document')
  assert.equal(normalizeDocsmithKnowledgeScope(null), 'document')
})
