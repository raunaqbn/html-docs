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
  // +/⋮ buttons doesn't fall into a dead zone. The drag handle sits to
  // the LEFT of the block; +/⋮ sit to the RIGHT — both with a clear gap
  // so they don't visually overlap the block's border. HIT_PAD is a
  // continuous bridge zone on each side that catches mouseenter/leave
  // while the cursor is in flight.
  const HIT_PAD = 96;
  // Visual gap (px) between block edge and the controls. Large enough
  // that the buttons don't touch the block's outline.
  const GAP = 16;
  // Visual width of the right-side button cluster (+ and ⋮ at p-1 + size-4).
  const RIGHT_CLUSTER_WIDTH = 56;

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
      {/* Drag Handle — sits LEFT of the block with GAP px of breathing
          room. Wrapper left edge = bounds.left - HIT_PAD; block left edge
          starts at HIT_PAD inside the wrapper. Place the handle so its
          right edge is at HIT_PAD - GAP (i.e. GAP px before the block). */}
      <motion.button
        type="button"
        className="absolute top-1/2 -translate-y-1/2 p-1 rounded hover:bg-accent/10 cursor-grab active:cursor-grabbing pointer-events-auto"
        style={{ left: HIT_PAD - GAP - 24 }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={() => onDragStart?.(regionKey)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Drag to reorder block"
      >
        <GripVertical className="size-4 text-muted-foreground" />
      </motion.button>

      {/* + and ⋮ — sit RIGHT of the block with GAP px of breathing room.
          Block right edge in wrapper space = HIT_PAD + bounds.width.
          Place the cluster's left edge at that + GAP. */}
      <motion.div
        className="absolute top-1/2 -translate-y-1/2 flex gap-1 pointer-events-auto"
        style={{ left: HIT_PAD + bounds.width + GAP, width: RIGHT_CLUSTER_WIDTH }}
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
