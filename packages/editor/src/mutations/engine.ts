/**
 * Pure structural-mutation engine for HTML-Docs shells.
 *
 * Each operation takes the document's shell HTML (the html_content with
 * {{region-xxx}} placeholders) plus op-specific inputs, runs the cheerio
 * transform, and returns the new shell together with the editable-region
 * row effects as plain data. It performs NO I/O — the web app's server
 * actions persist the effects to Supabase, the desktop app's main process
 * persists them to the vault file. The transforms are extracted verbatim
 * from the original server actions in lib/actions/documents.ts; behavior
 * changes here regress both apps.
 *
 * Ops that need existing region content as input (duplicate, convertType,
 * mergePrevious, commitSlashInsertAfter) carry it in the op object — the
 * caller fetches it from wherever rows live. For mergePrevious the caller
 * first locates the merge target with findPreviousRegionKey() on the SAME
 * shell string it will pass to applyStructuralOp.
 */

import * as cheerio from 'cheerio'
import { stripEditorHighlights } from '../runtime/highlight-sanitize'
import type { Element } from 'domhandler'
import { BLOCK_TYPES, type BlockTypeId } from '../blocks/block-types'
import { resolveSplitBlockTags } from '../runtime/split-block'

export function newRegionKey(): string {
  return `region-${globalThis.crypto.randomUUID().slice(0, 8)}`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function appendInlineStyle(el: cheerio.Cheerio<any>, decl: string) {
  const existing = (el.attr('style') ?? '').trim()
  const next = existing
    ? existing.endsWith(';')
      ? `${existing} ${decl}`
      : `${existing}; ${decl}`
    : decl
  el.attr('style', next)
}

const MAX_HTML_BLOCK_CHARS = 250_000
const INLINE_REGION_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'td',
  'th',
  'figcaption',
  'dt',
  'dd',
  'caption',
  'summary',
  'pre',
])
const FLOW_BLOCK_SELECTOR = [
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'div',
  'dl',
  'fieldset',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
].join(',')
const HTML_BLOCK_FORBIDDEN_ELEMENTS = [
  'script',
  'iframe',
  'object',
  'embed',
  'base',
  'meta',
  'link',
  'form',
]
const HTML_BLOCK_URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'xlink:href',
  'action',
  'formaction',
  'poster',
])

/**
 * Preserve expressive, self-contained markup (including SVG and inline
 * styles) while removing the pieces that can execute code or interfere with
 * the editor's own region model.
 *
 * This runs inside the shared mutation engine, so web server actions and the
 * desktop vault apply identical rules. HTML blocks are deliberately broader
 * than clipboard content: nested layout, SVG defs/paths, classes, ids, data
 * attributes, and inline CSS all survive.
 */
export function sanitizeHtmlBlockContent(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) throw new Error('HTML block cannot be empty')
  if (trimmed.length > MAX_HTML_BLOCK_CHARS) {
    throw new Error('HTML block is too large (maximum 250,000 characters)')
  }

  const $ = cheerio.load(trimmed, undefined, false)
  $(HTML_BLOCK_FORBIDDEN_ELEMENTS.join(',')).remove()

  $('*').each((_, node) => {
    const el = $(node)
    const attrs = el.attr() ?? {}
    for (const [rawName, rawValue] of Object.entries(attrs)) {
      const name = rawName.toLowerCase()
      const value = String(rawValue ?? '').trim()

      // Event handlers execute in the host page, not inside a security
      // boundary. Editor-owned attributes could create nested regions or
      // turn descendants back into contenteditable islands.
      if (
        name.startsWith('on') ||
        name === 'srcdoc' ||
        name === 'contenteditable' ||
        name === 'data-editable-region' ||
        name === 'data-html-block'
      ) {
        el.removeAttr(rawName)
        continue
      }

      if (
        HTML_BLOCK_URL_ATTRIBUTES.has(name) &&
        (/^javascript\s*:/i.test(value) || /^data\s*:\s*text\/html/i.test(value))
      ) {
        el.removeAttr(rawName)
        continue
      }

      // Old IE's CSS expression() is obsolete but cheap to reject, and a
      // javascript: token has no legitimate use in inline presentation CSS.
      if (
        name === 'style' &&
        (/\bexpression\s*\(/i.test(value) || /javascript\s*:/i.test(value))
      ) {
        el.removeAttr(rawName)
      }
    }
  })

  const sanitized = ($.root().html() ?? '').trim()
  if (!sanitized) {
    throw new Error('HTML block has no supported content after sanitization')
  }
  return sanitized
}

