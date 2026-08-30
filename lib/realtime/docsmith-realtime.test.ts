import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDocsmithVoiceResponse,
  buildDocsmithInstructions,
  buildDocsmithLibraryInstructions,
  buildDocsmithLibraryTools,
  buildDocsmithTools,
  classifyDocsmithVoiceIntent,
  DocsmithRealtimeSession,
  mutationToolNamesForVoiceIntent,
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

test('library voice mode searches and creates with the same Docsmith identity', () => {
  const tools = buildDocsmithLibraryTools()
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ['search_my_documents', 'create_document'],
  )
  assert.match(JSON.stringify(tools), /indexed HTML Docs library/)
  assert.match(JSON.stringify(tools), /semantic HTML/)

  const instructions = buildDocsmithLibraryInstructions()
  assert.match(instructions, /same embodied paperclip writing partner/)
  assert.match(instructions, /call search_my_documents before answering/)
  assert.match(instructions, /Voice is another way to work with the same Docsmith/)
})

test('classifies explicit voice edits without turning brainstorm questions into mutations', () => {
  assert.deepEqual(
    classifyDocsmithVoiceIntent(
      'Replace the whole document with a beautiful itinerary and add a timeline visualization.',
    ),
    { kind: 'replace-document', addVisualAfter: true },
  )
  assert.equal(
    classifyDocsmithVoiceIntent(
      'Can you generate this into a beautiful HTML style format with SVGs?',
    ).kind,
    'visual',
  )
  assert.equal(
    classifyDocsmithVoiceIntent('Put the itinerary into the document now.')
      .kind,
    'edit',
  )
  assert.equal(
    classifyDocsmithVoiceIntent(
      'Just brainstorm how we could make this page more visual without editing it.',
    ).kind,
    'conversation',
  )
  assert.equal(
    classifyDocsmithVoiceIntent('What would you change about the hierarchy?')
      .kind,
    'conversation',
  )
})

test('voice edit plans require a fresh read and then a mutating tool', () => {
  const read = buildDocsmithVoiceResponse(
    'replace-document',
    'structured',
    'read',
  )
  assert.deepEqual(
    (read.response as Record<string, unknown>).tool_choice,
    { type: 'function', name: 'read_document' },
  )

  const structuredReplace = buildDocsmithVoiceResponse(
    'replace-document',
    'structured',
    'mutate',
  )
  const structuredResponse = structuredReplace.response as Record<
    string,
    unknown
  >
  assert.deepEqual(structuredResponse.tool_choice, {
    type: 'function',
    name: 'apply_structured_commands',
  })
  assert.match(
    String(structuredResponse.instructions),
    /exactly one replace_document command/,
  )

  const visual = buildDocsmithVoiceResponse(
    'visual',
    'regions',
    'mutate',
  )
  assert.deepEqual(
    (visual.response as Record<string, unknown>).tool_choice,
    { type: 'function', name: 'insert_visual' },
  )
  assert.deepEqual(mutationToolNamesForVoiceIntent('edit', 'regions'), [
    'apply_region_commands',
    'replace_region',
    'replace_region_with_blocks',
    'insert_blocks',
  ])

  const report = buildDocsmithVoiceResponse(
    'edit',
    'regions',
    'report',
  )
  assert.equal(
    (report.response as Record<string, unknown>).tool_choice,
    'none',
  )
})

test('an explicit voice edit reads first, forces mutation, and only then reports success', async () => {
  const sent: Array<Record<string, unknown>> = []
  const executed: Array<{ name: string; argumentsValue: unknown }> = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime edit test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async (name, argumentsValue) => {
      executed.push({ name, argumentsValue })
      return name === 'read_document'
        ? { ok: true, hasMore: false, nextPage: null, document: 'Draft' }
        : { ok: true }
    },
    onStatus: () => {},
    onTranscript: () => {},
    onAssistantCaption: () => {},
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: () => {},
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const internals = session as unknown as {
    dataChannel: {
      readyState: string
      send: (payload: string) => void
    }
    connectedCanEdit: boolean
    handleServerEvent: (event: unknown) => void
  }
  internals.dataChannel = {
    readyState: 'open',
    send: (payload) => sent.push(JSON.parse(payload)),
  }
  internals.connectedCanEdit = true

  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-1',
    transcript: 'Format the draft into a clean hierarchy now.',
  })
  assert.deepEqual(
    (
      sent.at(-1)?.response as Record<string, unknown>
    ).tool_choice,
    { type: 'function', name: 'read_document' },
  )

  internals.handleServerEvent({
    type: 'response.done',
    response: {
      output: [
        {
          type: 'function_call',
          name: 'read_document',
          call_id: 'read-1',
          arguments: '{"page":99}',
        },
      ],
    },
  })
  await wait(10)
  assert.deepEqual(executed[0], {
    name: 'read_document',
    argumentsValue: { page: 1, pageChars: 50_000 },
  })
  assert.deepEqual(
    (
      sent.at(-1)?.response as Record<string, unknown>
    ).tool_choice,
    { type: 'function', name: 'apply_region_commands' },
  )

  internals.handleServerEvent({
    type: 'response.done',
    response: {
      output: [
        {
          type: 'function_call',
          name: 'apply_region_commands',
          call_id: 'edit-1',
          arguments:
            '{"commands":[{"type":"set_block_type","regionKey":"r1","blockType":"h2"}],"explanation":"Clean hierarchy"}',
        },
      ],
    },
  })
  await wait(10)
  assert.equal(executed[1]?.name, 'apply_region_commands')
  assert.equal(
    (sent.at(-1)?.response as Record<string, unknown>).tool_choice,
    'none',
  )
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

