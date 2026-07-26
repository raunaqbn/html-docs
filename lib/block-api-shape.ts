import * as cheerio from 'cheerio'
import type { BlockTypeId } from '@html-docs/editor/blocks/block-types'

export type ApiBlockType = BlockTypeId | 'unknown'

export interface ApiBlock {
  position: number
  region_key: string
  type: ApiBlockType
  tag: string
  content: string
  atomic: boolean
}
export function inferBlockType(
  element: cheerio.Cheerio<any>,
  content: string,
): ApiBlockType {
  const tag = (element.prop('tagName') ?? '').toLowerCase()
  const classes = new Set(
    (element.attr('class') ?? '')
      .split(/\s+/)
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  )

  if (element.attr('data-html-block') === 'true') return 'html'
  if (tag === 'p') return 'text'
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return tag
  if (tag === 'li') {
    return element.parent().is('ol') ? 'numbered' : 'bullet'
  }
  if (tag === 'blockquote') return 'quote'
  if (tag === 'hr') return 'divider'
  if (tag === 'aside' || classes.has('callout')) return 'callout'
  if (tag === 'div' && classes.has('todo')) return 'todo'
  if (tag === 'pre') return 'code'
  if (tag === 'iframe') return 'embed'
  if (tag === 'table') return 'table'
  if (tag === 'figure') {
    if (/<video\b/i.test(content)) return 'video'
    if (/<img\b/i.test(content)) return 'image'
  }
  return 'unknown'
}

/** Convert shell order + region rows into the block-oriented API shape. */
export function describeDocumentBlocks(
  shellHtml: string,
  regions: Record<string, string>,
): ApiBlock[] {
  const $ = cheerio.load(shellHtml, { xml: false })
  const blocks: ApiBlock[] = []

  $('[data-editable-region]').each((_, node) => {
    const element = $(node)
    // The editor model forbids nested regions. Ignore any hostile/stale
    // nested marker rather than returning two independently mutable blocks.
    if (element.parents('[data-editable-region]').length > 0) return
    const regionKey = element.attr('data-editable-region')
    if (!regionKey) return
    const content = regions[regionKey] ?? ''
    const tag = (element.prop('tagName') ?? '').toLowerCase()
    const type = inferBlockType(element, content)
    blocks.push({
      position: blocks.length,
      region_key: regionKey,
      type,
      tag,
      content,
      atomic:
        type === 'html' ||
        type === 'divider' ||
        type === 'image' ||
        type === 'video' ||
        type === 'embed' ||
        type === 'table',
    })
  })

  return blocks
}
