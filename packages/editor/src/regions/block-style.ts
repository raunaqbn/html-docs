import * as cheerio from 'cheerio'
import type { RegionSetBlockStyle } from './types'

const SAFE_COLOR = /^#[0-9a-f]{6}$/i
const SAFE_LINE_HEIGHTS = new Set(['1', '1.15', '1.5', '2'])
const SAFE_TEXT_ALIGNS = new Set(['left', 'center', 'right', 'justify'])

export class RegionBlockStyleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RegionBlockStyleError'
  }
}

export function regionBlockStylePatch(
  style: RegionSetBlockStyle['style'],
): Record<string, string | null> {
  const patch: Record<string, string | null> = {}
  if (style.textAlign !== undefined) {
    if (
      style.textAlign !== null &&
      !SAFE_TEXT_ALIGNS.has(style.textAlign)
    ) {
      throw new RegionBlockStyleError('Invalid block text alignment.')
    }
    patch['text-align'] = style.textAlign
  }
  if (style.indentPx !== undefined) {
    if (
      style.indentPx !== null &&
      (!Number.isInteger(style.indentPx) ||
        style.indentPx < 0 ||
        style.indentPx > 400)
    ) {
      throw new RegionBlockStyleError(
        'Block indentation must be an integer from 0px to 400px.',
      )
    }
    patch['margin-left'] =
      style.indentPx === null || style.indentPx === 0
        ? null
        : `${style.indentPx}px`
  }
  if (style.lineHeight !== undefined) {
    if (
      style.lineHeight !== null &&
      !SAFE_LINE_HEIGHTS.has(style.lineHeight)
    ) {
      throw new RegionBlockStyleError('Invalid block line height.')
    }
    patch['line-height'] = style.lineHeight
  }
  for (const [inputKey, cssKey] of [
    ['color', 'color'],
    ['backgroundColor', 'background-color'],
  ] as const) {
    const value = style[inputKey]
    if (value === undefined) continue
    if (value !== null && !SAFE_COLOR.test(value)) {
      throw new RegionBlockStyleError(`Invalid block ${cssKey}.`)
    }
    patch[cssKey] = value?.toLowerCase() ?? null
  }
  if (!Object.keys(patch).length) {
    throw new RegionBlockStyleError(
      'A block style command requires at least one supported property.',
    )
  }
  return patch
}

/**
 * Apply the same persisted wrapper styles as the human region toolbar.
 * Region content remains untouched; only the matching shell element changes.
 */
export function applyRegionBlockStyle(
  shellHtml: string,
  command: RegionSetBlockStyle,
): string {
  const patch = regionBlockStylePatch(command.style)
  const $ = cheerio.load(shellHtml, undefined, false)
  const element = $('[data-editable-region]')
    .filter(
      (_, node) =>
        $(node).attr('data-editable-region') === command.regionKey,
    )
    .first()
  if (!element.length) {
    throw new RegionBlockStyleError(
      `Block "${command.regionKey}" no longer exists.`,
    )
  }

  const declarations = new Map<string, string>()
  for (const declaration of (element.attr('style') || '').split(';')) {
    const separator = declaration.indexOf(':')
    if (separator <= 0) continue
    declarations.set(
      declaration.slice(0, separator).trim().toLowerCase(),
      declaration.slice(separator + 1).trim(),
    )
  }
  for (const [property, value] of Object.entries(patch)) {
    if (value === null) declarations.delete(property)
    else declarations.set(property, value)
  }

  const serialized = Array.from(declarations)
    .map(([property, value]) => `${property}: ${value}`)
    .join('; ')
  if (serialized) element.attr('style', serialized)
  else element.removeAttr('style')
  return $.html()
}
