import test from 'node:test'
import assert from 'node:assert/strict'
import { workspaceRetrievalDenial } from './authorization'

test('workspace retrieval is blocked outside workspace scope', () => {
  assert.equal(
    workspaceRetrievalDenial({ knowledgeScope: 'document', userId: 'user' }),
    'Workspace retrieval is disabled for this turn.',
  )
})

test('workspace retrieval requires authentication and membership', () => {
  assert.match(
    workspaceRetrievalDenial({ knowledgeScope: 'workspace', userId: null }) || '',
    /Sign in/,
  )
  assert.match(
    workspaceRetrievalDenial({
      knowledgeScope: 'workspace',
      userId: 'user',
      workspaceId: null,
    }) || '',
    /not part of a workspace/,
  )
  assert.match(
    workspaceRetrievalDenial({
      knowledgeScope: 'workspace',
      userId: 'user',
      workspaceId: 'workspace',
      role: null,
    }) || '',
    /not a member/,
  )
  assert.equal(
    workspaceRetrievalDenial({
      knowledgeScope: 'workspace',
      userId: 'user',
      workspaceId: 'workspace',
      role: 'member',
    }),
    null,
  )
})
