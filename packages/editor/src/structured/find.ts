import type { Node as ProseMirrorNode } from '@tiptap/pm/model'

export interface StructuredTextMatch {
  from: number
  to: number
}

export function findStructuredTextMatches(
  document: ProseMirrorNode,
  query: string,
): StructuredTextMatch[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return []

  const matches: StructuredTextMatch[] = []
  document.descendants((node, position) => {
    if (!node.isText || !node.text) return
    const haystack = node.text.toLocaleLowerCase()
    let offset = haystack.indexOf(needle)
    while (offset >= 0) {
      matches.push({
        from: position + offset,
        to: position + offset + needle.length,
      })
      offset = haystack.indexOf(needle, offset + Math.max(needle.length, 1))
    }
  })
  return matches
}
