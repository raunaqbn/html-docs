import type { Editor, JSONContent } from '@tiptap/core'
import type {
  StructuredCommand,
  StructuredDocumentTheme,
  StructuredInlineMarkType,
  StructuredMark,
  StructuredTargetCheck,
} from './types'
import { validateStructuredContent } from './schema'

export interface StructuredCommandConflict {
  commandIndex: number
  nodeId?: string
  reason: 'missing_target' | 'changed_content' | 'changed_attributes' | 'invalid'
  message: string
}

export interface StructuredCommandResult {
  content: JSONContent
  theme: StructuredDocumentTheme
  appliedCommandIndexes: number[]
  conflicts: StructuredCommandConflict[]
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  return (node.content || []).map(textOf).join('')
}

function newNodeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export async function hashStructuredText(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  }
  let hash = 2166136261
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

interface LocatedNode {
  node: JSONContent
  parent: JSONContent
  index: number
}

function locateNode(root: JSONContent, nodeId: string): LocatedNode | null {
  for (let index = 0; index < (root.content || []).length; index += 1) {
    const node = root.content![index]
    if (node.attrs?.id === nodeId) return { node, parent: root, index }
    const nested = locateNode(node, nodeId)
    if (nested) return nested
  }
  return null
}

const INLINE_MARK_TYPES = new Set<StructuredInlineMarkType>([
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'textStyle',
])
const SAFE_COLOR =
  /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}(?:\s*,\s*(?:\d{1,3}|0?\.\d+)){2,3}\s*\))$/i
const SAFE_FONT_SIZE = /^(\d+(?:\.\d+)?)px$/
const SAFE_LINE_HEIGHTS = new Set(['1', '1.15', '1.5', '1.72', '2'])

function safeStructuredHref(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('A link mark requires href')
  }
  const href = value.trim()
  if (/^(?:https?:|mailto:|tel:)/i.test(href) || /^[#/.?]/.test(href)) {
    return href
  }
  throw new Error('The link URL uses an unsafe protocol')
}

function safeStructuredColor(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_COLOR.test(value.trim())) {
    throw new Error(`Invalid ${label}`)
  }
  return value.trim()
}

function safeStructuredMark(mark: StructuredMark): StructuredMark {
  if (!INLINE_MARK_TYPES.has(mark.type)) {
    throw new Error(`Unsupported inline mark "${String(mark.type)}"`)
  }
  if (
    mark.type === 'bold' ||
    mark.type === 'italic' ||
    mark.type === 'underline' ||
    mark.type === 'strike' ||
    mark.type === 'code'
  ) {
    return { type: mark.type }
  }
  if (mark.type === 'link') {
    return {
      type: 'link',
      attrs: {
        href: safeStructuredHref(mark.attrs?.href),
        ...(mark.attrs?.target === '_blank' ? { target: '_blank' as const } : {}),
      },
    }
  }
  if (mark.type === 'highlight') {
    return {
      type: 'highlight',
      attrs: {
        color: safeStructuredColor(
          mark.attrs?.color || mark.attrs?.backgroundColor || '#fef08a',
          'highlight color',
        ),
      },
    }
  }

  const attrs: NonNullable<StructuredMark['attrs']> = {}
  if (mark.attrs?.color) {
    attrs.color = safeStructuredColor(mark.attrs.color, 'text color')
  }
  if (mark.attrs?.backgroundColor) {
    attrs.backgroundColor = safeStructuredColor(
      mark.attrs.backgroundColor,
      'background color',
    )
  }
  if (mark.attrs?.fontFamily) {
    const family = mark.attrs.fontFamily.trim()
    if (
      !family ||
      family.length > 100 ||
      /[;{}<>]/.test(family)
    ) {
      throw new Error('Invalid font family')
    }
    attrs.fontFamily = family
  }
  if (mark.attrs?.fontSize) {
    const match = mark.attrs.fontSize.trim().match(SAFE_FONT_SIZE)
    const size = match ? Number(match[1]) : Number.NaN
    if (!Number.isFinite(size) || size < 8 || size > 96) {
      throw new Error('Font size must be between 8px and 96px')
    }
    attrs.fontSize = `${size}px`
  }
  if (mark.attrs?.lineHeight) {
    if (!SAFE_LINE_HEIGHTS.has(mark.attrs.lineHeight)) {
      throw new Error('Unsupported inline line height')
    }
    attrs.lineHeight = mark.attrs.lineHeight
  }
  if (!Object.keys(attrs).length) {
    throw new Error('A textStyle mark requires at least one supported attribute')
  }
  return { type: 'textStyle', attrs }
}