/**
 * Remove editor-only highlight wrappers while preserving their inner content.
 * Both comment and standalone line highlights are painted into the live DOM
 * at runtime and must never leak into persisted region HTML.
 */
export function stripCommentHighlights(html: string): string {
  return stripEditorHighlights(html)
}

/**
 * Text-like region wrappers cannot legally contain document-level blocks.
 * Browsers repair markup such as `<p><h1>…</h1></p>` by hoisting the child
 * out of the contenteditable element, which makes it look present while
 * removing it from editing, comments, and persistence.
 */
export function regionContentContainsInvalidBlocks(
  shellHtml: string,
  regionKey: string,
  proposedContent: string,
): boolean {
  if (!proposedContent.trim()) return false
  const shell = cheerio.load(shellHtml, { xml: false })
  const target = shell(`[data-editable-region="${regionKey}"]`).first()
  const tag = target.prop('tagName')?.toLowerCase()
  if (!tag || !INLINE_REGION_TAGS.has(tag)) return false
  const fragment = cheerio.load(proposedContent, undefined, false)
  return fragment(FLOW_BLOCK_SELECTOR).length > 0
}

/**
 * If `html` is a single <span>...</span>, unwrap it. Used by split for
 * todo blocks where the tailHtml may already be wrapped in a span (the
 * editable surface inside a todo IS the span).
 */
function stripWrappingSpan(html: string): string {
  const trimmed = html.trim()
  const match = trimmed.match(/^<span[^>]*>([\s\S]*)<\/span>$/i)
  if (match) return match[1]
  return html
}

/**
 * Build the HTML snippet for a given block type. Centralizes the
 * tag/wrap/className/initialContent rules so insertBlockAfter and
 * convertType produce identical output for the same input.
 */
function buildBlockHtml(
  blockTypeId: BlockTypeId,
  regionKey: string,
  innerContent: string,
  mediaUrl?: string,
): string {
  const blockType = BLOCK_TYPES.find((b) => b.id === blockTypeId)
  if (!blockType) throw new Error(`Unknown block type: ${blockTypeId}`)

  const { tag, className, wrap } = blockType
  const classAttr = className ? ` class="${className}"` : ''

  // Self-closing / void elements: hr never has inner content.
  if (tag === 'hr') {
    return `<hr data-editable-region="${regionKey}" />`
  }

  // Image: figure wrapper holds the editable region with a {{placeholder}}
  // so the actual <img> markup lives in the region ROW (critical for the
  // data-URL → public-URL swap after upload).
  if (blockTypeId === 'image' || blockTypeId === 'video') {
    return `<figure data-editable-region="${regionKey}"${classAttr}>{{${regionKey}}}</figure>`
  }

  // Embed: iframe placeholder; the src lives on the iframe itself.
  if (blockTypeId === 'embed') {
    const src = mediaUrl ? escapeHtml(mediaUrl) : 'about:blank'
    return `<iframe data-editable-region="${regionKey}" src="${src}" loading="lazy" allowfullscreen></iframe>`
  }

  // Custom markup is atomic at the editor level. The region row owns all
  // nested HTML/SVG; the shell carries only a stable wrapper + placeholder.
  if (blockTypeId === 'html') {
    return `<div data-editable-region="${regionKey}" data-html-block="true">{{${regionKey}}}</div>`
  }

  // Raw text is invalid directly inside a table. Cheerio/browser parsers
  // foster-parent a {{placeholder}} outside the table, which later flattens
  // the restored thead/tbody into plain text. Table content is injected by
  // reconstructRegionHtml using the data-editable-region key instead.
  if (blockTypeId === 'table') {
    return `<table data-editable-region="${regionKey}"${classAttr}></table>`
  }

  // Everything else: ALWAYS use the {{placeholder}} for shell content;
  // initialContent (todo's checkbox+span, code's <code>) goes into the
  // region ROW at insert/convert time, never into the shell.
  const inner = innerContent || `{{${regionKey}}}`
  const el = `<${tag} data-editable-region="${regionKey}"${classAttr}>${inner}</${tag}>`
  return wrap ? `<${wrap}>${el}</${wrap}>` : el
}

const MAX_INDENT = 3

