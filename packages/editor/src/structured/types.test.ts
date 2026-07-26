import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_STRUCTURED_THEME,
  LEGACY_STRUCTURED_PAGE_WIDTH,
  normalizeStructuredTheme,
  STRUCTURED_PAGE_WIDTH,
} from './types'

test('uses a Google Docs-sized page for new structured documents', () => {
  assert.equal(DEFAULT_STRUCTURED_THEME.contentWidth, 816)
  assert.equal(STRUCTURED_PAGE_WIDTH, 816)
})

test('widens the legacy pilot page without overriding wider custom layouts', () => {
  assert.equal(
    normalizeStructuredTheme({
      contentWidth: LEGACY_STRUCTURED_PAGE_WIDTH,
    }).contentWidth,
    STRUCTURED_PAGE_WIDTH,
  )
  assert.equal(normalizeStructuredTheme({ contentWidth: 1040 }).contentWidth, 1040)
})
