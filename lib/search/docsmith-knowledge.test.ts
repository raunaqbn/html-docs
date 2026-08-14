import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareDocsmithKnowledgeSources } from './docsmith-knowledge'

test('Docsmith knowledge sources are deduplicated, numbered, and owner-routable', () => {
  const sources = prepareDocsmithKnowledgeSources([
    {
      documentId: 'doc-a',
      title: 'Project Atlas',
      url: '/d/doc-a',
      snippet: '<b>Launch</b> in September',
      score: 0.9,
    },
    {
      documentId: 'doc-a',
      title: 'Project Atlas',
      url: '/d/doc-a',
      snippet: 'Duplicate chunk',
      score: 0.8,
    },
    {
      documentId: 'doc-b',
      title: 'Hiring Plan',
      url: '',
      snippet: 'Add two designers',
      score: 0.7,
    },
  ])

  assert.deepEqual(
    sources.map(({ citation, documentId, url, snippet }) => ({
      citation,
      documentId,
      url,
      snippet,
    })),
    [
      {
        citation: 1,
        documentId: 'doc-a',
        url: '/documents/doc-a',
        snippet: 'Launch in September',
      },
      {
        citation: 2,
        documentId: 'doc-b',
        url: '/documents/doc-b',
        snippet: 'Add two designers',
      },
    ],
  )
})