export type StructuralOp =
  | { kind: 'duplicate'; regionKey: string; sourceContent: string }
  | {
      kind: 'replaceWithBlocks'
      regionKey: string
      blocks: Array<{
        tag:
          | 'p'
          | 'h1'
          | 'h2'
          | 'h3'
          | 'h4'
          | 'blockquote'
          | 'ul'
          | 'ol'
          | 'pre'
          | 'hr'
          | 'div'
          | 'table'
        html: string
      }>
    }
  | {
      kind: 'insertEmpty'
      afterRegionKey: string
      tagName?: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote'
      clientKey?: string
    }
  | {
      kind: 'insertBlockAfter'
      afterRegionKey: string
      blockTypeId: BlockTypeId
      mediaUrl?: string
      blockContent?: string
    }
  | {
      kind: 'commitSlashInsertAfter'
      regionKey: string
      /** Caller passes the raw current content; the engine strips comment
       *  highlights itself so both apps stay consistent. */
      currentContent: string
      blockTypeId: BlockTypeId
      mediaUrl?: string
      blockContent?: string
    }
  | { kind: 'updateHtmlBlock'; regionKey: string; blockContent: string }
  | { kind: 'upgradeToDivWrapper'; regionKey: string }
  | {
      kind: 'convertType'
      regionKey: string
      blockTypeId: BlockTypeId
      mediaUrl?: string
      blockContent?: string
      sourceContent: string
    }
  | { kind: 'move'; regionKey: string; direction: 'up' | 'down' }
  | { kind: 'moveToSibling'; regionKey: string; targetRegionKey: string; position: 'before' | 'after' }
  | {
      kind: 'split'
      regionKey: string
      headHtml: string
      tailHtml: string
      /** Optimistic-Enter: client-generated key so local state matches the
       *  persisted row. Omitted → engine generates one. */
      newKey?: string
      /** Current live visual indent. Tab applies this optimistically before
       *  its debounced shell write, so an immediate Enter must carry it into
       *  the atomic split instead of reading a stale shell value. */
      indentLevel?: number
    }
  | {
      kind: 'mergePrevious'
      regionKey: string
      /** From findPreviousRegionKey() on the same shell. */
      prevKey: string
      prevContent: string
      myContent: string
    }
  | { kind: 'indent'; regionKey: string; direction: 'in' | 'out' }
  | { kind: 'setIndentLevel'; regionKey: string; level: number }
  | { kind: 'delete'; regionKey: string }
  | {
      kind: 'deleteMany'
      regionKeys: string[]
      truncateRegions: Array<{ regionKey: string; newContent: string }>
    }

export interface MutationEffects {
  ok: true
  newHtml: string
  /** False when the op no-opped (e.g. indent on a non-indentable tag,
   *  delete of a key missing from the shell) — callers skip the shell
   *  write but may still need to apply row effects. */
  shellChanged: boolean
  /** Region rows whose content must be set; the row already exists. */
  updateRegions: Record<string, string>
  /** Region rows to create; the key must not exist yet (a collision is a
   *  real error the caller should surface — optimistic-key flows rely on
   *  it to detect drift). */
  insertRegions: Record<string, string>
  deleteRegionKeys: string[]
  /** Focus target for the editor (same semantics as RegionMutationResult). */
  newRegionKey?: string
  newRegionContent?: string
  /** For insertOnly types: the inserted figure/iframe/hr region, distinct
   *  from the trailing-paragraph focus target. */
  mediaRegionKey?: string
  /** Sanitized row content for an insert-only block (image/video/HTML),
   *  distinct from newRegionContent, which belongs to the focus target. */
  mediaRegionContent?: string
  /** mergePrevious only. */
  mergedIntoKey?: string
  caretOffset?: number
}

export type MutationResult = MutationEffects | { ok: false; error: string }

/** Locate the previous editable region (merge target) in a shell. */
export function findPreviousRegionKey(shellHtml: string, regionKey: string): string | null {
  const $ = cheerio.load(shellHtml, { xml: false })
  const keys = $('[data-editable-region]')
    .toArray()
    .map((node) => $(node).attr('data-editable-region'))
    .filter((key): key is string => Boolean(key))
  const index = keys.indexOf(regionKey)
  return index > 0 ? keys[index - 1] : null
}

function ok(effects: Omit<MutationEffects, 'ok' | 'updateRegions' | 'insertRegions' | 'deleteRegionKeys'> &
  Partial<Pick<MutationEffects, 'updateRegions' | 'insertRegions' | 'deleteRegionKeys'>>): MutationEffects {
  return {
    updateRegions: {},
    insertRegions: {},
    deleteRegionKeys: [],
    ...effects,
    ok: true,
  }
}

