import assert from 'node:assert/strict'
import test from 'node:test'
import { assertPublicHttpUrl, isBlockedNetworkAddress } from './public-http-url'

test('blocks private, loopback, metadata, and reserved addresses', () => {
  for (const address of [
    '0.0.0.0',
    '10.1.2.3',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '::1',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isBlockedNetworkAddress(address), true, address)
  }
  assert.equal(isBlockedNetworkAddress('8.8.8.8'), false)
  assert.equal(isBlockedNetworkAddress('2606:4700:4700::1111'), false)
})

test('rejects local hostnames and non-http schemes before fetching', async () => {
  await assert.rejects(() => assertPublicHttpUrl('http://localhost/admin'))
  await assert.rejects(() => assertPublicHttpUrl('http://service.internal/'))
  await assert.rejects(() => assertPublicHttpUrl('file:///etc/passwd'))
  await assert.rejects(() => assertPublicHttpUrl('http://user:pass@example.com'))
})
