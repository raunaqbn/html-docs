import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_STRUCTURED_THEME,
  LEGACY_STRUCTURED_PAGE_WIDTH,
  normalizeStructuredTheme,
  PREVIOUS_STRUCTURED_PAGE_WIDTH,
  STANDARD_STRUCTURED_PAGE_WIDTH,
  STRUCTURED_PAGE_WIDTH,
} from './types'

test('uses a roomier Google Docs-style page for new structured documents', () => {
  assert.equal(DEFAULT_STRUCTURED_THEME.contentWidth, 1080)
  assert.equal(STRUCTURED_PAGE_WIDTH, 1080)
  assert.equal(DEFAULT_STRUCTURED_THEME.pageMode, 'paged')
})

test('widens the pilot page defaults without overriding wider custom layouts', () => {
  assert.equal(
    normalizeStructuredTheme({
      contentWidth: LEGACY_STRUCTURED_PAGE_WIDTH,
    }).contentWidth,
    STRUCTURED_PAGE_WIDTH,
  )
  assert.equal(
    normalizeStructuredTheme({
      contentWidth: STANDARD_STRUCTURED_PAGE_WIDTH,
    }).contentWidth,
    STRUCTURED_PAGE_WIDTH,
  )
  assert.equal(
    normalizeStructuredTheme({
      contentWidth: PREVIOUS_STRUCTURED_PAGE_WIDTH,
    }).contentWidth,
    STRUCTURED_PAGE_WIDTH,
  )
  assert.equal(normalizeStructuredTheme({ contentWidth: 1240 }).contentWidth, 1240)
})

test('normalizes page format while preserving an explicit pageless choice', () => {
  assert.equal(normalizeStructuredTheme({}).pageMode, 'paged')
  assert.equal(normalizeStructuredTheme({ pageMode: 'pageless' }).pageMode, 'pageless')
})