function normalizeMarks(
  marks: JSONContent['marks'],
  add: NonNullable<Extract<StructuredCommand, { type: 'set_marks' }>['add']>,
  remove: NonNullable<Extract<StructuredCommand, { type: 'set_marks' }>['remove']>,
) {
  const safeAdd = add.map(safeStructuredMark)
  const addedTypes = new Set<string>(safeAdd.map((mark) => mark.type))
  const removedTypes = new Set<string>(remove)
  return [
    ...(marks || []).filter(
      (mark) => !removedTypes.has(mark.type) && !addedTypes.has(mark.type),
    ),
    ...clone(safeAdd),
  ]
}

function transformInlineRange(
  node: JSONContent,
  from: number,
  to: number,
  transform: (text: string, marks: JSONContent['marks']) => JSONContent[],
): void {
  let offset = 0
  const output: JSONContent[] = []
  for (const child of node.content || []) {
    const value = textOf(child)
    const start = offset
    const end = start + value.length
    offset = end

    if (child.type !== 'text' || end <= from || start >= to) {
      output.push(clone(child))
      continue
    }

    const localFrom = Math.max(0, from - start)
    const localTo = Math.min(value.length, to - start)
    if (localFrom > 0) {
      output.push({
        ...clone(child),
        text: value.slice(0, localFrom),
      })
    }
    output.push(...transform(value.slice(localFrom, localTo), child.marks))
    if (localTo < value.length) {
      output.push({
        ...clone(child),
        text: value.slice(localTo),
      })
    }
  }
  node.content = output.filter(
    (child) => child.type !== 'text' || Boolean(child.text),
  )
}

function replaceInlineRange(
  node: JSONContent,
  from: number,
  to: number,
  replacement: string,
): void {
  if (from === to) {
    const output: JSONContent[] = []
    let offset = 0
    let inserted = false
    for (const child of node.content || []) {
      const value = textOf(child)
      const start = offset
      const end = start + value.length
      offset = end
      if (
        !inserted &&
        child.type === 'text' &&
        from >= start &&
        from <= end
      ) {
        const local = from - start
        if (local > 0) {
          output.push({ ...clone(child), text: value.slice(0, local) })
        }
        if (replacement) {
          output.push({
            type: 'text',
            text: replacement,
            marks: child.marks ? clone(child.marks) : undefined,
          })
        }
        if (local < value.length) {
          output.push({ ...clone(child), text: value.slice(local) })
        }
        inserted = true
      } else {
        output.push(clone(child))
      }
    }
    if (!inserted && replacement) output.push({ type: 'text', text: replacement })
    node.content = output.filter(
      (child) => child.type !== 'text' || Boolean(child.text),
    )
    return
  }

  const output: JSONContent[] = []
  let offset = 0
  let inserted = false

  for (const child of node.content || []) {
    const value = textOf(child)
    const start = offset
    const end = start + value.length
    offset = end

    if (to < start || from > end || (from === to && from !== start)) {
      output.push(clone(child))
      continue
    }
    if (end <= from && from !== to) {
      output.push(clone(child))
      continue
    }
    if (start >= to && from !== to) {
      if (!inserted && replacement) {
        output.push({ type: 'text', text: replacement })
        inserted = true
      }
      output.push(clone(child))
      continue
    }

    if (child.type === 'text') {
      const localFrom = Math.max(0, from - start)
      const localTo = Math.min(value.length, to - start)
      if (localFrom > 0) {
        output.push({ ...clone(child), text: value.slice(0, localFrom) })
      }
      if (!inserted && replacement) {
        output.push({
          type: 'text',
          text: replacement,
          marks: child.marks ? clone(child.marks) : undefined,
        })
        inserted = true
      }
      if (localTo < value.length) {
        output.push({ ...clone(child), text: value.slice(localTo) })
      }
      continue
    }

    if (!inserted && replacement) {
      output.push({ type: 'text', text: replacement })
      inserted = true
    }
  }

  if (!inserted && replacement) output.push({ type: 'text', text: replacement })
  node.content = output.filter(
    (child) => child.type !== 'text' || Boolean(child.text),
  )
}

