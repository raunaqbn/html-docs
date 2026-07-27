import * as cheerio from 'cheerio'
import {
  Element,
  Text,
  cloneNode,
  isTag,
  isText,
  type ChildNode,
  type ParentNode,
} from 'domhandler'
import type {
  RegionInlineMark,
  RegionInlineMarkType,
  RegionReplaceText,
  RegionSetMarks,
} from './types'

export class RegionFormattingConflictError extends Error {
  constructor(
    message: string,
    public readonly reason: 'changed_content' | 'invalid' = 'invalid',
  ) {
    super(message)
    this.name = 'RegionFormattingConflictError'
  }
}

type Segment = {
  nodes: ChildNode[]
  selected: boolean
}

type InsertResult = {
  nodes: ChildNode[]
  nextOffset: number
  inserted: boolean
}

const FONT_FAMILIES = new Set([
  'Inter',
  'Work Sans',
  'Arial',
  'Verdana',
  'Charter',
  'Georgia',
  'Times New Roman',
  'JetBrains Mono',
  'Courier New',
])

const SKIPPED_TEXT_ELEMENTS = new Set(['script', 'style', 'template'])

function joinSegments(segments: Segment[]): Segment[] {
  const joined: Segment[] = []
  for (const segment of segments) {
    if (!segment.nodes.length) continue
    const previous = joined.at(-1)
    if (previous?.selected === segment.selected) {
      previous.nodes.push(...segment.nodes)
    } else {
      joined.push({ nodes: [...segment.nodes], selected: segment.selected })
    }
  }
  return joined
}

function attachChildren(parent: ParentNode, children: ChildNode[]) {
  parent.children = children
  children.forEach((child, index) => {
    child.parent = parent
    child.prev = children[index - 1] || null
    child.next = children[index + 1] || null
  })
}

function cloneElementWithChildren(element: Element, children: ChildNode[]) {
  const copy = cloneNode(element, false)
  attachChildren(copy, children)
  return copy
}

function markTypeForElement(element: Element): RegionInlineMarkType | null {
  const name = element.name.toLowerCase()
  if (name === 'strong' || name === 'b') return 'bold'
  if (name === 'em' || name === 'i') return 'italic'
  if (name === 'u') return 'underline'
  if (name === 's' || name === 'strike' || name === 'del') return 'strike'
  if (name === 'code') return 'code'
  if (name === 'a') return 'link'
  if (name === 'mark') return 'highlight'
  if (name === 'span' && element.attribs.style) return 'textStyle'
  return null
}

function safeColor(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    !/^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}(?:\s*,\s*(?:\d{1,3}|0?\.\d+)){2,3}\s*\))$/i.test(
      value.trim(),
    )
  ) {
    throw new RegionFormattingConflictError(`Invalid ${label}.`)
  }
  return value.trim()
}

function safeHref(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new RegionFormattingConflictError('A link mark requires href.')
  }
  const href = value.trim()
  if (/^(?:https?:|mailto:|tel:)/i.test(href) || /^[#/.?]/.test(href)) {
    return href
  }
  throw new RegionFormattingConflictError('The link URL uses an unsafe protocol.')
}

function safeFontSize(value: unknown): string {
  if (typeof value !== 'string') {
    throw new RegionFormattingConflictError('Invalid font size.')
  }
  const match = value.trim().match(/^(\d+(?:\.\d+)?)px$/)
  const size = match ? Number(match[1]) : Number.NaN
  if (!Number.isFinite(size) || size < 8 || size > 96) {
    throw new RegionFormattingConflictError(
      'Font size must be between 8px and 96px.',
    )
  }
  return `${size}px`
}

function markElement(mark: RegionInlineMark, children: ChildNode[]): Element {
  let element: Element
  switch (mark.type) {
    case 'bold':
      element = new Element('strong', {})
      break
    case 'italic':
      element = new Element('em', {})
      break
    case 'underline':
      element = new Element('u', {})
      break
    case 'strike':
      element = new Element('s', {})
      break
    case 'code':
      element = new Element('code', {})
      break
    case 'link':
      element = new Element('a', {
        href: safeHref(mark.attrs?.href),
        rel: 'noopener noreferrer',
      })
      break
    case 'highlight':
      element = new Element('mark', {
        style: `background-color:${safeColor(
          mark.attrs?.color || mark.attrs?.backgroundColor || '#fef08a',
          'highlight color',
        )}`,
      })
      break
    case 'textStyle': {
      const styles: string[] = []
      if (mark.attrs?.color) {
        styles.push(`color:${safeColor(mark.attrs.color, 'text color')}`)
      }
      if (mark.attrs?.backgroundColor) {
        styles.push(
          `background-color:${safeColor(
            mark.attrs.backgroundColor,
            'background color',
          )}`,
        )
      }
      if (mark.attrs?.fontFamily) {
        if (!FONT_FAMILIES.has(mark.attrs.fontFamily)) {
          throw new RegionFormattingConflictError('Unsupported font family.')
        }
        styles.push(`font-family:${mark.attrs.fontFamily}`)
      }
      if (mark.attrs?.fontSize) {
        styles.push(`font-size:${safeFontSize(mark.attrs.fontSize)}`)
      }
      if (!styles.length) {
        throw new RegionFormattingConflictError(
          'A textStyle mark requires at least one supported attribute.',
        )
      }
      element = new Element('span', { style: styles.join(';') })
      break
    }
  }
  attachChildren(element, children)
  return element
}

