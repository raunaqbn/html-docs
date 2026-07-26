import type { Editor } from '@tiptap/core'
import {
  Fragment,
  type Node as ProseMirrorNode,
} from '@tiptap/pm/model'
import type { SelectionBookmark } from '@tiptap/pm/state'

const TEXT_BLOCKS = new Set(['paragraph', 'heading'])
const MAX_BLOCK_INDENT = 400
const ALLOWED_LINE_HEIGHTS = new Set(['1', '1.15', '1.5', '2'])

export type StructuredSelectionBookmark = SelectionBookmark

/**
 * Toolbar popovers temporarily move DOM focus away from ProseMirror. Capture
 * the model selection before that happens so the eventual menu command is
 * guaranteed to apply to the user's original range.
 */
export function captureStructuredSelection(
  editor: Editor,
): StructuredSelectionBookmark {
  return editor.state.selection.getBookmark()
}

export function restoreStructuredSelection(
  editor: Editor,
  bookmark: StructuredSelectionBookmark | null,
): boolean {
  if (!bookmark) return false
  try {
    const selection = bookmark.resolve(editor.state.doc)
    if (!selection.eq(editor.state.selection)) {
      editor.view.dispatch(
        editor.state.tr
          .setSelection(selection)
          .setMeta('addToHistory', false)
          .setMeta('htmlDocsToolbarSelectionRestore', true),
      )
    }
    return true
  } catch {
    return false
  }
}

function selectedTextBlockPositions(editor: Editor): number[] {
  const { from, to, $from } = editor.state.selection
  const positions = new Set<number>()

  editor.state.doc.nodesBetween(from, Math.max(from, to), (node, position) => {
    if (TEXT_BLOCKS.has(node.type.name)) positions.add(position)
  })

  if (positions.size === 0) {
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      if (!TEXT_BLOCKS.has($from.node(depth).type.name)) continue
      positions.add($from.before(depth))
      break
    }
  }

  return [...positions].sort((a, b) => b - a)
}

function updateSelectedTextBlocks(
  editor: Editor,
  update: (node: ProseMirrorNode) => Record<string, unknown>,
): boolean {
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      for (const position of selectedTextBlockPositions(editor)) {
        const node = tr.doc.nodeAt(position)
        if (!node || !TEXT_BLOCKS.has(node.type.name)) continue
        tr.setNodeMarkup(position, undefined, {
          ...node.attrs,
          ...update(node),
        })
      }
      return true
    })
    .run()
}

export function changeStructuredBlockIndent(
  editor: Editor,
  delta: -40 | 40,
): boolean {
  if (editor.isActive('listItem')) {
    return delta > 0
      ? editor.chain().focus().sinkListItem('listItem').run()
      : editor.chain().focus().liftListItem('listItem').run()
  }

  return updateSelectedTextBlocks(editor, (node) => ({
    indent: Math.min(
      MAX_BLOCK_INDENT,
      Math.max(0, (Number(node.attrs.indent) || 0) + delta),
    ),
  }))
}

export function setStructuredBlockLineHeight(
  editor: Editor,
  lineHeight: string | null,
): boolean {
  const next = lineHeight && ALLOWED_LINE_HEIGHTS.has(lineHeight)
    ? lineHeight
    : null
  return updateSelectedTextBlocks(editor, () => ({ lineHeight: next }))
}

/**
 * Character marks are removed only inside the selected range. Paragraph
 * layout resets on the paragraph(s) touched by that range, matching the
 * distinction Google Docs makes between inline and paragraph formatting.
 */
export function clearStructuredFormatting(editor: Editor): boolean {
  return editor
    .chain()
    .focus()
    .unsetAllMarks()
    .command(({ tr }) => {
      for (const position of selectedTextBlockPositions(editor)) {
        const node = tr.doc.nodeAt(position)
        if (!node || !TEXT_BLOCKS.has(node.type.name)) continue
        tr.setNodeMarkup(position, undefined, {
          ...node.attrs,
          textAlign: null,
          indent: 0,
          lineHeight: null,
        })
      }
      return true
    })
    .run()
}

function shouldRepairHardBreakBlock(node: ProseMirrorNode): boolean {
  let hardBreaks = 0
  let previousWasBreak = false
  let consecutiveBreaks = false
  node.content.forEach((child) => {
    if (child.type.name === 'hardBreak') {
      hardBreaks += 1
      consecutiveBreaks ||= previousWasBreak
      previousWasBreak = true
    } else {
      previousWasBreak = false
    }
  })
  return consecutiveBreaks || (hardBreaks >= 3 && node.textContent.length >= 200)
}

/**
 * Early Docsmith builds represented entire generated documents as one
 * paragraph containing many hard breaks. That is visually plausible but
 * makes every paragraph-level format affect the whole document. Repair only
 * those unmistakably oversized legacy blocks into real paragraphs.
 */
export function repairLegacyStructuredLineBreaks(editor: Editor): boolean {
  const repairs: Array<{ node: ProseMirrorNode; position: number }> = []
  editor.state.doc.descendants((node, position) => {
    if (
      (node.type.name === 'paragraph' || node.type.name === 'heading') &&
      shouldRepairHardBreakBlock(node)
    ) {
      repairs.push({ node, position })
      return false
    }
    return true
  })
  if (repairs.length === 0) return false

  const paragraphType = editor.schema.nodes.paragraph
  const transaction = editor.state.tr
  for (const { node, position } of repairs.sort(
    (a, b) => b.position - a.position,
  )) {
    const chunks: ProseMirrorNode[][] = [[]]
    node.content.forEach((child) => {
      if (child.type.name === 'hardBreak') chunks.push([])
      else chunks[chunks.length - 1].push(child)
    })
    const replacements = chunks.map((content, index) => {
      const type = index === 0 ? node.type : paragraphType
      const attrs =
        index === 0
          ? node.attrs
          : {
              id: globalThis.crypto.randomUUID(),
              textAlign:
                node.type.name === 'paragraph' ? node.attrs.textAlign : null,
              indent: node.type.name === 'paragraph' ? node.attrs.indent : 0,
              lineHeight:
                node.type.name === 'paragraph' ? node.attrs.lineHeight : null,
            }
      return type.create(attrs, Fragment.fromArray(content), node.marks)
    })
    transaction.replaceWith(
      position,
      position + node.nodeSize,
      Fragment.fromArray(replacements),
    )
  }
  transaction
    .setMeta('addToHistory', false)
    .setMeta('htmlDocsLegacyLineBreakRepair', true)
  editor.view.dispatch(transaction)
  return true
}