export function applyStructuralOp(shellHtml: string, op: StructuralOp): MutationResult {
  try {
    switch (op.kind) {
      case 'duplicate':
        return applyDuplicate(shellHtml, op)
      case 'replaceWithBlocks':
        return applyReplaceWithBlocks(shellHtml, op)
      case 'insertEmpty':
        return applyInsertEmpty(shellHtml, op)
      case 'insertBlockAfter':
        return applyInsertBlock(
          shellHtml,
          op.afterRegionKey,
          op.blockTypeId,
          op.mediaUrl,
          op.blockContent,
        )
      case 'commitSlashInsertAfter':
        return applyCommitSlashInsert(shellHtml, op)
      case 'updateHtmlBlock':
        return applyUpdateHtmlBlock(shellHtml, op)
      case 'upgradeToDivWrapper':
        return applyUpgradeToDiv(shellHtml, op)
      case 'convertType':
        return applyConvertType(shellHtml, op)
      case 'move':
        return applyMove(shellHtml, op)
      case 'moveToSibling':
        return applyMoveToSibling(shellHtml, op)
      case 'split':
        return applySplit(shellHtml, op)
      case 'mergePrevious':
        return applyMergePrevious(shellHtml, op)
      case 'indent':
        return applyIndent(shellHtml, op)
      case 'setIndentLevel':
        return applySetIndentLevel(shellHtml, op)
      case 'delete':
        return applyDelete(shellHtml, op)
      case 'deleteMany':
        return applyDeleteMany(shellHtml, op)
    }
  } catch (error) {
    return { ok: false, error: (error as Error).message ?? 'Mutation failed' }
  }
}

function applyReplaceWithBlocks(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'replaceWithBlocks' }>,
): MutationResult {
  if (op.blocks.length === 0) {
    return { ok: false, error: 'At least one replacement block is required' }
  }
  if (op.blocks.length > 50) {
    return { ok: false, error: 'A replacement can contain at most 50 blocks' }
  }

  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found in document' }
  }

  const updateRegions: Record<string, string> = {}
  const insertRegions: Record<string, string> = {}
  const keys = op.blocks.map((_, index) =>
    index === 0 ? op.regionKey : newRegionKey(),
  )
  const snippets = op.blocks.map((block, index) => {
    const key = keys[index]
    const tag = block.tag.toLowerCase()
    const content =
      block.html.trim().length > 0
        ? sanitizeHtmlBlockContent(block.html)
        : ''

    if (index === 0) updateRegions[key] = content
    else insertRegions[key] = content

    if (tag === 'hr') {
      return `<hr data-editable-region="${key}" />`
    }
    // A text placeholder is invalid inside <table>; the renderer restores
    // the persisted thead/tbody directly from the region row instead.
    if (tag === 'table') {
      return `<table data-editable-region="${key}"></table>`
    }
    return `<${tag} data-editable-region="${key}">{{${key}}}</${tag}>`
  })

  target.replaceWith(snippets.join(''))
  return ok({
    newHtml: $.html(),
    shellChanged: true,
    updateRegions,
    insertRegions,
    newRegionKey: keys.at(-1),
    newRegionContent:
      op.blocks.length > 0
        ? updateRegions[op.regionKey]
        : undefined,
  })
}

function applyDuplicate(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'duplicate' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const original = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (original.length === 0) {
    return { ok: false, error: 'Region not found in document' }
  }

  const newKey = newRegionKey()
  // Clone the same tag/attributes so styling is preserved; swap in the new
  // key and a fresh placeholder.
  const clone = original.clone()
  clone.attr('data-editable-region', newKey)
  clone.html(`{{${newKey}}}`)
  // Small top margin so the duplicate doesn't crowd the original — cloned
  // content sometimes relied on :not(:last-child) / sibling-selector
  // spacing that the copy breaks.
  appendInlineStyle(clone, 'margin-top: 1em')
  original.after(clone)

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    insertRegions: { [newKey]: op.sourceContent },
    newRegionKey: newKey,
    newRegionContent: op.sourceContent,
  })
}

function applyInsertEmpty(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'insertEmpty' }>,
): MutationResult {
  const tagName = op.tagName ?? 'p'
  const $ = cheerio.load(shellHtml, { xml: false })
  const anchor = $(`[data-editable-region="${op.afterRegionKey}"]`).first()
  if (anchor.length === 0) {
    return { ok: false, error: 'Anchor region not found' }
  }

  // Accept a caller-supplied key so optimistic client state can match the
  // persisted row (typing into the optimistic block must not be lost).
  const newKey = op.clientKey ?? newRegionKey()
  const newEl = $(
    `<${tagName} data-editable-region="${newKey}" style="margin-top: 1em">{{${newKey}}}</${tagName}>`,
  )
  anchor.after(newEl)

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    insertRegions: { [newKey]: '' },
    newRegionKey: newKey,
    newRegionContent: '',
  })
}