function wrapAddedMarks(
  nodes: ChildNode[],
  marks: RegionInlineMark[],
): ChildNode[] {
  let wrapped = nodes
  for (const mark of marks) {
    wrapped = [markElement(mark, wrapped)]
  }
  return wrapped
}

function visibleTextLength(node: ChildNode): number {
  if (isText(node)) return node.data.length
  if (!isTag(node)) return 0
  if (SKIPPED_TEXT_ELEMENTS.has(node.name.toLowerCase())) return 0
  if (node.name.toLowerCase() === 'br') return 1
  return node.children.reduce(
    (total, child) => total + visibleTextLength(child),
    0,
  )
}

export function regionPlainText(content: string): string {
  const $ = cheerio.load(content, {}, false)
  const read = (node: ChildNode): string => {
    if (isText(node)) return node.data
    if (!isTag(node)) return ''
    if (SKIPPED_TEXT_ELEMENTS.has(node.name.toLowerCase())) return ''
    if (node.name.toLowerCase() === 'br') return '\n'
    return node.children.map(read).join('')
  }
  return $.root().contents().toArray().map((node) => read(node)).join('')
}

function validateRange(
  content: string,
  operation: Pick<RegionSetMarks | RegionReplaceText, 'from' | 'to' | 'expectedText'>,
) {
  const text = regionPlainText(content)
  if (
    !Number.isInteger(operation.from) ||
    !Number.isInteger(operation.to) ||
    operation.from < 0 ||
    operation.to < operation.from ||
    operation.to > text.length
  ) {
    throw new RegionFormattingConflictError(
      `Range ${operation.from}:${operation.to} is outside text length ${text.length}.`,
    )
  }
  if (
    operation.expectedText !== undefined &&
    text.slice(operation.from, operation.to) !== operation.expectedText
  ) {
    throw new RegionFormattingConflictError(
      'The selected text changed before the formatting was applied.',
      'changed_content',
    )
  }
}

function transformNode(
  node: ChildNode,
  offset: number,
  from: number,
  to: number,
  remove: Set<RegionInlineMarkType>,
): { segments: Segment[]; nextOffset: number } {
  if (isText(node)) {
    const start = offset
    const end = start + node.data.length
    if (end <= from || start >= to) {
      return {
        segments: [{ nodes: [cloneNode(node)], selected: false }],
        nextOffset: end,
      }
    }
    const localFrom = Math.max(0, from - start)
    const localTo = Math.min(node.data.length, to - start)
    const segments: Segment[] = []
    if (localFrom > 0) {
      segments.push({
        nodes: [new Text(node.data.slice(0, localFrom))],
        selected: false,
      })
    }
    if (localTo > localFrom) {
      segments.push({
        nodes: [new Text(node.data.slice(localFrom, localTo))],
        selected: true,
      })
    }
    if (localTo < node.data.length) {
      segments.push({
        nodes: [new Text(node.data.slice(localTo))],
        selected: false,
      })
    }
    return { segments, nextOffset: end }
  }

  if (!isTag(node)) {
    return {
      segments: [{ nodes: [cloneNode(node)], selected: false }],
      nextOffset: offset,
    }
  }

  const name = node.name.toLowerCase()
  if (SKIPPED_TEXT_ELEMENTS.has(name)) {
    return {
      segments: [{ nodes: [cloneNode(node)], selected: false }],
      nextOffset: offset,
    }
  }
  if (name === 'br') {
    const selected = offset >= from && offset < to
    return {
      segments: [{ nodes: [cloneNode(node)], selected }],
      nextOffset: offset + 1,
    }
  }

  let cursor = offset
  const childSegments: Segment[] = []
  for (const child of node.children) {
    const transformed = transformNode(child, cursor, from, to, remove)
    cursor = transformed.nextOffset
    childSegments.push(...transformed.segments)
  }

  const ownMark = markTypeForElement(node)
  const segments = joinSegments(childSegments).map((segment) => ({
    selected: segment.selected,
    nodes:
      segment.selected && ownMark && remove.has(ownMark)
        ? segment.nodes
        : [cloneElementWithChildren(node, segment.nodes)],
  }))
  return { segments, nextOffset: cursor }
}