function replaceInlineText(
  located: LocatedNode,
  replacement: string,
  from?: number,
  to?: number,
): void {
  const { node } = located
  const current = textOf(node)
  const start = Math.max(0, Math.min(current.length, from ?? 0))
  const end = Math.max(start, Math.min(current.length, to ?? current.length))

  if (
    start === 0 &&
    end === current.length &&
    (node.type === 'paragraph' || node.type === 'heading') &&
    /\r?\n/.test(replacement)
  ) {
    const lines = replacement.replace(/\r\n?/g, '\n').split('\n')
    const blocks = lines.map((line, index): JSONContent => ({
      type: index === 0 ? node.type : 'paragraph',
      attrs:
        index === 0
          ? { ...(node.attrs || {}) }
          : { id: newNodeId(), textAlign: null, indent: 0, lineHeight: null },
      content: line ? [{ type: 'text', text: line }] : [],
    }))
    located.parent.content!.splice(located.index, 1, ...blocks)
    return
  }

  replaceInlineRange(node, start, end, replacement)
}

function normalizeInsertedTextBlocks(nodes: JSONContent[]): JSONContent[] {
  return nodes.flatMap((node) => {
    if (
      (node.type !== 'paragraph' && node.type !== 'heading') ||
      !node.content?.some((child) => child.type === 'hardBreak')
    ) {
      return [node]
    }

    const chunks: JSONContent[][] = [[]]
    for (const child of node.content) {
      if (child.type === 'hardBreak') chunks.push([])
      else chunks[chunks.length - 1].push(child)
    }
    return chunks.map((content, index) => ({
      type: index === 0 ? node.type : 'paragraph',
      attrs:
        index === 0
          ? { ...(node.attrs || {}) }
          : {
              id: newNodeId(),
              textAlign: node.type === 'paragraph' ? node.attrs?.textAlign || null : null,
              indent: node.type === 'paragraph' ? Number(node.attrs?.indent) || 0 : 0,
              lineHeight:
                node.type === 'paragraph' ? node.attrs?.lineHeight || null : null,
            },
      content,
    }))
  })
}

function attributesMatch(
  actual: Record<string, unknown> | undefined,
  expected: Record<string, unknown>,
): boolean {
  return Object.entries(expected).every(
    ([key, value]) => JSON.stringify(actual?.[key]) === JSON.stringify(value),
  )
}

async function checkTargets(
  content: JSONContent,
  checks: StructuredTargetCheck[],
): Promise<Map<string, StructuredCommandConflict>> {
  const conflicts = new Map<string, StructuredCommandConflict>()
  for (const check of checks) {
    const located = locateNode(content, check.nodeId)
    if (!located) {
      conflicts.set(check.nodeId, {
        commandIndex: -1,
        nodeId: check.nodeId,
        reason: 'missing_target',
        message: `Node ${check.nodeId} no longer exists`,
      })
      continue
    }
    if (
      check.expectedTextHash &&
      (await hashStructuredText(textOf(located.node))) !== check.expectedTextHash
    ) {
      conflicts.set(check.nodeId, {
        commandIndex: -1,
        nodeId: check.nodeId,
        reason: 'changed_content',
        message: `Node ${check.nodeId} changed after this proposal was created`,
      })
      continue
    }
    if (
      check.expectedAttributes &&
      !attributesMatch(located.node.attrs, check.expectedAttributes)
    ) {
      conflicts.set(check.nodeId, {
        commandIndex: -1,
        nodeId: check.nodeId,
        reason: 'changed_attributes',
        message: `Node ${check.nodeId} attributes changed after this proposal was created`,
      })
    }
  }
  return conflicts
}

