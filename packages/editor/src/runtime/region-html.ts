const REGION_PLACEHOLDER = /\{\{(region-[a-z0-9]+)\}\}/gi
const TABLE_REGION =
  /<table\b([^>]*\bdata-editable-region\s*=\s*(["'])(region-[a-z0-9]+)\2[^>]*)>[\s\S]*?<\/table\s*>/gi

/**
 * Reconstruct a document shell with its editable-region content.
 *
 * Table regions need special handling. A raw {{region-key}} text node is not
 * valid directly inside <table>, so HTML parsers move it outside the table.
 * Injecting the region content through the table wrapper avoids that foster
 * parenting and also repairs shells created by the old broken representation.
 */
export function reconstructRegionHtml(
  html: string,
  regions: Record<string, string>,
  pendingEdits: Record<string, string> = {},
  onOrphanPlaceholder?: (regionKey: string) => void,
): string {
  const tableRegionKeys = new Set<string>()

  const resolveRegion = (key: string): string => {
    if (key in pendingEdits) return pendingEdits[key]
    if (key in regions) return regions[key]
    onOrphanPlaceholder?.(key)
    return ''
  }

  const withTables = html.replace(
    TABLE_REGION,
    (_match, attributes: string, _quote: string, key: string) => {
      tableRegionKeys.add(key.toLowerCase())
      return `<table${attributes}>${resolveRegion(key)}</table>`
    },
  )

  return withTables.replace(REGION_PLACEHOLDER, (_match, key: string) => {
    // Old table shells may have had this placeholder foster-parented before
    // the now-empty table. The table replacement above already restored its
    // content, so remove the stray copy.
    if (tableRegionKeys.has(key.toLowerCase())) return ''
    return resolveRegion(key)
  })
}