function insertTextAtOffset(
  node: ChildNode,
  offset: number,
  target: number,
  text: string,
): InsertResult {
  if (isText(node)) {
    const end = offset + node.data.length
    if (target < offset || target > end) {
      return {
        nodes: [cloneNode(node)],
        nextOffset: end,
        inserted: false,
      }
    }
    const local = target - offset
    return {
      nodes: [
        ...(local > 0 ? [new Text(node.data.slice(0, local))] : []),
        ...(text ? [new Text(text)] : []),
        ...(local < node.data.length
          ? [new Text(node.data.slice(local))]
          : []),
      ],
      nextOffset: end,
      inserted: true,
    }
  }

  if (!isTag(node)) {
    return {
      nodes: [cloneNode(node)],
      nextOffset: offset,
      inserted: false,
    }
  }

  const name = node.name.toLowerCase()
  if (SKIPPED_TEXT_ELEMENTS.has(name)) {
    return {
      nodes: [cloneNode(node)],
      nextOffset: offset,
      inserted: false,
    }
  }
  if (name === 'br') {
    const end = offset + 1
    if (target === offset) {
      return {
        nodes: [...(text ? [new Text(text)] : []), cloneNode(node)],
        nextOffset: end,
        inserted: true,
      }
    }
    if (target === end) {
      return {
        nodes: [cloneNode(node), ...(text ? [new Text(text)] : [])],
        nextOffset: end,
        inserted: true,
      }
    }
    return {
      nodes: [cloneNode(node)],
      nextOffset: end,
      inserted: false,
    }
  }

  let cursor = offset
  let inserted = false
  const children: ChildNode[] = []
  for (const child of node.children) {
    const result: InsertResult = inserted
      ? {
          nodes: [cloneNode(child)],
          nextOffset: cursor + visibleTextLength(child),
          inserted: false,
        }
      : insertTextAtOffset(child, cursor, target, text)
    children.push(...result.nodes)
    cursor = result.nextOffset
    inserted ||= result.inserted
  }
  if (!inserted && target === cursor) {
    if (text) children.push(new Text(text))
    inserted = true
  }
  return {
    nodes: [cloneElementWithChildren(node, children)],
    nextOffset: cursor,
    inserted,
  }
}

export function applyRegionMarks(
  content: string,
  operation: RegionSetMarks,
): string {
  validateRange(content, operation)
  if (operation.from === operation.to) {
    throw new RegionFormattingConflictError(
      'Formatting requires a non-empty text range.',
    )
  }
  const add = operation.add || []
  const remove = new Set<RegionInlineMarkType>([
    ...(operation.remove || []),
    ...add.map((mark) => mark.type),
  ])
  if (!add.length && !remove.size) {
    throw new RegionFormattingConflictError(
      'Formatting requires at least one mark to add or remove.',
    )
  }

  const $ = cheerio.load(content, {}, false)
  let cursor = 0
  const output: ChildNode[] = []
  for (const node of $.root().contents().toArray()) {
    const transformed = transformNode(
      node,
      cursor,
      operation.from,
      operation.to,
      remove,
    )
    cursor = transformed.nextOffset
    for (const segment of transformed.segments) {
      output.push(
        ...(segment.selected
          ? wrapAddedMarks(segment.nodes, add)
          : segment.nodes),
      )
    }
  }
  return output.map((node) => $.html(node)).join('')
}

export function replaceRegionText(
  content: string,
  operation: RegionReplaceText,
): string {
  validateRange(content, operation)
  const $ = cheerio.load(content, {}, false)
  if (operation.from === operation.to) {
    let cursor = 0
    let inserted = false
    const output: ChildNode[] = []
    for (const node of $.root().contents().toArray()) {
      const result: InsertResult = inserted
        ? {
            nodes: [cloneNode(node)],
            nextOffset: cursor + visibleTextLength(node),
            inserted: false,
          }
        : insertTextAtOffset(
            node,
            cursor,
            operation.from,
            operation.text,
          )
      output.push(...result.nodes)
      cursor = result.nextOffset
      inserted ||= result.inserted
    }
    if (!inserted && operation.from === cursor && operation.text) {
      output.push(new Text(operation.text))
    }
    return output.map((node) => $.html(node)).join('')
  }

  let cursor = 0
  let inserted = false
  const output: ChildNode[] = []
  for (const node of $.root().contents().toArray()) {
    const transformed = transformNode(
      node,
      cursor,
      operation.from,
      operation.to,
      new Set(),
    )
    cursor = transformed.nextOffset
    for (const segment of transformed.segments) {
      if (segment.selected) {
        if (!inserted && operation.text) output.push(new Text(operation.text))
        inserted = true
      } else {
        output.push(...segment.nodes)
      }
    }
  }
  return output.map((node) => $.html(node)).join('')
}
