import { useState, useEffect } from 'react';

interface UseBlockHoverReturn {
  hoveredRegion: string | null;
  hoveredBounds: DOMRect | null;
}

/**
 * Track which block (editable region) is being hovered over in the Shadow DOM.
 * Returns the region key and its bounding rectangle for positioning hover controls.
 */
export function useBlockHover(
  shadowRootRef: React.RefObject<ShadowRoot | null>
): UseBlockHoverReturn {
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [hoveredBounds, setHoveredBounds] = useState<DOMRect | null>(null);

  useEffect(() => {
    const shadowRoot = shadowRootRef.current;
    if (!shadowRoot) return;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const regionKey = target.getAttribute?.('data-editable-region');

      if (regionKey && regionKey !== hoveredRegion) {
        setHoveredRegion(regionKey);
        setHoveredBounds(target.getBoundingClientRect());
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const relatedTarget = e.relatedTarget as Node | null;

      // Only clear hover state if mouse left the Shadow DOM entirely
      if (!relatedTarget || !shadowRoot.contains(relatedTarget)) {
        setHoveredRegion(null);
        setHoveredBounds(null);
      }
    };

    // Attach event listeners to Shadow DOM
    shadowRoot.addEventListener('mouseover', handleMouseOver as EventListener);
    shadowRoot.addEventListener('mouseout', handleMouseOut as EventListener);

    return () => {
      shadowRoot.removeEventListener('mouseover', handleMouseOver as EventListener);
      shadowRoot.removeEventListener('mouseout', handleMouseOut as EventListener);
    };
  }, [shadowRootRef, hoveredRegion]);

  return { hoveredRegion, hoveredBounds };
}
