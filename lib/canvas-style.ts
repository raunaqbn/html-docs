// Canvas flavor for blank documents. 'notion' is the original regions-based
// cream block canvas; 'gdoc' opts into the structured Google-Docs-style
// editor when structured creation is enabled. The legacy fallback still
// stores data-canvas="gdoc" on its <article> shell.

export type CanvasStyle = 'notion' | 'gdoc'

export const CANVAS_STYLE_STORAGE_KEY = 'html-docs:last-canvas-style'

export function blankDocumentEditorEngine(
  style: CanvasStyle,
  structuredCreationEnabled: boolean,
): 'regions' | 'structured' {
  return style === 'gdoc' && structuredCreationEnabled
    ? 'structured'
    : 'regions'
}

/** Last canvas style the user picked; defaults to 'notion'. */
export function getLastCanvasStyle(): CanvasStyle {
  if (typeof window === 'undefined') return 'notion'
  try {
    return window.localStorage.getItem(CANVAS_STYLE_STORAGE_KEY) === 'gdoc'
      ? 'gdoc'
      : 'notion'
  } catch {
    return 'notion'
  }
}

export function setLastCanvasStyle(style: CanvasStyle): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CANVAS_STYLE_STORAGE_KEY, style)
  } catch {
    // Storage unavailable (private mode etc.) — remembering is best-effort.
  }
}
