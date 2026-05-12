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
}: BlockControlsProps) {
  // Don't render if no block is hovered/active
  if (!regionKey || !bounds) return null;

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
        left: bounds.left + window.scrollX,
        width: bounds.width,
        height: bounds.height,
        zIndex: 10,
      }}
    >
      {/* Drag Handle - Left Side */}
      <motion.button
        type="button"
        className="absolute left-[-24px] top-1/2 -translate-y-1/2 p-1 rounded hover:bg-accent/10 cursor-grab active:cursor-grabbing pointer-events-auto"
        onClick={() => onDragStart?.(regionKey)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Drag to reorder block"
      >
        <GripVertical className="size-4 text-muted-foreground" />
      </motion.button>

      {/* Action Menu - Right Side */}
      <motion.div
        className="absolute right-[-40px] top-1/2 -translate-y-1/2 flex gap-1 pointer-events-auto"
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
