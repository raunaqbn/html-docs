import * as Y from 'yjs'

export const REGION_YJS_MAP = 'regions'
export const MAX_REGION_YJS_CONTENT_BYTES = 250_000

export type RegionContentMap = Record<string, string>

/**
 * The first compatibility-safe rollout only CRDT-manages regions whose
 * payload is text, not serialized markup. The surrounding imported HTML
 * element, its classes, its styles, and the document shell remain untouched.
 *
 * As soon as formatting introduces markup, the client removes that key from
 * the Yjs map and persists it through the existing region path. This is an
 * intentional fidelity boundary: merging arbitrary HTML strings at character
 * granularity can produce invalid nesting.
 */
export function isRegionYjsSafeContent(content: string): boolean {
  return (
    // contenteditable gives us innerHTML. An ampersand can begin an HTML
    // entity just as `<` can begin a tag, so neither belongs in the
    // character-level text CRDT compatibility lane.
    !/[<>&]/.test(content) &&
    new TextEncoder().encode(content).byteLength <=
      MAX_REGION_YJS_CONTENT_BYTES
  )
}

export function regionYjsMap(ydoc: Y.Doc): Y.Map<Y.Text> {
  return ydoc.getMap<Y.Text>(REGION_YJS_MAP)
}

export function createRegionYDoc(regions: RegionContentMap): Y.Doc {
  const ydoc = new Y.Doc()
  ydoc.transact(() => {
    const map = regionYjsMap(ydoc)
    for (const [regionKey, content] of Object.entries(regions)) {
      if (!isRegionYjsSafeContent(content)) continue
      const text = new Y.Text()
      if (content) text.insert(0, content)
      map.set(regionKey, text)
    }
  }, 'region-yjs-initialize')
  return ydoc
}

export function readRegionYjsContents(ydoc: Y.Doc): RegionContentMap {
  const contents: RegionContentMap = {}
  regionYjsMap(ydoc).forEach((value, key) => {
    if (value instanceof Y.Text) contents[key] = value.toString()
  })
  return contents
}

/**
 * Apply one minimal replacement splice. Yjs then transforms that splice
 * against concurrent operations from other clients.
 */
export function replaceYTextContent(text: Y.Text, next: string): boolean {
  const current = text.toString()
  if (current === next) return false

  let prefix = 0
  const maxPrefix = Math.min(current.length, next.length)
  while (prefix < maxPrefix && current[prefix] === next[prefix]) prefix += 1

  let suffix = 0
  const maxSuffix = Math.min(
    current.length - prefix,
    next.length - prefix,
  )
  while (
    suffix < maxSuffix &&
    current[current.length - suffix - 1] === next[next.length - suffix - 1]
  ) {
    suffix += 1
  }

  const deleteCount = current.length - prefix - suffix
  const inserted = next.slice(prefix, next.length - suffix)
  if (deleteCount > 0) text.delete(prefix, deleteCount)
  if (inserted) text.insert(prefix, inserted)
  return true
}

export function setRegionYjsContent(
  ydoc: Y.Doc,
  regionKey: string,
  content: string,
  origin: unknown = 'region-yjs-local',
): 'updated' | 'unchanged' | 'ineligible' {
  if (!isRegionYjsSafeContent(content)) return 'ineligible'

  let result: 'updated' | 'unchanged' = 'unchanged'
  ydoc.transact(() => {
    const map = regionYjsMap(ydoc)
    let text = map.get(regionKey)
    if (!(text instanceof Y.Text)) {
      text = new Y.Text()
      map.set(regionKey, text)
    }
    result = replaceYTextContent(text, content) ? 'updated' : 'unchanged'
  }, origin)
  return result
}

export function removeRegionFromYjs(
  ydoc: Y.Doc,
  regionKey: string,
  origin: unknown = 'region-yjs-local',
): boolean {
  let removed = false
  ydoc.transact(() => {
    const map = regionYjsMap(ydoc)
    removed = map.has(regionKey)
    if (removed) map.delete(regionKey)
  }, origin)
  return removed
}
