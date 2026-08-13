import assert from 'node:assert/strict'
import test from 'node:test'
import { createHmac } from 'node:crypto'
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
} from './crypto'
import {
  createZoomOAuthState,
  verifyZoomOAuthState,
  verifyZoomWebhook,
} from './zoom'
import {
  hashOAuthSecret,
  normalizeScopes,
  validRedirectUri,
} from '../oauth-server'

test('integration secrets round-trip and do not expose plaintext', () => {
  process.env.INTEGRATION_ENCRYPTION_KEY = 'test-only-secret-with-enough-entropy'
  const plaintext = 'grn_super_secret'
  const encrypted = encryptIntegrationSecret(plaintext)
  assert.match(encrypted, /^v1\./)
  assert.equal(encrypted.includes(plaintext), false)
  assert.equal(decryptIntegrationSecret(encrypted), plaintext)
})

test('Zoom OAuth state is signed and rejects tampering', () => {
  process.env.INTEGRATION_ENCRYPTION_KEY = 'test-only-secret-with-enough-entropy'
  const state = createZoomOAuthState('38d615bf-7978-4c28-af71-12017db67991')
  assert.equal(verifyZoomOAuthState(state)?.userId, '38d615bf-7978-4c28-af71-12017db67991')
  assert.equal(verifyZoomOAuthState(`${state}x`), null)
})

test('Zoom webhook signature validation accepts only fresh signed bodies', () => {
  process.env.ZOOM_WEBHOOK_SECRET_TOKEN = 'zoom-test-secret'
  const body = JSON.stringify({ event: 'meeting.summary_completed' })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = `v0=${createHmac('sha256', 'zoom-test-secret')
    .update(`v0:${timestamp}:${body}`)
    .digest('hex')}`
  assert.equal(verifyZoomWebhook(body, timestamp, signature), true)
  assert.equal(verifyZoomWebhook(`${body} `, timestamp, signature), false)
})

test('OAuth helpers enforce exact safe redirects and supported scopes', () => {
  assert.equal(validRedirectUri('https://chatgpt.com/connector/callback'), true)
  assert.equal(validRedirectUri('http://localhost:8123/callback'), true)
  assert.equal(validRedirectUri('http://example.com/callback'), false)
  assert.equal(validRedirectUri('https://example.com/callback#fragment'), false)
  assert.equal(normalizeScopes('documents:read offline_access'), 'documents:read offline_access')
  assert.throws(() => normalizeScopes('admin'))
  assert.equal(hashOAuthSecret('token'), hashOAuthSecret('token'))
  assert.notEqual(hashOAuthSecret('token'), hashOAuthSecret('other'))
})
