import type { BlockTypeId } from '../blocks/block-types'

const SHORTCUTS: Readonly<Record<string, BlockTypeId>> = {
  '#': 'h1',
  '##': 'h2',
  '###': 'h3',
  '-': 'bullet',
  '*': 'bullet',
  '+': 'bullet',
  '1.': 'numbered',
  'a.': 'numbered',
  'i.': 'numbered',
  '[]': 'todo',
  '[ ]': 'todo',
  '"': 'quote',
  '```': 'code',
  '---': 'divider',
}

export function matchMarkdownBlockShortcut(
  textBeforeCaret: string,
): BlockTypeId | null {
  return SHORTCUTS[textBeforeCaret] ?? null
}
