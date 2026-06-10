'use client';

import { motion } from 'framer-motion';
import { ArrowUp, ArrowDown, GripVertical, MoreVertical } from 'lucide-react';

interface BlockControlsProps {
  regionKey: string | null;
  bounds: DOMRect | null;
  isActive: boolean;
  // Pointer-down on the grip starts a drag (a plain click without dragging
  // falls back to opening the menu — handled by the drag hook's onClick).
  onGripPointerDown?: (regionKey: string, e: React.PointerEvent) => void;
  onMoveUp?: (regionKey: string) => void;
  onMoveDown?: (regionKey: string) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMenuOpen?: (regionKey: string) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function BlockControls({
  regionKey,
  bounds,
  isActive,
  onGripPointerDown,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  onMenuOpen,
  onMouseEnter,
  onMouseLeave,
}: BlockControlsProps) {
  if (!regionKey || !bounds) return null;

  const HIT_PAD = 96;
  const GAP = 16;
  // Right cluster holds: move-up, move-down, overflow (⋮).
  const RIGHT_CLUSTER_WIDTH = 92;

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
      {/* Drag Handle — pointer-down begins a drag-to-reorder; a click without
          movement opens the block menu (see useBlockDrag). */}
      <motion.button
        type="button"
        className="absolute top-1/2 -translate-y-1/2 p-1 rounded hover:bg-accent/10 cursor-grab active:cursor-grabbing pointer-events-auto touch-none"
        style={{ left: HIT_PAD - GAP - 24 }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onPointerDown={(e) => onGripPointerDown?.(regionKey, e)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Drag to reorder block (or click for options)"
        title="Drag to reorder"
      >
        <GripVertical className="size-4 text-muted-foreground" />
      </motion.button>

      {/* Right cluster: move up / move down / overflow menu */}
      <motion.div
        className="absolute top-1/2 -translate-y-1/2 flex gap-1 pointer-events-auto"
        style={{ left: HIT_PAD + bounds.width + GAP, width: RIGHT_CLUSTER_WIDTH }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        <button
          type="button"
          className="p-1 rounded hover:bg-accent/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          onClick={() => onMoveUp?.(regionKey)}
          disabled={!canMoveUp}
          aria-label="Move block up"
          title="Move up"
        >
          <ArrowUp className="size-4 text-muted-foreground" />
        </button>
        <button
          type="button"
          className="p-1 rounded hover:bg-accent/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          onClick={() => onMoveDown?.(regionKey)}
          disabled={!canMoveDown}
          aria-label="Move block down"
          title="Move down"
        >
          <ArrowDown className="size-4 text-muted-foreground" />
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
