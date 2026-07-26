import assert from 'node:assert/strict'
import test from 'node:test'
import * as Y from 'yjs'
import {
  prosemirrorJSONToYDoc,
  prosemirrorToYXmlFragment,
  yDocToProsemirrorJSON,
} from 'y-prosemirror'
import {
  structuredSchema,
  validateStructuredContent,
} from '@html-docs/editor/structured/schema'
import { createInitialStructuredContent } from '@html-docs/editor/structured/types'

test('Supabase Yjs snapshots and append-only updates preserve structured content', () => {
  const initial = validateStructuredContent(createInitialStructuredContent())
  const source = prosemirrorJSONToYDoc(
    structuredSchema,
    initial,
    'default',
  )
  const snapshot = Y.encodeStateAsUpdate(source)

  const working = new Y.Doc()
  Y.applyUpdate(working, snapshot)
  const before = Y.encodeStateVector(working)
  const replacement = validateStructuredContent({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, id: 'heading-supabase' },
        content: [{ type: 'text', text: 'Supabase structured editor' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'paragraph-durable' },
        content: [{ type: 'text', text: 'Durable Yjs update log' }],
      },
    ],
  })
  prosemirrorToYXmlFragment(
    structuredSchema.nodeFromJSON(replacement),
    working.getXmlFragment('default'),
  )
  const appendOnlyUpdate = Y.encodeStateAsUpdate(working, before)

  const reconnected = new Y.Doc()
  Y.applyUpdate(reconnected, snapshot)
  Y.applyUpdate(reconnected, appendOnlyUpdate)
  const projected = validateStructuredContent(
    yDocToProsemirrorJSON(reconnected, 'default'),
  )

  assert.equal(
    structuredSchema.nodeFromJSON(projected).textContent,
    'Supabase structured editorDurable Yjs update log',
  )
  assert.deepEqual(
    projected.content?.map((node) => node.attrs?.id),
    ['heading-supabase', 'paragraph-durable'],
  )

  source.destroy()
  working.destroy()
  reconnected.destroy()
})
