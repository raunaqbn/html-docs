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
 * This is the simplest reliable way to bridge the shadow-DOM/light-DOM
 * boundary the hover state crosses.
 */
const HOVER_CLEAR_DELAY_MS = 200;

export function useBlockHover(
  shadowRootRef: React.RefObject<ShadowRoot | null>,
): UseBlockHoverReturn {
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [hoveredBounds, setHoveredBounds] = useState<DOMRect | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedRef = useRef(false);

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

  return { hoveredRegion, hoveredBounds, pinHover, unpinHover };
}
