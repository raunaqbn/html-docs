import { useCallback, useEffect, useRef, useState } from 'react';

interface UseBlockHoverReturn {
  hoveredRegion: string | null;
  hoveredBounds: DOMRect | null;
  /**
   * Pin the hover state alive (cancel any pending clear). Called by the
   * BlockControls overlay when the cursor enters it — the controls live
   * in the light DOM, so without this the shadow-root mouseout would
   * clear the state mid-traversal and the controls would vanish exactly
   * as the user reached for them.
   */
  pinHover: () => void;
  /**
   * Release the hover lock. Called when the cursor leaves the controls.
   * Schedules a short clear so the user can travel back to the region
   * without losing state, but eventually clears if they don't return.
   */
  unpinHover: () => void;
}

/**
 * Track which block (editable region) is being hovered over in the Shadow DOM.
 * Returns the region key and its bounding rectangle for positioning hover controls.
 *
 * Hover-survival behavior:
 * - mouseover on a region → set state immediately
 * - mouseout to outside the shadow root → schedule a clear in 200ms
 * - if the cursor enters the BlockControls overlay (via pinHover) inside
 *   that window → cancel the clear, keep state alive
 * - cursor leaves the controls (unpinHover) → re-schedule the clear
 *
 * Bounds-freshness:
 * - while a region is hovered, observe it with a ResizeObserver and
 *   re-read the bounds whenever it grows / shrinks. Without this, when
 *   the user converts a paragraph to a heading via the ⋮ menu the new
 *   element renders taller but `hoveredBounds` stays at the old paragraph
 *   height for several seconds, leaving the +/⋮ overlay marooned at the
 *   wrong vertical position. We also re-read on scroll so the controls
 *   stay glued to the block when the user scrolls inside the editor.
 */
const HOVER_CLEAR_DELAY_MS = 200;

export function useBlockHover(
  shadowRootRef: React.RefObject<ShadowRoot | null>,
): UseBlockHoverReturn {
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [hoveredBounds, setHoveredBounds] = useState<DOMRect | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedRef = useRef(false);
  const hoveredElementRef = useRef<HTMLElement | null>(null);

  const cancelClear = useCallback(() => {
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
  }, []);

  const scheduleClear = useCallback(() => {
    if (pinnedRef.current) return;
    cancelClear();
    clearTimerRef.current = setTimeout(() => {
      if (pinnedRef.current) return;
      setHoveredRegion(null);
      setHoveredBounds(null);
      hoveredElementRef.current = null;
    }, HOVER_CLEAR_DELAY_MS);
  }, [cancelClear]);

  const pinHover = useCallback(() => {
    pinnedRef.current = true;
    cancelClear();
  }, [cancelClear]);

  const unpinHover = useCallback(() => {
    pinnedRef.current = false;
    scheduleClear();
  }, [scheduleClear]);

  useEffect(() => {
    const shadowRoot = shadowRootRef.current;
    if (!shadowRoot) return;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const regionKey = target.getAttribute?.('data-editable-region');

      if (regionKey && regionKey !== hoveredRegion) {
        cancelClear();
        setHoveredRegion(regionKey);
        setHoveredBounds(target.getBoundingClientRect());
        hoveredElementRef.current = target;
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const relatedTarget = e.relatedTarget as Node | null;

      // Mouse left the shadow root entirely — schedule a clear so the
      // user has time to reach the BlockControls overlay (light DOM)
      // without state vanishing mid-traversal.
      if (!relatedTarget || !shadowRoot.contains(relatedTarget)) {
        scheduleClear();
      }
    };

    shadowRoot.addEventListener('mouseover', handleMouseOver as EventListener);
    shadowRoot.addEventListener('mouseout', handleMouseOut as EventListener);

    return () => {
      shadowRoot.removeEventListener('mouseover', handleMouseOver as EventListener);
      shadowRoot.removeEventListener('mouseout', handleMouseOut as EventListener);
      cancelClear();
    };
  }, [shadowRootRef, hoveredRegion, cancelClear, scheduleClear]);

  // Watch the hovered element for size changes (e.g. user converted
  // paragraph → heading via the ⋮ menu, which makes the block taller).
  // Without this, the +/⋮ overlay stays anchored to the OLD bounds
  // because the parent only re-reads on mouseover. ResizeObserver
  // fires on the next layout pass.
  //
  // Also re-read after the doc HTML rebuilds — the old element may have
  // been replaced wholesale, in which case `hoveredElementRef.current`
  // points at a detached node. Look up by region key to grab the new one.
  useEffect(() => {
    if (!hoveredRegion) return;
    const shadowRoot = shadowRootRef.current;
    if (!shadowRoot) return;

    const lookupAndMeasure = () => {
      // Always re-query — the previously-hovered DOM node may have been
      // replaced when the region was converted (cheerio-rewritten shell
      // arrives, ShadowDomViewer rebuilds the tree).
      const el = shadowRoot.querySelector(
        `[data-editable-region="${CSS.escape(hoveredRegion)}"]`,
      ) as HTMLElement | null;
      if (!el) return;
      hoveredElementRef.current = el;
      const next = el.getBoundingClientRect();
      setHoveredBounds((prev) => {
        if (
          prev &&
          prev.top === next.top &&
          prev.left === next.left &&
          prev.width === next.width &&
          prev.height === next.height
        ) {
          return prev;
        }
        return next;
      });
      return el;
    };

    const el = lookupAndMeasure();
    if (!el) return;

    const ro = new ResizeObserver(() => {
      // Re-read from the latest live element; the observed node may
      // have been swapped in the meantime.
      lookupAndMeasure();
    });
    ro.observe(el);

    // requestAnimationFrame fallback: catches the case where the element
    // was swapped (so ResizeObserver no longer fires for it) but the
    // overlay still needs to sync. Polled briefly after the hover starts.
    //
    // V1 polled for 600ms × 60fps = 36 measurements per hover, which
    // showed up as a steady-state CPU cost while hovering blocks. V2
    // bounds it to ~200ms (12 frames) — enough to catch a block-type
    // conversion's DOM swap (~150ms in the Phase-1-improved path),
    // not long enough to register as background load.
    let frame = 0;
    let alive = true;
    const tickStartedAt = performance.now();
    const tick = () => {
      if (!alive) return;
      lookupAndMeasure();
      if (performance.now() - tickStartedAt < 200) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);

    const onScroll = () => lookupAndMeasure();
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      ro.disconnect();
      alive = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll, { capture: true } as AddEventListenerOptions);
    };
  }, [hoveredRegion, shadowRootRef]);

  return { hoveredRegion, hoveredBounds, pinHover, unpinHover };
}
