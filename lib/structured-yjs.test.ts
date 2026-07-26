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
import { yjsUpdateChangesDocument } from '@/lib/yjs-update-novelty'
import { blankDocumentEditorEngine } from '@/lib/canvas-style'

test('blank canvas choice preserves Notion regions and opts Docs into structured editing', () => {
  assert.equal(blankDocumentEditorEngine('notion', true), 'regions')
  assert.equal(blankDocumentEditorEngine('notion', false), 'regions')
  assert.equal(blankDocumentEditorEngine('gdoc', true), 'structured')
  assert.equal(
    blankDocumentEditorEngine('gdoc', false),
    'regions',
    'Docs style keeps its legacy regions fallback when the pilot is disabled',
  )
})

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

test('Supabase catch-up ignores updates already present in the local Yjs document', () => {
  const source = new Y.Doc()
  const text = source.getText('content')
  text.insert(0, 'draft')

  const receiver = new Y.Doc()
  const initialUpdate = Y.encodeStateAsUpdate(source)
  assert.equal(yjsUpdateChangesDocument(receiver, initialUpdate), true)
  Y.applyUpdate(receiver, initialUpdate)
  assert.equal(yjsUpdateChangesDocument(receiver, initialUpdate), false)

  let deletionUpdate: Uint8Array | null = null
  const captureDeletion = (update: Uint8Array) => {
    deletionUpdate = update
  }
  source.on('update', captureDeletion)
  text.delete(0, text.length)
  source.off('update', captureDeletion)

  assert.ok(deletionUpdate)
  assert.equal(
    yjsUpdateChangesDocument(receiver, deletionUpdate),
    true,
    'a new delete-only update must still be applied',
  )
  Y.applyUpdate(receiver, deletionUpdate)
  assert.equal(
    yjsUpdateChangesDocument(receiver, deletionUpdate),
    false,
    'the same delete set must not wake ProseMirror a second time',
  )

  source.destroy()
  receiver.destroy()
})