/** Shared core of insertBlockAfter and the insert half of slash-commit. */
function applyInsertBlock(
  shellHtml: string,
  afterRegionKey: string,
  blockTypeId: BlockTypeId,
  mediaUrl?: string,
  blockContent?: string,
  preUpdateRegions?: Record<string, string>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const anchor = $(`[data-editable-region="${afterRegionKey}"]`).first()
  if (anchor.length === 0) {
    return { ok: false, error: 'Anchor region not found' }
  }

  const blockType = BLOCK_TYPES.find((b) => b.id === blockTypeId)
  if (!blockType) {
    return { ok: false, error: `Unknown block type: ${blockTypeId}` }
  }

  const newKey = newRegionKey()
  const snippetHtml = buildBlockHtml(blockTypeId, newKey, '', mediaUrl)
  const $snippet = $(snippetHtml)

  // List items: coalesce into the anchor's existing <ul>/<ol> when the
  // anchor is itself an <li> in the right list; otherwise insert the
  // wrapped snippet so we never leave a stray <li> outside a list.
  if (blockType.wrap) {
    const wrapTag = blockType.wrap
    const anchorList = anchor.closest(wrapTag)
    if (anchorList.length > 0 && anchor.is('li')) {
      anchor.after(`<li data-editable-region="${newKey}">{{${newKey}}}</li>`)
    } else {
      anchor.after($snippet)
    }
  } else {
    anchor.after($snippet)
  }

  let initialRegionContent = ''
  if (blockTypeId === 'image') {
    initialRegionContent = blockContent?.trim()
      ? sanitizeHtmlBlockContent(blockContent)
      : `<img src="${escapeHtml(mediaUrl ?? '')}" alt="" />`
  } else if (blockTypeId === 'video') {
    initialRegionContent =
      `<video src="${escapeHtml(mediaUrl ?? '')}" controls playsinline preload="metadata" ` +
      `contenteditable="false" style="display:block;width:100%;height:auto;border-radius:12px;background:#111"></video>`
  } else if (blockTypeId === 'html') {
    initialRegionContent = sanitizeHtmlBlockContent(blockContent ?? '')
  } else if (!blockType.insertOnly && blockContent !== undefined) {
    // Agent/API inserts can create a fully-populated text-like block in one
    // mutation. Human slash inserts omit blockContent and keep the existing
    // empty/initial-content behavior.
    initialRegionContent = stripCommentHighlights(blockContent)
  } else if (blockType.initialContent && blockTypeId !== 'embed') {
    initialRegionContent = blockType.initialContent
  }

  // insertOnly types (divider, image, embed) leave the user nothing to
  // type into — append a fresh empty paragraph as the focus target.
  let focusKey = newKey
  let focusContent = initialRegionContent
  let trailKey: string | null = null
  if (blockType.insertOnly) {
    trailKey = newRegionKey()
    const insertedEl = $(`[data-editable-region="${newKey}"]`).first()
    if (insertedEl.length > 0) {
      insertedEl.after(`<p data-editable-region="${trailKey}">{{${trailKey}}}</p>`)
      focusKey = trailKey
      focusContent = ''
    } else {
      trailKey = null
    }
  }

  const insertRegions: Record<string, string> = { [newKey]: initialRegionContent }
  if (trailKey) insertRegions[trailKey] = ''

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    updateRegions: preUpdateRegions ?? {},
    insertRegions,
    newRegionKey: focusKey,
    newRegionContent: focusContent,
    mediaRegionKey: blockType.insertOnly ? newKey : undefined,
    mediaRegionContent: blockType.insertOnly ? initialRegionContent : undefined,
  })
}

function applyCommitSlashInsert(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'commitSlashInsertAfter' }>,
): MutationResult {
  // Persist the current region's pre-slash content alongside the insert.
  const cleanCurrent = stripCommentHighlights(op.currentContent)
  return applyInsertBlock(
    shellHtml,
    op.regionKey,
    op.blockTypeId,
    op.mediaUrl,
    op.blockContent,
    { [op.regionKey]: cleanCurrent },
  )
}

function applyUpdateHtmlBlock(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'updateHtmlBlock' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }
  if (target.attr('data-html-block') !== 'true') {
    return { ok: false, error: 'Region is not an HTML block' }
  }

  const content = sanitizeHtmlBlockContent(op.blockContent)
  return ok({
    newHtml: shellHtml,
    shellChanged: false,
    updateRegions: { [op.regionKey]: content },
    newRegionKey: op.regionKey,
    newRegionContent: content,
  })
}

