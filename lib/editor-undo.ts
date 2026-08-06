export interface RegionSnapshotRow {
  region_key: string
  content: string
}

export interface RegionInputActivity {
  regionKey: string
  content: string
  inputType: string
}

/**
 * Build a structural-undo snapshot from React state plus the viewer's live,
 * not-yet-acknowledged edits. The pending map is authoritative because the
 * save queue intentionally updates React only after persistence succeeds.
 */
export function buildRegionSnapshot(
  regions: readonly RegionSnapshotRow[],
  pending: Readonly<Record<string, string>>,
  overrides: Readonly<Record<string, string>> = {},
): RegionSnapshotRow[] {
  return regions.map((region) => ({
    region_key: region.region_key,
    content:
      overrides[region.region_key] ??
      pending[region.region_key] ??
      region.content,
  }))
}

/** Browsers serialize an empty contenteditable as either "" or one/more
 * placeholder wrappers such as `<br>` / `<div><br></div>`. Treat those as
 * the same undo state so exhausted native history can hand off to the
 * structural stack. */
function normalizeUndoComparableHtml(html: string): string {
  const visibleResidue = html
    .replace(/<br\s*\/?\s*>/gi, '')
    .replace(/<\/?(?:div|p|span)(?:\s[^>]*)?>/gi, '')
    .replace(/&nbsp;|&#160;|\u00a0|\u200b/gi, '')
    .trim()
  return visibleResidue === '' ? '' : html
}

/**
 * Track whether native browser history still has character edits newer than
 * the latest structural boundary. Once historyUndo returns a region to its
 * original content, structural undo can safely take over on the next Cmd+Z.
 */
export function updateCharacterUndoTracking(
  baselines: Map<string, string>,
  activeRegions: Set<string>,
  activity: RegionInputActivity,
  persistedContent: string,
): boolean {
  if (!baselines.has(activity.regionKey)) {
    baselines.set(activity.regionKey, persistedContent)
  }

  if (
    normalizeUndoComparableHtml(activity.content) ===
    normalizeUndoComparableHtml(baselines.get(activity.regionKey) ?? '')
  ) {
    activeRegions.delete(activity.regionKey)
  } else {
    activeRegions.add(activity.regionKey)
  }

  return activeRegions.size > 0
}
