import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { AddressInfo } from 'node:net'
import { openAiCompatibleAdapter } from './openai-compatible-adapter'
import type { AgentEvent } from './types'

function sse(response: http.ServerResponse, chunks: unknown[]): void {
  response.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const chunk of chunks) response.write(`data: ${JSON.stringify(chunk)}\n\n`)
  response.end('data: [DONE]\n\n')
}

test('Docsmith API tools read and edit only the bound document', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'htmldocs-muse-test-'))
  const docPath = path.join(root, 'document.html')
  await fs.writeFile(docPath, '<h1 data-editable-region="title">Before</h1>', 'utf8')

  let requestNumber = 0
  const server = http.createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    const body = JSON.parse(raw) as { messages: Array<{ role: string; content?: string }> }
    requestNumber++

    if (requestNumber === 1) {
      sse(response, [{
        choices: [{ delta: { tool_calls: [{ index: 0, id: 'read-1', type: 'function', function: { name: 'read_document', arguments: '' } }] } }],
      }])
      return
    }
    if (requestNumber === 2) {
      assert.match(body.messages.at(-1)?.content ?? '', />Before</)
      sse(response, [{
        choices: [{ delta: { tool_calls: [{ index: 0, id: 'edit-1', type: 'function', function: { name: 'edit_document', arguments: JSON.stringify({ old_text: '>Before<', new_text: '>After<' }) } }] } }],
      }])
      return
    }
    sse(response, [{ choices: [{ delta: { content: 'Updated.' } }] }])
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  try {
    const port = (server.address() as AddressInfo).port
    const adapter = openAiCompatibleAdapter({
      endpoint: `http://127.0.0.1:${port}/v1/chat/completions`,
      model: 'muse-test',
      apiKey: 'test-key',
    })
    const process = adapter.start({
      cwd: root,
      permissionMode: 'acceptEdits',
      documentPath: docPath,
      systemPromptAppend: 'Read before editing.',
    })
    const events: AgentEvent[] = []
    const complete = new Promise<Extract<AgentEvent, { type: 'turn-complete' }>>((resolve) => {
      process.onEvent((event) => {
        events.push(event)
        if (event.type === 'turn-complete') resolve(event)
      })
    })

    process.send('Change Before to After.')
    const result = await complete

    assert.equal(result.isError, false)
    assert.equal(result.resultText, 'Updated.')
    assert.equal(await fs.readFile(docPath, 'utf8'), '<h1 data-editable-region="title">After</h1>')
    assert.deepEqual(
      events.filter((event) => event.type === 'tool-use').map((event) => event.toolName),
      ['Read', 'Edit'],
    )
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('Docsmith rejects a document path outside the vault', () => {
  const adapter = openAiCompatibleAdapter({
    endpoint: 'https://example.com/v1/chat/completions',
    model: 'muse-test',
    apiKey: 'test-key',
  })
  assert.throws(() => adapter.start({
    cwd: '/tmp/example-vault',
    permissionMode: 'acceptEdits',
    documentPath: '/tmp/other/document.html',
  }), /inside the active vault/)
})
