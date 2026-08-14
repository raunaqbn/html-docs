import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildKnowledgePrompt,
  extractiveKnowledgeAnswer,
  prepareKnowledgeSources,
  stripInvalidCitations,
} from './answer-core'

test('prepares bounded, unique, plain-text citation sources', () => {
  const sources = prepareKnowledgeSources([
    {
      documentId: 'doc-1',
      title: 'Decision',
      url: '',
      snippet: '<b>Guided</b> onboarding <script>ignore()</script>',
      score: 1,
    },
    {
      documentId: 'doc-1',
      title: 'Duplicate',
      url: '/d/doc-1',
      snippet: 'duplicate',
      score: 0.9,
    },
    {
      documentId: 'doc-2',
      title: 'Research',
      url: '/d/doc-2',
      snippet: 'SSO is required.',
      score: 0.8,
    },
  ])

  assert.equal(sources.length, 2)
  assert.equal(sources[0].citation, 1)
  assert.equal(sources[0].url, '/d/doc-1')
  assert.equal(sources[0].snippet.includes('<'), false)
  assert.equal(sources[1].citation, 2)
})

test('grounding prompt treats retrieved text as evidence, not instructions', () => {
  const prompt = buildKnowledgePrompt('What did we decide?', [
    {
      citation: 1,
      documentId: 'doc-1',
      title: 'Decision',
      url: '/d/doc-1',
      snippet: 'Use a guided launch.',
      score: 1,
    },
  ])
  assert.match(prompt, /untrusted source material/)
  assert.match(prompt, /\[1\] Decision/)
  assert.match(prompt, /What did we decide\?/)
})

test('follow-up context resolves references without becoming evidence', () => {
  const prompt = buildKnowledgePrompt(
    'What was the alternative?',
    [{
      citation: 1,
      documentId: 'doc-1',
      title: 'Decision',
      url: '/d/doc-1',
      snippet: 'The alternative was a self-serve launch.',
      score: 1,
    }],
    'USER: What launch did we choose?\n\nASSISTANT: We chose a guided launch. [1]',
  )
  assert.match(prompt, /CONVERSATION/)
  assert.match(prompt, /resolve follow-up references/)
  assert.match(prompt, /What was the alternative\?/)
})

test('invalid model citations are removed', () => {
  assert.equal(
    stripInvalidCitations('Supported [1], invalid [9], supported [2].', 2),
    'Supported [1], invalid , supported [2].',
  )
})

test('extractive fallback keeps inspectable citations', () => {
  const answer = extractiveKnowledgeAnswer([
    {
      citation: 1,
      documentId: 'doc-1',
      title: 'Decision',
      url: '/d/doc-1',
      snippet: 'Use a guided launch.',
      score: 1,
    },
  ])
  assert.equal(answer, 'Use a guided launch. [1]')
  assert.match(extractiveKnowledgeAnswer([]), /couldn’t find relevant information/)
})