function commandTargetIds(command: StructuredCommand): string[] {
  switch (command.type) {
    case 'replace_text':
    case 'set_node_type':
    case 'set_marks':
    case 'set_node_attributes':
      return [command.nodeId]
    case 'insert_nodes':
      return [command.anchorNodeId]
    case 'delete_nodes':
      return command.nodeIds
    case 'move_node':
      return [command.nodeId, command.anchorNodeId]
    case 'set_document_theme':
    case 'replace_document':
      return []
  }
}

export async function applyStructuredCommands(
  originalContent: JSONContent,
  originalTheme: StructuredDocumentTheme,
  commands: StructuredCommand[],
  targetChecks: StructuredTargetCheck[] = [],
  acceptedCommandIndexes?: number[],
): Promise<StructuredCommandResult> {
  const content = clone(validateStructuredContent(originalContent))
  const theme = clone(originalTheme)
  const conflicts: StructuredCommandConflict[] = []
  const appliedCommandIndexes: number[] = []
  const preflight = await checkTargets(content, targetChecks)
  const accepted = acceptedCommandIndexes
    ? new Set(acceptedCommandIndexes)
    : new Set(commands.map((_, index) => index))

  if (
    commands.some((command) => command.type === 'replace_document') &&
    commands.length !== 1
  ) {
    return {
      content,
      theme,
      appliedCommandIndexes,
      conflicts: [
        {
          commandIndex: commands.findIndex(
            (command) => command.type === 'replace_document',
          ),
          reason: 'invalid',
          message:
            'replace_document must be the only command in its transaction.',
        },
      ],
    }
  }

  for (let index = 0; index < commands.length; index += 1) {
    if (!accepted.has(index)) continue
    const command = commands[index]
    const targetConflict = commandTargetIds(command)
      .map((id) => preflight.get(id))
      .find(Boolean)
    if (targetConflict) {
      conflicts.push({ ...targetConflict, commandIndex: index })
      continue
    }

    try {
      if (command.type === 'replace_document') {
        const replacement = clone(validateStructuredContent(command.content))
        content.type = replacement.type
        content.attrs = replacement.attrs
        content.content = replacement.content
        content.marks = replacement.marks
        content.text = replacement.text
        if (command.theme) Object.assign(theme, command.theme)
        validateStructuredContent(content)
        appliedCommandIndexes.push(index)
        continue
      }

      if (command.type === 'set_document_theme') {
        Object.assign(theme, command.theme)
        appliedCommandIndexes.push(index)
        continue
      }

      if (command.type === 'insert_nodes') {
        const anchor = locateNode(content, command.anchorNodeId)
        if (!anchor) throw new Error('Insert anchor no longer exists')
        const nodes = normalizeInsertedTextBlocks(clone(command.nodes))
        if (command.position === 'before' || command.position === 'after') {
          const offset = command.position === 'after' ? 1 : 0
          anchor.parent.content!.splice(anchor.index + offset, 0, ...nodes)
        } else {
          anchor.node.content ||= []
          const offset =
            command.position === 'inside_start' ? 0 : anchor.node.content.length
          anchor.node.content.splice(offset, 0, ...nodes)
        }
        validateStructuredContent(content)
        appliedCommandIndexes.push(index)
        continue
      }

      if (command.type === 'delete_nodes') {
        for (const nodeId of command.nodeIds) {
          const located = locateNode(content, nodeId)
          if (!located) throw new Error(`Node ${nodeId} no longer exists`)
          located.parent.content!.splice(located.index, 1)
        }
        if (!content.content?.length) {
          content.content = [{ type: 'paragraph', attrs: { id: crypto.randomUUID() } }]
        }
        validateStructuredContent(content)
        appliedCommandIndexes.push(index)
        continue
      }

      if (command.type === 'move_node') {
        if (command.nodeId === command.anchorNodeId) {
          throw new Error('A node cannot be moved relative to itself')
        }
        const source = locateNode(content, command.nodeId)
        if (!source) throw new Error('Move target no longer exists')
        const moved = source.parent.content!.splice(source.index, 1)[0]
        const anchor = locateNode(content, command.anchorNodeId)
        if (!anchor) throw new Error('Move anchor no longer exists')
        anchor.parent.content!.splice(
          anchor.index + (command.position === 'after' ? 1 : 0),
          0,
          moved,
        )
        validateStructuredContent(content)
        appliedCommandIndexes.push(index)
        continue
      }

      const located = locateNode(content, command.nodeId)
      if (!located) throw new Error(`Node ${command.nodeId} no longer exists`)

      if (command.type === 'replace_text') {
        replaceInlineText(located, command.text, command.from, command.to)
      } else if (command.type === 'set_node_type') {
        located.node.type = command.nodeType
        located.node.attrs = {
          ...(located.node.attrs || {}),
          ...(command.attributes || {}),
          id: command.nodeId,
        }
      } else if (command.type === 'set_node_attributes') {
        located.node.attrs = {
          ...(located.node.attrs || {}),
          ...command.attributes,
          id: command.nodeId,
        }
      } else if (command.type === 'set_marks') {
        const current = textOf(located.node)
        if (
          !Number.isInteger(command.from) ||
          !Number.isInteger(command.to) ||
          command.from < 0 ||
          command.to <= command.from ||
          command.to > current.length
        ) {
          throw new Error(
            `Formatting range ${command.from}:${command.to} is outside text length ${current.length}`,
          )
        }
        if (!(command.add?.length || command.remove?.length)) {
          throw new Error('Formatting requires at least one mark to add or remove')
        }
        const from = command.from
        const to = command.to
        transformInlineRange(
          located.node,
          from,
          to,
          (text, marks) => [
            {
              type: 'text',
              text,
              marks: normalizeMarks(
                marks,
                command.add || [],
                command.remove || [],
              ),
            },
          ],
        )
      }

      validateStructuredContent(content)
      appliedCommandIndexes.push(index)
    } catch (error) {
      conflicts.push({
        commandIndex: index,
        nodeId: commandTargetIds(command)[0],
        reason: 'invalid',
        message: error instanceof Error ? error.message : 'Invalid command',
      })
    }
  }

  return { content, theme, appliedCommandIndexes, conflicts }
}