test('asking Docsmith to point or walk through a section stays a conversation', () => {
  // Both of these previously classified as edits purely because they contain
  // "move", which routed a read-only request into the edit pipeline: the read
  // phase tells the model not to speak (so the host hears silence) and the
  // mutate phase forces a mutation tool on a request that never asked for one.
  for (const utterance of [
    'Focus on the concurrency section and walk me through that. Feel free to move the arrow pointer around the area you are reading.',
    'I have selected the block where it is. Move there.',
    'Point at the concurrency section.',
    'Show me where the mutex part is.',
    'Scroll to the threading section and explain it.',
    'Keep the cursor on that paragraph while you talk.',
  ]) {
    assert.equal(
      classifyDocsmithVoiceIntent(utterance).kind,
      'conversation',
      `expected a conversation for: ${utterance}`,
    )
  }

  // Relocating a block is still a real edit.
  for (const utterance of [
    'Move the conclusion above the summary.',
    'Move this section down.',
    'Move the pricing paragraph to the end.',
  ]) {
    assert.equal(
      classifyDocsmithVoiceIntent(utterance).kind,
      'edit',
      `expected an edit for: ${utterance}`,
    )
  }

  // Verbs that were missing from the action list entirely.
  assert.equal(classifyDocsmithVoiceIntent('Bold the first sentence.').kind, 'format')
  assert.equal(
    classifyDocsmithVoiceIntent('Leave a comment on the intro.').kind,
    'comment',
  )
})

test('a host turn during an in-flight response is queued instead of colliding', async () => {
  const sent: Array<Record<string, unknown>> = []
  const errors: Error[] = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime queue test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async () => ({ ok: true }),
    onStatus: () => {},
    onTranscript: () => {},
    onAssistantCaption: () => {},
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: (error) => errors.push(error),
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const internals = session as unknown as {
    dataChannel: { readyState: string; send: (payload: string) => void }
    connectedCanEdit: boolean
    handleServerEvent: (event: unknown) => void
  }
  internals.dataChannel = {
    readyState: 'open',
    send: (payload) => sent.push(JSON.parse(payload)),
  }
  internals.connectedCanEdit = true

  const responseCreates = () =>
    sent.filter((event) => event.type === 'response.create').length

  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-1',
    transcript: 'Walk me through the concurrency section.',
  })
  assert.equal(responseCreates(), 1)

  // The host speaks again before the first response has finished. Sending a
  // second response.create here is what the API rejects with "Conversation
  // already has an active response in progress".
  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-2',
    transcript: 'Actually explain the mutex part instead.',
  })
  assert.equal(responseCreates(), 1, 'the second turn must be queued, not sent')

  // Once the in-flight response ends, the queued turn goes out.
  internals.handleServerEvent({ type: 'response.done', response: { output: [] } })
  await wait(10)
  assert.equal(responseCreates(), 2, 'the queued turn should flush on done')
  assert.equal(errors.length, 0)
})

test('a rejected duplicate response does not surface as a session error', () => {
  const harness = createHarness()
  const errors: Error[] = []
  ;(harness.session as unknown as { deps: { onError: (e: Error) => void } }).deps.onError =
    (error) => errors.push(error)

  harness.send({
    type: 'error',
    error: {
      message:
        'Conversation already has an active response in progress: resp_ABC. Wait until the response is finished before creating a new one.',
    },
  })
  assert.equal(errors.length, 0, 'recoverable protocol noise must stay internal')
  assert.ok(!harness.statuses.includes('error'))

  // A genuine failure still surfaces.
  harness.send({ type: 'error', error: { message: 'Session credential expired.' } })
  assert.equal(errors.length, 1)
  assert.match(String(errors[0]?.message), /credential expired/)
})

test('focus_region can select an exact passage, not just a block', () => {
  const focus = buildDocsmithTools('regions', false).find(
    (tool) => tool.name === 'focus_region',
  )
  assert.ok(focus, 'pointing must be available even in read-only sessions')
  const properties = (focus.parameters as Record<string, Record<string, unknown>>)
    .properties
  assert.ok(properties.from, 'focus_region needs a range start')
  assert.ok(properties.to, 'focus_region needs a range end')
  // The range stays optional so pointing at a whole block still works.
  assert.deepEqual(focus.parameters.required, ['regionKey', 'reason'])
})

