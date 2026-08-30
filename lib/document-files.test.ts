import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectNativeDocumentType,
  formatMediaTime,
} from './document-files'

test('detectNativeDocumentType recognizes the supported drive formats', () => {
  assert.equal(detectNativeDocumentType('paper.pdf', ''), 'pdf')
  assert.equal(detectNativeDocumentType('interview.mp3', ''), 'audio')
  assert.equal(detectNativeDocumentType('launch.MP4', ''), 'video')
  assert.equal(detectNativeDocumentType('recording', 'audio/mpeg'), 'audio')
  assert.equal(detectNativeDocumentType('clip.bin', 'video/webm; codecs=vp9'), 'video')
  assert.equal(detectNativeDocumentType('notes.docx', ''), null)
})

test('formatMediaTime produces stable timestamp labels', () => {
  assert.equal(formatMediaTime(0), '0:00')
  assert.equal(formatMediaTime(65.9), '1:05')
  assert.equal(formatMediaTime(3661), '1:01:01')
  assert.equal(formatMediaTime(Number.NaN), '0:00')
})
