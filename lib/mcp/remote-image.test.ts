import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectRasterImageType,
  downloadRemoteRasterImage,
  MCP_IMAGE_MAX_BYTES,
} from './remote-image'
import type { ValidatedPublicHttpUrl } from '@/lib/security/public-http-url'

const validateUrl = async (value: string): Promise<ValidatedPublicHttpUrl> => ({
  url: new URL(value),
  address: '203.0.113.10',
  family: 4,
})

test('detects supported raster formats from magic bytes', () => {
  assert.deepEqual(
    detectRasterImageType(Buffer.from('89504e470d0a1a0a', 'hex')),
    { contentType: 'image/png', extension: 'png' },
  )
  assert.deepEqual(
    detectRasterImageType(Buffer.from('ffd8ffdb', 'hex')),
    { contentType: 'image/jpeg', extension: 'jpg' },
  )
  assert.deepEqual(
    detectRasterImageType(Buffer.from('524946460000000057454250', 'hex')),
    { contentType: 'image/webp', extension: 'webp' },
  )
  assert.deepEqual(
    detectRasterImageType(Buffer.from('GIF89a', 'ascii')),
    { contentType: 'image/gif', extension: 'gif' },
  )
  assert.equal(detectRasterImageType(Buffer.from('<html>nope</html>')), null)
})

test('follows validated redirects and preserves the encoded bytes', async () => {
  const png = Buffer.from('89504e470d0a1a0a01020304', 'hex')
  const requested: string[] = []
  const fetchImpl = (async (input: URL | RequestInfo) => {
    const url = input.toString()
    requested.push(url)
    if (url.endsWith('/start')) {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://cdn.example.com/original.png' },
      })
    }
    return new Response(png, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    })
  }) as typeof fetch

  const image = await downloadRemoteRasterImage(
    'https://images.example.com/start',
    { fetchImpl, validateUrl },
  )

  assert.deepEqual(requested, [
    'https://images.example.com/start',
    'https://cdn.example.com/original.png',
  ])
  assert.deepEqual(image.bytes, png)
  assert.equal(image.contentType, 'image/png')
  assert.equal(image.sourceUrl, 'https://cdn.example.com/original.png')
})

test('rejects declared and streamed payloads over the image limit', async () => {
  const declaredTooLarge = (async () =>
    new Response(Buffer.from('x'), {
      headers: { 'content-length': String(MCP_IMAGE_MAX_BYTES + 1) },
    })) as typeof fetch
  await assert.rejects(
    () => downloadRemoteRasterImage('https://example.com/large.png', {
      fetchImpl: declaredTooLarge,
      validateUrl,
    }),
    /maximum 5 MB/,
  )

  const streamedTooLarge = (async () =>
    new Response(Buffer.alloc(MCP_IMAGE_MAX_BYTES + 1))) as typeof fetch
  await assert.rejects(
    () => downloadRemoteRasterImage('https://example.com/large.png', {
      fetchImpl: streamedTooLarge,
      validateUrl,
    }),
    /maximum 5 MB/,
  )
})