function applyUpgradeToDiv(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'upgradeToDivWrapper' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }

  // Only upgrade <p> wrappers — everything else can hold block children.
  const tag = target.prop('tagName')?.toLowerCase()
  if (tag !== 'p') {
    return ok({ newHtml: shellHtml, shellChanged: false })
  }

  const attrs = target.attr() ?? {}
  const inner = target.html() ?? ''
  const attrStr = Object.entries(attrs)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ')
  target.replaceWith(`<div ${attrStr}>${inner}</div>`)

  return ok({ newHtml: $.html(), shellChanged: true })
}

function applyConvertType(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'convertType' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }
  if (
    target.attr('data-html-block') === 'true' &&
    op.blockTypeId !== 'html'
  ) {
    return {
      ok: false,
      error: 'HTML blocks must be edited through the HTML source editor',
    }
  }

  const blockType = BLOCK_TYPES.find((b) => b.id === op.blockTypeId)
  if (!blockType) {
    return { ok: false, error: `Unknown block type: ${op.blockTypeId}` }
  }

  // For divider / image / embed (insertOnly), drop the inner content.
  const sourceContent: string = blockType.insertOnly ? '' : op.sourceContent

  const newHtmlSnippet = buildBlockHtml(op.blockTypeId, op.regionKey, '', op.mediaUrl)
  const $new = $(newHtmlSnippet)

  const inList = target.closest('ul, ol')
  const targetIsLi = target.is('li')

  if (targetIsLi && !blockType.wrap) {
    // Was a list item; converting to non-list. Lift the new element OUT of
    // the list: items before stay, new element goes after the list, items
    // after move into a fresh list of the same type. Drop the original
    // list if it ends up empty.
    const list = inList.first()
    const listTag = list.prop('tagName')?.toLowerCase() ?? 'ul'
    const followingItems = target.nextAll('li')
    const trailingList =
      followingItems.length > 0
        ? $(`<${listTag}></${listTag}>`).append(followingItems)
        : null
    target.remove()
    list.after($new)
    if (trailingList) {
      $new.after(trailingList)
    }
    if (list.children('li').length === 0) {
      list.remove()
    }
  } else if (!targetIsLi && blockType.wrap) {
    // Paragraph/heading → list item: the snippet already wraps in ul/ol.
    target.replaceWith($new)
  } else {
    // Same shape — direct swap; for list-type changes also rewrite the
    // parent list tag (bullet ↔ numbered).
    target.replaceWith($new)
    if (targetIsLi && blockType.wrap) {
      const list = $new.closest('ul, ol')
      if (list.length && list.prop('tagName')?.toLowerCase() !== blockType.wrap) {
        const newListTag = blockType.wrap
        list.replaceWith(`<${newListTag}>${list.html() ?? ''}</${newListTag}>`)
      }
    }
  }

  // Trailing paragraph after insertOnly conversions so the user has
  // somewhere to type below the divider/image/embed.
  let trailKey: string | null = null
  let focusKey = op.regionKey
  if (blockType.insertOnly) {
    const convertedEl = $(`[data-editable-region="${op.regionKey}"]`).first()
    if (convertedEl.length > 0) {
      trailKey = newRegionKey()
      convertedEl.after(`<p data-editable-region="${trailKey}">{{${trailKey}}}</p>`)
      focusKey = trailKey
    }
  }

  // Row-content rules (mirrors the original branch-for-branch):
  const updateRegions: Record<string, string> = {}
  let resultContent: string = blockType.insertOnly
    ? blockType.initialContent || ''
    : sourceContent || blockType.initialContent || ''

  if (op.blockTypeId === 'image') {
    resultContent = `<img src="${escapeHtml(op.mediaUrl ?? '')}" alt="" />`
    updateRegions[op.regionKey] = resultContent
  } else if (op.blockTypeId === 'html') {
    resultContent = sanitizeHtmlBlockContent(op.blockContent ?? '')
    updateRegions[op.regionKey] = resultContent
  } else if (blockType.insertOnly && blockType.initialContent) {
    // insertOnly WITH initialContent (table): write the initial structure.
    resultContent = blockType.initialContent
    updateRegions[op.regionKey] = resultContent
  } else if (blockType.insertOnly) {
    // divider / embed — region content stays empty.
    resultContent = ''
    updateRegions[op.regionKey] = ''
  } else if (blockType.initialContent && !sourceContent) {
    // Empty region converting to a type with initialContent (todo, code).
    resultContent = blockType.initialContent
    updateRegions[op.regionKey] = blockType.initialContent
  }

  const insertRegions: Record<string, string> = {}
  if (trailKey) insertRegions[trailKey] = ''

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    updateRegions,
    insertRegions,
    newRegionKey: focusKey,
    newRegionContent: blockType.insertOnly ? '' : resultContent,
    mediaRegionKey: blockType.insertOnly ? op.regionKey : undefined,
    mediaRegionContent: blockType.insertOnly ? resultContent : undefined,
  })
}

