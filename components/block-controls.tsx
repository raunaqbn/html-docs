'use client';

import { motion } from 'framer-motion';
import { GripVertical, MessageSquare, MoreVertical, Plus } from 'lucide-react';

interface BlockControlsProps {
  regionKey: string | null;
  bounds: DOMRect | null;
  isActive: boolean;
  onDragStart?: (regionKey: string) => void;
  onMenuOpen?: (regionKey: string) => void;
  onAddBlockBelow?: (regionKey: string) => void;
  onComment?: (regionKey: string) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function BlockControls({
  regionKey,
  bounds,
  isActive,
  onDragStart,
  onMenuOpen,
  onAddBlockBelow,
  onComment,
  onMouseEnter,
  onMouseLeave,
}: BlockControlsProps) {
  if (!regionKey || !bounds) return null;

  const HIT_PAD = 96;
  const GAP = 16;
  const RIGHT_CLUSTER_WIDTH = 56;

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
      {/* Drag Handle */}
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

      {/* Primary action + overflow menu */}
      <motion.div
        className="absolute top-1/2 -translate-y-1/2 flex gap-1 pointer-events-auto"
        style={{ left: HIT_PAD + bounds.width + GAP, width: RIGHT_CLUSTER_WIDTH }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        {isActive ? (
          <button
            type="button"
            className="p-1 rounded hover:bg-accent/10 transition-colors"
            onClick={() => onComment?.(regionKey)}
            aria-label="Add comment"
            title="Add comment"
          >
            <MessageSquare className="size-4 text-muted-foreground" />
          </button>
        ) : (
          <button
            type="button"
            className="p-1 rounded hover:bg-accent/10 transition-colors"
            onClick={() => onAddBlockBelow?.(regionKey)}
            aria-label="Add block below"
            title="Add block below"
          >
            <Plus className="size-4 text-muted-foreground" />
          </button>
        )}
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
