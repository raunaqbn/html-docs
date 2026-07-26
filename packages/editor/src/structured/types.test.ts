import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_STRUCTURED_THEME,
  LEGACY_STRUCTURED_PAGE_WIDTH,
  normalizeStructuredTheme,
  STANDARD_STRUCTURED_PAGE_WIDTH,
  STRUCTURED_PAGE_WIDTH,
} from './types'

test('uses a roomier Google Docs-style page for new structured documents', () => {
  assert.equal(DEFAULT_STRUCTURED_THEME.contentWidth, 960)
  assert.equal(STRUCTURED_PAGE_WIDTH, 960)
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
  assert.equal(normalizeStructuredTheme({ contentWidth: 1040 }).contentWidth, 1040)
})
