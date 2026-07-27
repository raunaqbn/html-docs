import type { Editor } from '@tiptap/core'

export type StructuredTableCommand =
  | 'addRowBefore'
  | 'addRowAfter'
  | 'deleteRow'
  | 'addColumnBefore'
  | 'addColumnAfter'
  | 'deleteColumn'
  | 'mergeCells'
  | 'splitCell'
  | 'toggleHeaderRow'
  | 'toggleHeaderColumn'
  | 'deleteTable'

/**
 * Keep toolbar, context-menu, and future desktop table actions on one command
 * surface. Tiptap applies each command through the active collaborative
 * transaction, so table changes share the structured editor's undo history.
 */
export function runStructuredTableCommand(
  editor: Editor,
  command: StructuredTableCommand,
): boolean {
  switch (command) {
    case 'addRowBefore':
      return editor.chain().focus().addRowBefore().run()
    case 'addRowAfter':
      return editor.chain().focus().addRowAfter().run()
    case 'deleteRow':
      return editor.chain().focus().deleteRow().run()
    case 'addColumnBefore':
      return editor.chain().focus().addColumnBefore().run()
    case 'addColumnAfter':
      return editor.chain().focus().addColumnAfter().run()
    case 'deleteColumn':
      return editor.chain().focus().deleteColumn().run()
    case 'mergeCells':
      return editor.chain().focus().mergeCells().run()
    case 'splitCell':
      return editor.chain().focus().splitCell().run()
    case 'toggleHeaderRow':
      return editor.chain().focus().toggleHeaderRow().run()
    case 'toggleHeaderColumn':
      return editor.chain().focus().toggleHeaderColumn().run()
    case 'deleteTable':
      return editor.chain().focus().deleteTable().run()
  }
}

export function canRunStructuredTableCommand(
  editor: Editor,
  command: StructuredTableCommand,
): boolean {
  switch (command) {
    case 'addRowBefore':
      return editor.can().chain().focus().addRowBefore().run()
    case 'addRowAfter':
      return editor.can().chain().focus().addRowAfter().run()
    case 'deleteRow':
      return editor.can().chain().focus().deleteRow().run()
    case 'addColumnBefore':
      return editor.can().chain().focus().addColumnBefore().run()
    case 'addColumnAfter':
      return editor.can().chain().focus().addColumnAfter().run()
    case 'deleteColumn':
      return editor.can().chain().focus().deleteColumn().run()
    case 'mergeCells':
      return editor.can().chain().focus().mergeCells().run()
    case 'splitCell':
      return editor.can().chain().focus().splitCell().run()
    case 'toggleHeaderRow':
      return editor.can().chain().focus().toggleHeaderRow().run()
    case 'toggleHeaderColumn':
      return editor.can().chain().focus().toggleHeaderColumn().run()
    case 'deleteTable':
      return editor.can().chain().focus().deleteTable().run()
  }
}