/**
 * Revalidate and apply an accepted proposal as exactly one local ProseMirror
 * transaction. Because the editor's collaboration extension owns history,
 * this becomes one Yjs undo event and never adds a parallel undo stack.
 */
export async function applyStructuredCommandsToEditor(
  editor: Editor,
  theme: StructuredDocumentTheme,
  commands: StructuredCommand[],
  targetChecks: StructuredTargetCheck[] = [],
  acceptedCommandIndexes?: number[],
): Promise<StructuredCommandResult & { applied: boolean }> {
  const before = editor.getJSON()
  const fingerprint = JSON.stringify(before)
  const result = await applyStructuredCommands(
    before,
    theme,
    commands,
    targetChecks,
    acceptedCommandIndexes,
  )

  // A remote Yjs update may have landed while hashes were being computed.
  // Never replace that newer state with a preview based on the old snapshot.
  if (JSON.stringify(editor.getJSON()) !== fingerprint) {
    return {
      ...result,
      applied: false,
      appliedCommandIndexes: [],
      conflicts: [
        ...result.conflicts,
        {
          commandIndex: -1,
          reason: 'changed_content',
          message: 'The document changed while this proposal was being accepted.',
        },
      ],
    }
  }

  if (result.appliedCommandIndexes.length === 0) {
    return { ...result, applied: false }
  }

  const next = editor.schema.nodeFromJSON(result.content)
  const transaction = editor.state.tr
    .replaceWith(0, editor.state.doc.content.size, next.content)
    .setMeta('addToHistory', true)
    .setMeta('htmlDocsStructuredProposal', true)
  editor.view.dispatch(transaction.scrollIntoView())
  return { ...result, applied: true }
}
