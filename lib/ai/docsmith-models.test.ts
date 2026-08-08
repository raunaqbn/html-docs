import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_DOCSMITH_MODEL,
  DOCSMITH_MODELS,
  docsmithProviderForModel,
} from './docsmith-models'

test('Muse Spark is the default editor Docsmith model', () => {
  assert.equal(DEFAULT_DOCSMITH_MODEL, 'muse-spark-1.2-contributor')
  assert.equal(DOCSMITH_MODELS[0].id, DEFAULT_DOCSMITH_MODEL)
  assert.equal(DOCSMITH_MODELS[0].provider, 'Meta Contributor')
  assert.match(DOCSMITH_MODELS[0].description ?? '', /may be used to improve Meta models/)
})

test('Docsmith routes each model family to its provider', () => {
  assert.equal(docsmithProviderForModel('muse-spark-1.2'), 'meta')
  assert.equal(docsmithProviderForModel('muse-spark-1.2-contributor'), 'meta')
  assert.equal(docsmithProviderForModel('@oi/beta'), 'openinfer')
  assert.equal(docsmithProviderForModel('gpt-5.5'), 'openai')
})
