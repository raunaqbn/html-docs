import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDocsmithInstructions,
  buildDocsmithTools,
  DocsmithRealtimeSession,
  type DocsmithRealtimeDependencies,
  type DocsmithVoiceStatus,
} from './docsmith-realtime'

type TestableSession = {
  handleServerEvent: (event: unknown) => void
}

function createHarness() {
  const statuses: DocsmithVoiceStatus[] = []
  const captions: string[] = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async () => ({ ok: true }),
    onStatus: (status) => statuses.push(status),
    onTranscript: () => {},
    onAssistantCaption: (caption) => captions.push(caption),
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: () => {},
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const send = (event: unknown) => {
    ;(session as unknown as TestableSession).handleServerEvent(event)
  }
  return { session, statuses, captions, send }
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

test('region voice mode exposes precise formatting and editable multi-block tools', () => {
  const tools = buildDocsmithTools('regions', true)
  assert.ok(tools.some((tool) => tool.name === 'apply_region_commands'))
  assert.ok(
    tools.some((tool) => tool.name === 'replace_region_with_blocks'),
  )
  assert.ok(
    tools.some((tool) => tool.name === 'replace_document_with_blocks'),
  )
  assert.ok(tools.some((tool) => tool.name === 'insert_visual'))
  const commandTool = tools.find(
    (tool) => tool.name === 'apply_region_commands',
  )
  assert.match(JSON.stringify(commandTool), /set_block_style/)
  assert.match(JSON.stringify(commandTool), /indentPx/)
  const instructions = buildDocsmithInstructions({
    documentTitle: 'Draft',
    editorEngine: 'regions',
    canEdit: true,
  })
  assert.match(
    instructions,
    /every heading, paragraph, and list remains independently editable and commentable/,
  )
  assert.match(instructions, /use one document title/)
  assert.match(instructions, /short paragraphs, semantic bullet lists/)
  assert.match(instructions, /recovery version/)
})

test('structured voice mode exposes exact range marks and clean hierarchy guidance', () => {
  const tools = buildDocsmithTools('structured', true)
  const commandTool = tools.find(
    (tool) => tool.name === 'apply_structured_commands',
  )
  assert.ok(commandTool)
  assert.match(JSON.stringify(commandTool), /set_marks/)
  assert.match(JSON.stringify(commandTool), /textStyle/)
  assert.match(JSON.stringify(commandTool), /replace_document/)
  assert.ok(tools.some((tool) => tool.name === 'insert_visual'))

  const instructions = buildDocsmithInstructions({
    documentTitle: 'Draft',
    editorEngine: 'structured',
    canEdit: true,
  })
  assert.match(instructions, /node-relative character offsets/)
  assert.match(instructions, /consistent section-heading levels/)
})

test('keeps lip sync active until the WebRTC output buffer is drained', async () => {
  const { session, statuses, captions, send } = createHarness()

  send({
    type: 'output_audio_buffer.started',
    response_id: 'response-1',
  })
  send({
    type: 'response.output_audio_transcript.delta',
    response_id: 'response-1',
    delta: 'This audio is still playing.',
  })
  send({
    type: 'response.output_audio.done',
    response_id: 'response-1',
  })
  send({
    type: 'response.done',
    response: { id: 'response-1', status: 'completed', output: [] },
  })

  await wait(700)
  assert.equal(statuses.at(-1), 'speaking')
  assert.equal(captions.at(-1), 'This audio is still playing.')

  send({
    type: 'output_audio_buffer.stopped',
    response_id: 'response-1',
  })
  await wait(180)

  assert.equal(statuses.at(-1), 'listening')
  assert.equal(captions.at(-1), '')
  await session.stop()
})

test('ends lip sync when interrupted audio is cleared', async () => {
  const { session, statuses, send } = createHarness()

  send({
    type: 'output_audio_buffer.started',
    response_id: 'response-2',
  })
  send({
    type: 'output_audio_buffer.cleared',
    response_id: 'response-2',
  })
  await wait(20)

  assert.equal(statuses.at(-1), 'listening')
  await session.stop()
})

test('defers muted state until the current spoken audio finishes', async () => {
  const { session, statuses, send } = createHarness()

  send({
    type: 'output_audio_buffer.started',
    response_id: 'response-3',
  })
  session.setMuted(true)

  assert.equal(statuses.at(-1), 'speaking')

  send({
    type: 'output_audio_buffer.stopped',
    response_id: 'response-3',
  })
  await wait(180)

  assert.equal(statuses.at(-1), 'muted')
  await session.stop()
})
