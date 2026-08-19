'use client'

/**
 * Serialized front door for the structural document mutations.
 *
 * Import these instead of reaching into `@/lib/actions/documents` directly for
 * anything that rewrites the shell. Each one is the same server action, wrapped
 * so that only one structural mutation per document is ever in flight — see
 * `./structural-queue` for why that matters (short version: overlapping
 * mutations make the server reject one of them, and the client's failure path
 * discards the user's text).
 *
 * Non-structural actions (region content saves, fetches, titles) are
 * deliberately absent — they don't contend on the shell and must not be
 * serialized behind it.
 */

import {
  commitExitCodeOnEnter as rawCommitExitCodeOnEnter,
  commitMarkdownTransform as rawCommitMarkdownTransform,
  commitMergeRegionWithPrevious as rawCommitMergeRegionWithPrevious,
  commitMultiRegionDelete as rawCommitMultiRegionDelete,
  commitSlashInsertAfter as rawCommitSlashInsertAfter,
  commitSplitRegion as rawCommitSplitRegion,
  convertRegionType as rawConvertRegionType,
  deleteRegion as rawDeleteRegion,
  duplicateRegion as rawDuplicateRegion,
  insertBlockAfter as rawInsertBlockAfter,
  insertEmptyRegion as rawInsertEmptyRegion,
  moveRegionToSibling as rawMoveRegionToSibling,
  setRegionIndentLevel as rawSetRegionIndentLevel,
  setRegionStyle as rawSetRegionStyle,
  splitRegion as rawSplitRegion,
  updateHtmlBlock as rawUpdateHtmlBlock,
  upgradeRegionToDivWrapper as rawUpgradeRegionToDivWrapper,
} from './documents'
import { serialized } from './structural-queue'

export const commitExitCodeOnEnter = serialized(rawCommitExitCodeOnEnter)
export const commitMarkdownTransform = serialized(rawCommitMarkdownTransform)
export const commitMergeRegionWithPrevious = serialized(
  rawCommitMergeRegionWithPrevious,
)
export const commitMultiRegionDelete = serialized(rawCommitMultiRegionDelete)
export const commitSlashInsertAfter = serialized(rawCommitSlashInsertAfter)
export const commitSplitRegion = serialized(rawCommitSplitRegion)
export const convertRegionType = serialized(rawConvertRegionType)
export const deleteRegion = serialized(rawDeleteRegion)
export const duplicateRegion = serialized(rawDuplicateRegion)
export const insertBlockAfter = serialized(rawInsertBlockAfter)
export const insertEmptyRegion = serialized(rawInsertEmptyRegion)
export const moveRegionToSibling = serialized(rawMoveRegionToSibling)
export const setRegionIndentLevel = serialized(rawSetRegionIndentLevel)
export const setRegionStyle = serialized(rawSetRegionStyle)
export const splitRegion = serialized(rawSplitRegion)
export const updateHtmlBlock = serialized(rawUpdateHtmlBlock)
export const upgradeRegionToDivWrapper = serialized(
  rawUpgradeRegionToDivWrapper,
)