function applyMove(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'move' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }

  const swapTarget =
    op.direction === 'up'
      ? target.prevAll('[data-editable-region]').first()
      : target.nextAll('[data-editable-region]').first()

  if (swapTarget.length === 0) {
    return { ok: false, error: `Already at the ${op.direction === 'up' ? 'top' : 'bottom'}` }
  }

  if (op.direction === 'up') {
    swapTarget.before(target)
  } else {
    swapTarget.after(target)
  }

  return ok({ newHtml: $.html(), shellChanged: true })
}

function applyMoveToSibling(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'moveToSibling' }>,
): MutationResult {
  if (op.regionKey === op.targetRegionKey) {
    return { ok: false, error: 'Cannot move a block relative to itself' }
  }
  const $ = cheerio.load(shellHtml, { xml: false })
  const source = $(`[data-editable-region="${op.regionKey}"]`).first()
  const target = $(`[data-editable-region="${op.targetRegionKey}"]`).first()
  if (source.length === 0) return { ok: false, error: 'Block not found' }
  if (target.length === 0) return { ok: false, error: 'Target block not found' }

  // Within-section only: both must hang off the same parent node.
  if (source.parent().get(0) !== target.parent().get(0)) {
    return { ok: false, error: 'Can only reorder blocks within the same section' }
  }

  if (op.position === 'before') {
    target.before(source)
  } else {
    target.after(source)
  }

  return ok({ newHtml: $.html(), shellChanged: true })
}

function applySplit(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'split' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }

  const originalTag = target.prop('tagName')?.toLowerCase() ?? 'p'
  const targetClasses = (target.attr('class') ?? '').split(/\s+/).filter(Boolean)
  const isTodo = originalTag === 'div' && targetClasses.includes('todo')
  const suppliedIndent =
    typeof op.indentLevel === 'number'
      ? Math.max(0, Math.min(MAX_INDENT, Math.trunc(op.indentLevel)))
      : undefined
  if (suppliedIndent !== undefined) {
    if (suppliedIndent === 0) target.removeAttr('data-indent')
    else target.attr('data-indent', String(suppliedIndent))
  }
  const inheritedIndent = target.attr('data-indent')
  const { headTag, tailTag } = resolveSplitBlockTags(
    originalTag,
    op.headHtml,
    op.tailHtml,
  )

  const newKey = op.newKey ?? newRegionKey()
  let tailContent = op.tailHtml
  if (originalTag === 'li') {
    const indentAttr = inheritedIndent ? ` data-indent="${inheritedIndent}"` : ''
    target.after(`<li data-editable-region="${newKey}"${indentAttr}>{{${newKey}}}</li>`)
  } else if (isTodo) {
    const indentAttr = inheritedIndent ? ` data-indent="${inheritedIndent}"` : ''
    target.after(`<div data-editable-region="${newKey}" class="todo"${indentAttr}>{{${newKey}}}</div>`)
    // Fresh checkbox + span so the new todo is immediately editable as a
    // todo; the user's after-caret text nests in its own span.
    const todoBlock = BLOCK_TYPES.find((b) => b.id === 'todo')
    tailContent =
      (todoBlock?.initialContent ?? '') +
      (op.tailHtml ? `<span>${stripWrappingSpan(op.tailHtml)}</span>` : '')
    tailContent = tailContent.replace(/<span><\/span><span>/, '<span>')
  } else if (headTag !== originalTag) {
    // Offset-zero heading split: the blank head becomes a paragraph while
    // the tail keeps the source heading tag and its class/style attributes.
    const headingTail = target.clone()
    headingTail.attr('data-editable-region', newKey)
    headingTail.html(`{{${newKey}}}`)

    for (const attribute of Object.keys(target.attr() ?? {})) {
      if (attribute !== 'data-editable-region') target.removeAttr(attribute)
    }
    ;(target.get(0) as Element).tagName = headTag
    target.after(headingTail)
  } else {
    target.after(`<${tailTag} data-editable-region="${newKey}">{{${newKey}}}</${tailTag}>`)
  }

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    updateRegions: { [op.regionKey]: op.headHtml },
    insertRegions: { [newKey]: tailContent },
    newRegionKey: newKey,
    newRegionContent: tailContent,
  })
}

