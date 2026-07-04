// Canvas flavor for blank documents. 'notion' is the original cream
// block canvas; 'gdoc' is the Google-Docs-style white paper sheet. The
// flavor is stored as data-canvas="gdoc" on the doc's <article> shell
// (absence = notion) — no DB column; see GDOC_CANVAS_OVERRIDES in
// packages/editor/src/blocks/blank-doc-styles.ts.

export type CanvasStyle = 'notion' | 'gdoc'

export const CANVAS_STYLE_STORAGE_KEY = 'html-docs:last-canvas-style'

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