test('pointing runs while Docsmith is still speaking, and only once', async () => {
  const sent: Array<Record<string, unknown>> = []
  const executed: string[] = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime pointing test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async (name) => {
      executed.push(name)
      return { ok: true }
    },
    onStatus: () => {},
    onTranscript: () => {},
    onAssistantCaption: () => {},
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: () => {},
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const internals = session as unknown as {
    dataChannel: { readyState: string; send: (payload: string) => void }
    connectedCanEdit: boolean
    handleServerEvent: (event: unknown) => void
  }
  internals.dataChannel = {
    readyState: 'open',
    send: (payload) => sent.push(JSON.parse(payload)),
  }
  internals.connectedCanEdit = true

  const call = {
    type: 'function_call',
    name: 'focus_region',
    call_id: 'focus-1',
    arguments: '{"regionKey":"region-1","reason":"the concurrency caveat","from":10,"to":42}',
  }

  // The cursor must move mid-sentence, before the response finishes.
  internals.handleServerEvent({ type: 'response.output_item.done', item: call })
  await wait(10)
  assert.deepEqual(executed, ['focus_region'])
  assert.equal(
    sent.filter((event) => event.type === 'response.create').length,
    0,
    'pointing must not interrupt the turn it decorates',
  )
  const output = sent.find(
    (event) => event.type === 'conversation.item.create',
  )?.item as Record<string, unknown> | undefined
  assert.equal(output?.call_id, 'focus-1')

  // The same call arriving in response.done must not run a second time, and a
  // turn that already spoke must not be given a duplicate follow-up response.
  internals.handleServerEvent({
    type: 'response.done',
    response: { output: [{ type: 'message' }, call] },
  })
  await wait(10)
  assert.deepEqual(executed, ['focus_region'], 'the tool must not run twice')
  assert.equal(
    sent.filter((event) => event.type === 'response.create').length,
    0,
    'a spoken pointing turn is already complete',
  )
})

test('pointing without speaking still lets Docsmith carry on talking', async () => {
  const sent: Array<Record<string, unknown>> = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime silent-point test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async () => ({ ok: true }),
    onStatus: () => {},
    onTranscript: () => {},
    onAssistantCaption: () => {},
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: () => {},
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const internals = session as unknown as {
    dataChannel: { readyState: string; send: (payload: string) => void }
    connectedCanEdit: boolean
    handleServerEvent: (event: unknown) => void
  }
  internals.dataChannel = {
    readyState: 'open',
    send: (payload) => sent.push(JSON.parse(payload)),
  }
  internals.connectedCanEdit = true

  const call = {
    type: 'function_call',
    name: 'focus_region',
    call_id: 'focus-silent',
    arguments: '{"regionKey":"region-1","reason":"the atomics section title"}',
  }

  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-1',
    transcript: 'Walk me through the atomics section.',
  })
  internals.handleServerEvent({ type: 'response.output_item.done', item: call })
  await wait(10)
  // The model emitted only the tool call this turn and intends to keep going.
  internals.handleServerEvent({
    type: 'response.done',
    response: { output: [call] },
  })
  await wait(10)

  assert.equal(
    sent.filter((event) => event.type === 'response.create').length,
    2,
    'a silent pointing turn must be followed by one that speaks',
  )
})

test('a response that never completes releases the slot instead of hanging', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent: Array<Record<string, unknown>> = []
  const statuses: DocsmithVoiceStatus[] = []
  const dependencies: DocsmithRealtimeDependencies = {
    documentId: 'document-test',
    documentTitle: 'Realtime watchdog test',
    editorEngine: 'regions',
    canEdit: true,
    getDocumentContext: async () => '',
    executeTool: async () => ({ ok: true }),
    onStatus: (status) => statuses.push(status),
    onTranscript: () => {},
    onAssistantCaption: () => {},
    onAudioLevel: () => {},
    onToolActivity: () => {},
    onError: () => {},
  }
  const session = new DocsmithRealtimeSession(dependencies)
  const internals = session as unknown as {
    dataChannel: { readyState: string; send: (payload: string) => void }
    connectedCanEdit: boolean
    handleServerEvent: (event: unknown) => void
  }
  internals.dataChannel = {
    readyState: 'open',
    send: (payload) => sent.push(JSON.parse(payload)),
  }
  internals.connectedCanEdit = true

  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-1',
    transcript: 'Walk me through the atomics section.',
  })
  assert.equal(sent.filter((e) => e.type === 'response.create').length, 1)

  // response.done never arrives — a dropped completion, or a create the server
  // rejected. Every later turn would queue behind it forever.
  t.mock.timers.tick(46_000)
  assert.equal(
    statuses.at(-1),
    'listening',
    'the UI must stop claiming work that is not happening',
  )

  // The next thing the host says still gets through.
  internals.handleServerEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'user-2',
    transcript: 'Actually, explain the mutex part.',
  })
  assert.equal(
    sent.filter((event) => event.type === 'response.create').length,
    2,
    'the session must recover rather than stay wedged',
  )
})