function applyMergePrevious(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'mergePrevious' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }

  const resolvedPrevKey = findPreviousRegionKey(shellHtml, op.regionKey)
  if (!resolvedPrevKey) {
    return { ok: false, error: 'Already at the first block' }
  }
  const prevKey = resolvedPrevKey
  if (prevKey !== op.prevKey) {
    // Caller resolved the merge target against a different shell state.
    return { ok: false, error: 'Document changed during merge' }
  }

  // Caret offset = end of prev's content (the client refines this against
  // the live selection).
  const caretOffset = cheerio.load(op.prevContent, undefined, false).text().length
  const merged = op.prevContent + op.myContent

  const targetParent = target.parent()
  target.remove()
  if (
    targetParent.length &&
    targetParent.is('ul, ol') &&
    targetParent.children('li').length === 0
  ) {
    targetParent.remove()
  }

  return ok({
    newHtml: $.html(),
    shellChanged: true,
    updateRegions: { [prevKey]: merged },
    deleteRegionKeys: [op.regionKey],
    mergedIntoKey: prevKey,
    caretOffset,
  })
}

function applyIndent(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'indent' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  const current = parseInt(target.attr('data-indent') ?? '0', 10) || 0
  return applySetIndentLevel(shellHtml, {
    kind: 'setIndentLevel',
    regionKey: op.regionKey,
    level: current + (op.direction === 'in' ? 1 : -1),
  })
}

function applySetIndentLevel(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'setIndentLevel' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    return { ok: false, error: 'Region not found' }
  }

  const tag = target.prop('tagName')?.toLowerCase()
  const cls = (target.attr('class') ?? '').split(/\s+/)
  const isTodo = tag === 'div' && cls.includes('todo')
  if (tag !== 'li' && !isTodo) {
    // Not indentable — no-op so callers don't surface an error toast.
    return ok({ newHtml: shellHtml, shellChanged: false })
  }

  const current = parseInt(target.attr('data-indent') ?? '0', 10) || 0
  const next = Math.max(0, Math.min(MAX_INDENT, Math.trunc(op.level)))
  if (next === current) return ok({ newHtml: shellHtml, shellChanged: false })
  if (next === 0) target.removeAttr('data-indent')
  else target.attr('data-indent', String(next))

  return ok({ newHtml: $.html(), shellChanged: true })
}

function applyDelete(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'delete' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const target = $(`[data-editable-region="${op.regionKey}"]`).first()
  if (target.length === 0) {
    // Shell drift — still drop the row; the next refetch reconciles.
    return ok({
      newHtml: shellHtml,
      shellChanged: false,
      deleteRegionKeys: [op.regionKey],
    })
  }

  const parent = target.parent()
  target.remove()
  if (
    parent.length > 0 &&
    parent.is('ul, ol') &&
    parent.children('li').length === 0
  ) {
    parent.remove()
  }
  // Old table shells could have their {{region-key}} text foster-parented
  // immediately outside the table. Remove any matching orphan alongside
  // the region element so deleting a repaired legacy table stays clean.
  const nextHtml = $.html().replaceAll(`{{${op.regionKey}}}`, '')
  return ok({
    newHtml: nextHtml,
    shellChanged: true,
    deleteRegionKeys: [op.regionKey],
  })
}

function applyDeleteMany(
  shellHtml: string,
  op: Extract<StructuralOp, { kind: 'deleteMany' }>,
): MutationResult {
  const $ = cheerio.load(shellHtml, { xml: false })
  const deleteRegionKeys = [...new Set(op.regionKeys)]
  const deleted = new Set(deleteRegionKeys)
  let shellChanged = false

  for (const regionKey of deleteRegionKeys) {
    const target = $(`[data-editable-region="${regionKey}"]`).first()
    if (target.length > 0) {
      const parent = target.parent()
      target.remove()
      shellChanged = true
      const parentTag = parent.prop('tagName')?.toLowerCase()
      if (
        (parentTag === 'ul' || parentTag === 'ol') &&
        parent.children().length === 0
      ) {
        parent.remove()
      }
    }
  }

  let newHtml = shellChanged ? $.html() : shellHtml
  for (const regionKey of deleteRegionKeys) {
    const withoutOrphan = newHtml.replaceAll(`{{${regionKey}}}`, '')
    if (withoutOrphan !== newHtml) shellChanged = true
    newHtml = withoutOrphan
  }

  const updateRegions = Object.fromEntries(
    op.truncateRegions
      .filter(({ regionKey }) => !deleted.has(regionKey))
      .map(({ regionKey, newContent }) => [
        regionKey,
        stripCommentHighlights(newContent),
      ]),
  )

  return ok({
    newHtml,
    shellChanged,
    updateRegions,
    deleteRegionKeys,
  })
}
