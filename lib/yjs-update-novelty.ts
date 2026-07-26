import * as Y from 'yjs'

/**
 * Yjs state vectors only describe inserted structs. A repeated update that
 * contains an already-applied delete set can therefore look non-empty to
 * `Y.diffUpdate`, even though applying it cannot change the document.
 *
 * Avoiding those no-op transactions matters for ProseMirror: its collaboration
 * plugin observes every Yjs transaction and may try to remap the current
 * selection even when the document state did not change.
 */
export function yjsUpdateChangesDocument(
  ydoc: Y.Doc,
  update: Uint8Array,
): boolean {
  const decoded = Y.decodeUpdate(update)
  const stateVector = Y.decodeStateVector(Y.encodeStateVector(ydoc))

  const hasNovelStruct = decoded.structs.some((struct) => {
    const knownClock = stateVector.get(struct.id.client) || 0
    return struct.id.clock + struct.length > knownClock
  })
  if (hasNovelStruct) return true

  const currentDeletes = Y.snapshot(ydoc).ds
  const mergedDeletes = Y.mergeDeleteSets([currentDeletes, decoded.ds])
  return !Y.equalDeleteSets(currentDeletes, mergedDeletes)
}
