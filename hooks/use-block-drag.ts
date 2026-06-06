"use client"

import { useCallback, useRef } from "react"

interface UseBlockDragProps {
  shadowRootRef: React.RefObject<ShadowRoot | null>
  enabled: boolean
  // Commit a reorder: move `sourceKey` to sit before/after `targetKey`.
  onMove: (sourceKey: string, targetKey: string, position: "before" | "after") => void
  // Fired when the grip is pressed but NOT dragged (a plain click) — so the
  // handle still opens the block menu, preserving the old affordance.
  onClick?: (regionKey: string) => void
}

// Pointer must travel this far before we treat the gesture as a drag rather
// than a click. Keeps a quick tap on the grip = open-menu.
const DRAG_THRESHOLD_PX = 5
const ACCENT = "var(--accent, #6366f1)"

/**
 * Hand-rolled pointer drag for reordering blocks WITHIN a section.
 *
 * Blocks live inside the editor's shadow DOM while the grip handle lives in
 * the light DOM, so HTML5 drag-and-drop (and most DnD libraries) don't cross
 * the boundary cleanly. Pointer events + getBoundingClientRect work across
 * it, so we hit-test the source's sibling regions manually and draw the drop
 * indicator / drag ghost as imperative body overlays (no React re-render
 * churn during pointermove).
 *
 * Scope: only siblings sharing the source's parent are reorder targets — the
 * same set moveRegion/moveRegionToSibling operate on. Cross-section drops are
 * intentionally not offered.
 */
export function useBlockDrag({ shadowRootRef, enabled, onMove, onClick }: UseBlockDragProps) {
  const draggingRef = useRef(false)

  const startGrip = useCallback(
    (regionKey: string, e: React.PointerEvent) => {
      if (!enabled) return
      const root = shadowRootRef.current
      if (!root) return
      const sourceEl = root.querySelector(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      ) as HTMLElement | null
      const parent = sourceEl?.parentElement
      if (!sourceEl || !parent) return

      // Reorderable set = sibling regions under the same parent, in order.
      const siblings = Array.from(parent.children).filter((c) =>
        c.hasAttribute("data-editable-region"),
      ) as HTMLElement[]
      const sourceIndex = siblings.indexOf(sourceEl)
      const others = siblings.filter((el) => el !== sourceEl)

      const startX = e.clientX
      const startY = e.clientY
      let dragging = false
      let drop: { targetKey: string; position: "before" | "after" } | null = null
      let indicator: HTMLDivElement | null = null
      let ghost: HTMLDivElement | null = null

      // Don't let the grip start a text selection / native image drag.
      e.preventDefault()

      function ensureOverlays() {
        if (!indicator) {
          indicator = window.document.createElement("div")
          indicator.style.cssText = `position:fixed;height:3px;border-radius:2px;background:${ACCENT};box-shadow:0 0 0 1px rgba(255,255,255,0.6);z-index:60;pointer-events:none;transition:top 60ms ease,left 60ms ease,width 60ms ease;`
          window.document.body.appendChild(indicator)
        }
        if (!ghost) {
          ghost = window.document.createElement("div")
          ghost.textContent = "Moving block"
          ghost.style.cssText = `position:fixed;top:0;left:0;z-index:61;pointer-events:none;padding:4px 10px;border-radius:9999px;background:${ACCENT};color:#fff;font:500 12px/1.2 ui-sans-serif,system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,0.25);white-space:nowrap;`
          window.document.body.appendChild(ghost)
        }
      }

      function positionIndicator(boundaryEl: HTMLElement, edge: "top" | "bottom") {
        if (!indicator) return
        const r = boundaryEl.getBoundingClientRect()
        indicator.style.display = "block"
        indicator.style.top = `${(edge === "top" ? r.top : r.bottom) - 1.5}px`
        indicator.style.left = `${r.left}px`
        indicator.style.width = `${r.width}px`
      }

      // Where would the source land given the pointer's Y? Returns null when
      // that's the source's current slot (a no-op drop).
      function computeDrop(pointerY: number) {
        let insertIdx = others.length
        for (let i = 0; i < others.length; i++) {
          const r = others[i].getBoundingClientRect()
          if (pointerY < r.top + r.height / 2) {
            insertIdx = i
            break
          }
        }
        if (insertIdx === sourceIndex) return null // back to original position
        if (insertIdx < others.length) {
          const boundaryEl = others[insertIdx]
          const key = boundaryEl.getAttribute("data-editable-region")
          if (!key) return null
          return { targetKey: key, position: "before" as const, boundaryEl, edge: "top" as const }
        }
        const boundaryEl = others[others.length - 1]
        const key = boundaryEl?.getAttribute("data-editable-region")
        if (!boundaryEl || !key) return null
        return { targetKey: key, position: "after" as const, boundaryEl, edge: "bottom" as const }
      }

      function teardown() {
        window.removeEventListener("pointermove", onPointerMove)
        window.removeEventListener("pointerup", onPointerUp)
        window.removeEventListener("keydown", onKeyDown)
        indicator?.remove()
        ghost?.remove()
        indicator = null
        ghost = null
        sourceEl!.style.opacity = ""
        window.document.body.style.userSelect = ""
        draggingRef.current = false
      }

      function onPointerMove(ev: PointerEvent) {
        if (!dragging) {
          if (
            Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) <
            DRAG_THRESHOLD_PX
          ) {
            return
          }
          dragging = true
          draggingRef.current = true
          ensureOverlays()
          sourceEl!.style.opacity = "0.4"
          window.document.body.style.userSelect = "none"
        }
        if (ghost) {
          ghost.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 14}px)`
        }
        const d = computeDrop(ev.clientY)
        if (d) {
          drop = { targetKey: d.targetKey, position: d.position }
          positionIndicator(d.boundaryEl, d.edge)
        } else {
          drop = null
          if (indicator) indicator.style.display = "none"
        }
      }

      function onPointerUp() {
        const wasDragging = dragging
        const finalDrop = drop
        teardown()
        if (!wasDragging) {
          onClick?.(regionKey)
          return
        }
        if (finalDrop) onMove(regionKey, finalDrop.targetKey, finalDrop.position)
      }

      function onKeyDown(ev: KeyboardEvent) {
        if (ev.key === "Escape") {
          drop = null
          teardown()
        }
      }

      window.addEventListener("pointermove", onPointerMove)
      window.addEventListener("pointerup", onPointerUp)
      window.addEventListener("keydown", onKeyDown)
    },
    [enabled, shadowRootRef, onMove, onClick],
  )

  return { startGrip }
}
