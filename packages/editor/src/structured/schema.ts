import {
  Extension as TiptapExtension,
  Node as TiptapNode,
  Mark as TiptapMark,
  getSchema,
  mergeAttributes,
  type Extensions,
  type JSONContent,
} from '@tiptap/core'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import UniqueID from '@tiptap/extension-unique-id'
import StarterKit from '@tiptap/starter-kit'
import { STRUCTURED_SCHEMA_VERSION } from './types'

const atomAttributes = {
  id: {
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute('data-node-id'),
    renderHTML: (attributes: Record<string, unknown>) =>
      attributes.id ? { 'data-node-id': String(attributes.id) } : {},
  },
}

const MAX_BLOCK_INDENT = 400
const SAFE_BLOCK_LINE_HEIGHTS = new Set(['1', '1.15', '1.5', '1.72', '2'])

/**
 * Google Docs-style paragraph layout. Lists continue to use their semantic
 * nesting commands; paragraphs and headings store bounded indentation and
 * line spacing so those properties apply to the whole paragraph rather than
 * leaking into whichever characters happened to be selected.
 */
export const BlockIndent = TiptapExtension.create({
  name: 'blockIndent',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => {
              const value = Number.parseInt(element.style.marginLeft || '0', 10)
              if (!Number.isFinite(value)) return 0
              return Math.min(MAX_BLOCK_INDENT, Math.max(0, value))
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const value = Math.min(
                MAX_BLOCK_INDENT,
                Math.max(0, Number(attributes.indent) || 0),
              )
              return value > 0 ? { style: `margin-left:${value}px` } : {}
            },
          },
          lineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.style.lineHeight
              return SAFE_BLOCK_LINE_HEIGHTS.has(value) ? value : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const value = String(attributes.lineHeight || '')
              return SAFE_BLOCK_LINE_HEIGHTS.has(value)
                ? { style: `line-height:${value}` }
                : {}
            },
          },
        },
      },
    ]
  },
})

export const Callout = TiptapNode.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      ...atomAttributes,
      tone: {
        default: 'info',
        parseHTML: (element) => element.getAttribute('data-tone') || 'info',
        renderHTML: (attributes) => ({ 'data-tone': attributes.tone }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'aside[data-structured-callout]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'aside',
      mergeAttributes(HTMLAttributes, { 'data-structured-callout': '' }),
      0,
    ]
  },
})

export const Todo = TiptapNode.create({
  name: 'todo',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes() {
    return {
      ...atomAttributes,
      checked: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-checked') === 'true',
        renderHTML: (attributes) => ({
          'data-checked': attributes.checked ? 'true' : 'false',
        }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-structured-todo]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-structured-todo': '' }),
      0,
    ]
  },
})

export const Video = TiptapNode.create({
  name: 'video',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      ...atomAttributes,
      src: { default: '' },
      title: { default: null },
      poster: { default: null },
    }
  },
  parseHTML() {
    return [{ tag: 'video[data-structured-video]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'video',
      mergeAttributes(HTMLAttributes, {
        'data-structured-video': '',
        controls: 'true',
        contenteditable: 'false',
      }),
    ]
  },
})

export const Embed = TiptapNode.create({
  name: 'embed',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      ...atomAttributes,
      src: { default: '' },
      title: { default: null },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-structured-embed]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-structured-embed': '',
        contenteditable: 'false',
      }),
    ]
  },
})

export const HtmlSvgBlock = TiptapNode.create({
  name: 'htmlBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      ...atomAttributes,
      source: { default: '' },
      mode: { default: 'preview' },
      width: {
        default: null,
        parseHTML: (element) => {
          const value = Number(element.getAttribute('data-preview-width'))
          return Number.isFinite(value) && value > 0 ? value : null
        },
        renderHTML: (attributes) =>
          Number(attributes.width) > 0
            ? { 'data-preview-width': String(Math.round(Number(attributes.width))) }
            : {},
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const value = Number(element.getAttribute('data-preview-height'))
          return Number.isFinite(value) && value > 0 ? value : null
        },
        renderHTML: (attributes) =>
          Number(attributes.height) > 0
            ? { 'data-preview-height': String(Math.round(Number(attributes.height))) }
            : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-structured-html]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-structured-html': '',
        contenteditable: 'false',
      }),
      ['pre', {}, String(HTMLAttributes.source || '')],
    ]
  },
})

/**
 * UI-only range anchor for Supabase comments/highlights. The serializer
 * intentionally ignores this mark, so annotations never leak into exports.
 */
export const StructuredAnchor = TiptapMark.create({
  name: 'structuredAnchor',
  inclusive: false,
  addAttributes() {
    return {
      anchorId: { default: null },
      kind: { default: 'comment' },
      detached: { default: false },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-structured-anchor]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-structured-anchor': HTMLAttributes.anchorId || '',
        'data-anchor-kind': HTMLAttributes.kind || 'comment',
      }),
      0,
    ]
  },
})

export function createStructuredExtensions(options?: {
  placeholder?: string
  updateNodeIds?: boolean
  htmlBlockExtension?: typeof HtmlSvgBlock
  todoExtension?: typeof Todo
}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      undoRedo: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
      },
    }),
    Highlight.configure({ multicolor: true }),
    Placeholder.configure({
      placeholder: options?.placeholder || "Type '/' for commands…",
    }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    BlockIndent,
    TextStyleKit,
    TableKit.configure({
      table: { resizable: true, allowTableNodeSelection: true },
    }),
    Image.configure({ allowBase64: true }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Callout,
    options?.todoExtension || Todo,
    Video,
    Embed,
    StructuredAnchor,
    options?.htmlBlockExtension || HtmlSvgBlock,
    UniqueID.configure({
      types: 'all',
      attributeName: 'id',
      updateDocument: options?.updateNodeIds ?? true,
    }),
  ]
}

export const structuredSchema = getSchema(
  createStructuredExtensions({ updateNodeIds: false }),
)

function generateNodeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function migrateNode(node: JSONContent, seen: Set<string>): JSONContent {
  const next: JSONContent = {
    ...node,
    attrs: node.attrs ? { ...node.attrs } : undefined,
    marks: node.marks?.map((mark) => ({
      ...mark,
      attrs: mark.attrs ? { ...mark.attrs } : undefined,
    })),
    content: node.content?.map((child) => migrateNode(child, seen)),
  }

  if (next.type === 'html') next.type = 'htmlBlock'

  if (next.type && next.type !== 'doc' && next.type !== 'text') {
    const candidate =
      typeof next.attrs?.id === 'string' && next.attrs.id.trim()
        ? next.attrs.id
        : generateNodeId()
    const id = seen.has(candidate) ? generateNodeId() : candidate
    seen.add(id)
    next.attrs = { ...(next.attrs || {}), id }
  }

  return next
}

export function migrateStructuredContent(
  content: JSONContent,
  fromVersion = STRUCTURED_SCHEMA_VERSION,
): JSONContent {
  if (fromVersion > STRUCTURED_SCHEMA_VERSION) {
    throw new Error(
      `Structured document schema ${fromVersion} is newer than supported schema ${STRUCTURED_SCHEMA_VERSION}`,
    )
  }
  return migrateNode(content, new Set())
}

export function validateStructuredContent(content: JSONContent): JSONContent {
  const migrated = migrateStructuredContent(content)
  structuredSchema.nodeFromJSON(migrated)
  return migrated
}
