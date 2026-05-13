'use client';

import { motion } from 'framer-motion';
import { GripVertical, Plus, MoreVertical } from 'lucide-react';

interface BlockControlsProps {
  regionKey: string | null;
  bounds: DOMRect | null;
  isActive: boolean;
  onDragStart?: (regionKey: string) => void;
  onMenuOpen?: (regionKey: string) => void;
  onAddBlockBelow?: (regionKey: string) => void;
  /**
   * Tell the parent's hover tracker that the cursor is now inside the
   * controls overlay so it doesn't clear hover state. Without these,
   * the controls vanish the instant the user reaches for them: the
   * shadow-root mouseout fires when the cursor leaves the region, the
   * tracker treats it as "no hover", and BlockControls unmount.
   */
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/**
 * Block controls that appear on hover/focus for each editable region.
 * Rendered outside Shadow DOM as an overlay with absolute positioning.
 */
export function BlockControls({
  regionKey,
  bounds,
  isActive,
  onDragStart,
  onMenuOpen,
  onAddBlockBelow,
  onMouseEnter,
  onMouseLeave,
}: BlockControlsProps) {
  // Don't render if no block is hovered/active
  if (!regionKey || !bounds) return null;

  // Extend the hit area so cursor traversal between region edge and the
  // +/⋮ buttons doesn't fall into a dead zone. The visible buttons are
  // at left:-24px and right:-40px relative to the wrapper, so a wrapper
  // that's 48px wider on each side gives the cursor a continuous bridge.
  const HIT_PAD = 48;

  // Wrapper stays pointer-events:none so the editable region behind it
  // still receives clicks/typing through the controls' hit zone. The
  // BUTTONS inside opt back into pointer-events via their own classes,
  // and we also opt in two thin "hover bridges" left + right of the
  // region so mouseenter/leave fire continuously while the cursor is
  // traveling between the region edge and the +/⋮ buttons.
  return (
    <motion.div
      key={`block-controls-${regionKey}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed pointer-events-none"
      style={{
        top: bounds.top + window.scrollY,
        left: bounds.left + window.scrollX - HIT_PAD,
        width: bounds.width + HIT_PAD * 2,
        height: bounds.height,
        zIndex: 10,
      }}
    >
      {/* Invisible left + right bridge zones. pointer-events:auto so they
          catch mouseenter/leave; transparent so they're invisible. They
          DO intercept clicks in those side bands, but those bands sit
          outside the editable region anyway, so that's a no-op. */}
      <div
        className="absolute top-0 bottom-0 left-0 pointer-events-auto"
        style={{ width: HIT_PAD }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      />
      <div
        className="absolute top-0 bottom-0 right-0 pointer-events-auto"
        style={{ width: HIT_PAD }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      />
      {/* Drag Handle - Left Side. Positioned 24px LEFT of the original
          block edge, which is HIT_PAD-24px from the padded wrapper's
          left edge. */}
      <motion.button
        type="button"
        className="absolute top-1/2 -translate-y-1/2 p-1 rounded hover:bg-accent/10 cursor-grab active:cursor-grabbing pointer-events-auto"
        style={{ left: HIT_PAD - 24 }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={() => onDragStart?.(regionKey)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Drag to reorder block"
      >
        <GripVertical className="size-4 text-muted-foreground" />
      </motion.button>

      {/* Action Menu - Right Side. Positioned starting 8px from the
          padded wrapper's right edge (which is HIT_PAD-40 from the
          original block's right edge) so the buttons sit ~8px past
          the block's right boundary. */}
      <motion.div
        className="absolute top-1/2 -translate-y-1/2 flex gap-1 pointer-events-auto"
        style={{ right: HIT_PAD - 40 }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        <button
          type="button"
          className="p-1 rounded hover:bg-accent/10 transition-colors"
          onClick={() => onAddBlockBelow?.(regionKey)}
          aria-label="Add block below"
          title="Add block below"
        >
          <Plus className="size-4 text-muted-foreground" />
        </button>
        <button
          type="button"
          className="p-1 rounded hover:bg-accent/10 transition-colors"
          onClick={() => onMenuOpen?.(regionKey)}
          aria-label="Open block menu"
          title="More options"
        >
          <MoreVertical className="size-4 text-muted-foreground" />
        </button>
      </motion.div>
    </motion.div>
  );
}
