'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  canCursorSourceTakeOver,
  createCursorSequence,
  cursorPointForPhase,
  isBusyPhase,
  mapCollapsedRange,
  targetBoxFromRect,
  unionRects,
  visibleRects,
  type CursorBox,
  type DocsmithCursorPhase,
  type DocsmithCursorSource,
} from '@/lib/docsmith-cursor'

/**
 * The one Docsmith collaborator cursor, shared by voice mode and typed chat.
 *
 * This used to live privately inside `docsmith-voice-mode.tsx`. It is hoisted
 * here so typed chat can point at passages too, and so both surfaces contend
 * for a single cursor instead of drawing two.
 *
 * What this deliberately does NOT do: move the OS pointer, dispatch synthetic
 * mouse events, or touch the user's DOM selection or caret. It draws a
 * pointer-events-none overlay and broadcasts its position over presence.
 */

export type DocsmithCursorTarget = {
  element: HTMLElement
  container: HTMLElement
  rects?: DOMRect[]
}

export type DocsmithCursorState = {
  /** Pointer tip, in content space of `container`. */
  x: number
  y: number
  /** Pointer tip, in content space of the shared scroll container (for peers). */
  broadcastX: number
  broadcastY: number
  activity: string
  phase: DocsmithCursorPhase
  source: DocsmithCursorSource
  /** Bumped on every write so overlay ping animations restart. */
  pulse: number
  target: CursorBox
  broadcastTarget: CursorBox
  selectionRects: CursorBox[]
  broadcastSelectionRects: CursorBox[]
}

export type PointRequest = {
  /** Region key (imported HTML) or structured node id. Null = first block. */
  targetKey: string | null
  activity: string
  phase?: DocsmithCursorPhase
  /** Target-local visible-character range to highlight. */
  range?: { from?: number | null; to?: number | null } | null
  /** Override auto-follow for this one move (e.g. never scroll on hover). */
  scrollIntoView?: boolean
}

export type DocsmithCursorController = {
  cursor: DocsmithCursorState | null
  portalTarget: HTMLElement | null
  /** Move the cursor. Resolves false if the source is outranked or no target. */
  point: (source: DocsmithCursorSource, request: PointRequest) => Promise<boolean>
  /** Re-label / re-phase in place, without re-resolving the target. */
  update: (
    source: DocsmithCursorSource,
    activity: string,
    phase: DocsmithCursorPhase,
  ) => void
  /** Hide the cursor, but only if `source` currently owns it. */
  clear: (source: DocsmithCursorSource) => void
  cursorEnabled: boolean
  setCursorEnabled: (enabled: boolean) => void
  followEnabled: boolean
  setFollowEnabled: (enabled: boolean) => void
}

type Options = {
  /**
   * Whether Docsmith is doing anything at all — chat panel open, or a voice
   * session running. The cursor is Docsmith's presence in the document, so it
   * has no business being drawn over the text when Docsmith is closed.
   */
  active: boolean
  editorEngine: 'regions' | 'structured'
  shadowRoot: ShadowRoot | null
  scrollRef: RefObject<HTMLDivElement | null>
  resolveStructuredTarget?: (
    nodeId: string | null,
    range?: { from: number; to: number },
  ) => DocsmithCursorTarget | null
  presenceEnabled: boolean
  presenceSelfId: string
  broadcastAgentCursor?: (
    agentId: string,
    cursor: {
      x: number
      y: number
      activity: string
      phase: DocsmithCursorPhase
      selectionRects?: CursorBox[]
    } | null,
  ) => void
}

const FOLLOW_STORAGE_KEY = 'html-docs:docsmith-follow'
const CURSOR_STORAGE_KEY = 'html-docs:docsmith-cursor'
/** Smooth scrolling has no completion event; this is the settle window. */
const SCROLL_SETTLE_MS = 180
/**
 * How long a finished cursor stays before it dismisses itself.
 *
 * Long enough to see where Docsmith landed, short enough that it is not still
 * sitting on top of a paragraph minutes later while the host writes.
 */
const TERMINAL_DISMISS_MS = 4_000

export function useDocsmithCursor({
  active,
  editorEngine,
  shadowRoot,
  scrollRef,
  resolveStructuredTarget,
  presenceEnabled,
  presenceSelfId,
  broadcastAgentCursor,
}: Options): DocsmithCursorController {
  const [cursor, setCursor] = useState<DocsmithCursorState | null>(null)
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  // The pointer and its document navigation can be disabled together. Like
  // auto-follow, this is a browser comfort preference rather than document
  // state, so remember it across documents and sessions.
  const [cursorEnabled, setCursorEnabledState] = useState(() => {
    if (typeof window === 'undefined') return true
    try {
      return window.localStorage.getItem(CURSOR_STORAGE_KEY) !== '0'
    } catch {
      return true
    }
  })
  // Auto-follow is a comfort setting, so it is remembered per browser rather
  // than per document. It is read during the first client render instead of in
  // an effect: the only thing rendered from it is the settings checkbox, which
  // lives in a portal that is not mounted at hydration time, so there is no
  // server markup to mismatch.
  const [followEnabled, setFollowEnabledState] = useState(() => {
    if (typeof window === 'undefined') return true
    try {
      return window.localStorage.getItem(FOLLOW_STORAGE_KEY) !== '0'
    } catch {
      // Private browsing can block storage; auto-follow just stays on.
      return true
    }
  })

  // Read through refs so `point` stays referentially stable — it is called from
  // effects and event handlers all over the chat panel and voice dock.
  const shadowRootRef = useRef(shadowRoot)
  const resolveStructuredRef = useRef(resolveStructuredTarget)
  const cursorEnabledRef = useRef(cursorEnabled)
  const followRef = useRef(followEnabled)
  const ownerRef = useRef<{
    source: DocsmithCursorSource
    phase: DocsmithCursorPhase
  } | null>(null)
  const sequenceRef = useRef(createCursorSequence())
  /**
   * The target currently being pointed at, kept so the overlay can be
   * re-measured when the document reflows underneath it.
   */
  const lastPointRef = useRef<{
    source: DocsmithCursorSource
    targetKey: string | null
    activity: string
    phase: DocsmithCursorPhase
    range: { from?: number | null; to?: number | null } | null
    /** Reused on re-measure so a drag does not restart the badge animation. */
    pulse: number
  } | null>(null)

  useEffect(() => {
    shadowRootRef.current = shadowRoot
    resolveStructuredRef.current = resolveStructuredTarget
  }, [resolveStructuredTarget, shadowRoot])

  useEffect(() => {
    cursorEnabledRef.current = cursorEnabled
  }, [cursorEnabled])

  useEffect(() => {
    followRef.current = followEnabled
  }, [followEnabled])

  const setFollowEnabled = useCallback((enabled: boolean) => {
    setFollowEnabledState(enabled)
    try {
      window.localStorage.setItem(FOLLOW_STORAGE_KEY, enabled ? '1' : '0')
    } catch {
      // Non-fatal: the preference simply will not survive a reload.
    }
  }, [])

  const agentId = useMemo(() => `docsmith:${presenceSelfId}`, [presenceSelfId])

  const resolveTarget = useCallback(
    (
      targetKey: string | null,
      range?: { from: number; to: number },
    ): DocsmithCursorTarget | null => {
      if (editorEngine === 'structured') {
        const resolved = resolveStructuredRef.current?.(targetKey, range)
        if (resolved) return resolved
      }

      const container = scrollRef.current
      if (!container) return null
      const escaped = targetKey ? CSS.escape(targetKey) : null

      if (editorEngine === 'regions') {
        const element = escaped
          ? shadowRootRef.current?.querySelector<HTMLElement>(
              `[data-editable-region="${escaped}"]`,
            )
          : shadowRootRef.current?.querySelector<HTMLElement>(
              '[data-editable-region]',
            )
        if (!element) return null
        return {
          element,
          container,
          rects: range
            ? visibleRangeRects(element, range.from, range.to)
            : undefined,
        }
      }

      // Structured fallback: the editor handle was not ready, so address the
      // node through its rendered data attributes.
      const element = escaped
        ? container.querySelector<HTMLElement>(
            `[data-id="${escaped}"], [data-node-id="${escaped}"], [data-structured-node-id="${escaped}"]`,
          )
        : container.querySelector<HTMLElement>(
            '[data-id], [data-node-id], [data-structured-node-id]',
          )
      return element ? { element, container } : null
    },
    [editorEngine, scrollRef],
  )

  /**
   * Measure a resolved target and write the cursor state.
   *
   * Split out of `point` so a reflow can replay the measurement without
   * re-running the scroll or restarting the badge animation.
   */
  const commitTarget = useCallback(
    (
      resolved: DocsmithCursorTarget,
      source: DocsmithCursorSource,
      activity: string,
      phase: DocsmithCursorPhase,
      pulse: number,
    ) => {
      const { element, container } = resolved
      const selectionClientRects = visibleRects(resolved.rects ?? [])
      const anchor =
        unionRects(selectionClientRects) ?? element.getBoundingClientRect()

      const containerBounds = container.getBoundingClientRect()
      const containerScroll = {
        left: container.scrollLeft,
        top: container.scrollTop,
      }
      // Peers position cursors against the shared scroll container, which is
      // not always the container the local overlay portals into (the structured
      // editor reports its own canvas). Compute both coordinate spaces.
      const broadcastContainer = scrollRef.current ?? container
      const broadcastBounds = broadcastContainer.getBoundingClientRect()
      const broadcastScroll = {
        left: broadcastContainer.scrollLeft,
        top: broadcastContainer.scrollTop,
      }

      const target = targetBoxFromRect(anchor, containerBounds, containerScroll)
      const broadcastTarget = targetBoxFromRect(
        anchor,
        broadcastBounds,
        broadcastScroll,
      )
      const broadcastPoint = cursorPointForPhase(broadcastTarget, phase)

      setPortalTarget(container)
      setCursor({
        ...cursorPointForPhase(target, phase),
        broadcastX: broadcastPoint.x,
        broadcastY: broadcastPoint.y,
        activity,
        phase,
        source,
        pulse,
        target,
        broadcastTarget,
        selectionRects: selectionClientRects.map((rect) =>
          targetBoxFromRect(rect, containerBounds, containerScroll),
        ),
        broadcastSelectionRects: selectionClientRects.map((rect) =>
          targetBoxFromRect(rect, broadcastBounds, broadcastScroll),
        ),
      })
    },
    [scrollRef],
  )

  const point = useCallback(
    async (
      source: DocsmithCursorSource,
      {
        targetKey,
        activity,
        phase = 'navigating',
        range,
        scrollIntoView,
      }: PointRequest,
    ): Promise<boolean> => {
      if (!cursorEnabledRef.current) return false
      if (!canCursorSourceTakeOver(ownerRef.current, source)) return false

      const token = sequenceRef.current.claim()
      // Claim ownership immediately so a slower competing move cannot start
      // while this one is awaiting its scroll.
      ownerRef.current = { source, phase }

      const requested = range ?? null
      let resolved = resolveTarget(targetKey, toResolvedRange(requested))
      if (!resolved) {
        if (sequenceRef.current.isCurrent(token)) ownerRef.current = null
        return false
      }

      const shouldScroll = scrollIntoView ?? followRef.current
      if (shouldScroll && !isElementInView(resolved.element, resolved.container)) {
        resolved.element.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        })
        await new Promise((done) => window.setTimeout(done, SCROLL_SETTLE_MS))
        // A newer move superseded us mid-scroll; drop this one on the floor.
        if (!sequenceRef.current.isCurrent(token)) return false
        // Geometry moved under us, so re-measure rather than trusting the
        // pre-scroll rects.
        resolved = resolveTarget(targetKey, toResolvedRange(requested))
        if (!resolved) {
          ownerRef.current = null
          return false
        }
      }

      if (!sequenceRef.current.isCurrent(token)) return false

      // Remembered so a resize or reflow can re-measure the same target.
      const pulse = Date.now()
      lastPointRef.current = {
        source,
        targetKey,
        activity,
        phase,
        range: requested,
        pulse,
      }
      commitTarget(resolved, source, activity, phase, pulse)
      return true
    },
    [commitTarget, resolveTarget],
  )

  const update = useCallback(
    (
      source: DocsmithCursorSource,
      activity: string,
      phase: DocsmithCursorPhase,
    ) => {
      if (!cursorEnabledRef.current) return
      if (!canCursorSourceTakeOver(ownerRef.current, source)) return
      ownerRef.current = { source, phase }
      const pulse = Date.now()
      if (lastPointRef.current) {
        lastPointRef.current = {
          ...lastPointRef.current,
          source,
          activity,
          phase,
          pulse,
        }
      }
      setCursor((current) => {
        if (!current) return current
        const broadcastPoint = cursorPointForPhase(current.broadcastTarget, phase)
        return {
          ...current,
          ...cursorPointForPhase(current.target, phase),
          broadcastX: broadcastPoint.x,
          broadcastY: broadcastPoint.y,
          activity,
          phase,
          source,
          pulse,
        }
      })
    },
    [],
  )

  /** Take the cursor down regardless of who owns it. */
  const dismiss = useCallback(() => {
    sequenceRef.current.cancel()
    ownerRef.current = null
    lastPointRef.current = null
    setCursor(null)
  }, [])

  const setCursorEnabled = useCallback(
    (enabled: boolean) => {
      // Update the ref synchronously so an in-flight chat or voice callback
      // cannot move the pointer again before React commits the preference.
      cursorEnabledRef.current = enabled
      setCursorEnabledState(enabled)
      if (!enabled) dismiss()
      try {
        window.localStorage.setItem(CURSOR_STORAGE_KEY, enabled ? '1' : '0')
      } catch {
        // Non-fatal: the preference simply will not survive a reload.
      }
    },
    [dismiss],
  )

  const clear = useCallback(
    (source: DocsmithCursorSource) => {
      const owner = ownerRef.current
      // Never let one surface erase another's live cursor.
      if (owner && owner.source !== source && isBusyPhase(owner.phase)) return
      dismiss()
    },
    [dismiss],
  )

  // Closing the chat panel or ending a voice session takes the cursor with it.
  // Adjusted during render rather than in an effect so the overlay never paints
  // a frame of a cursor belonging to a Docsmith that is no longer there.
  const [wasActive, setWasActive] = useState(active)
  if (wasActive !== active) {
    setWasActive(active)
    if (!active && cursor) setCursor(null)
  }

  // Whenever the cursor is down — dismissed, cleared, or deactivated above —
  // release the bookkeeping that would otherwise resurrect or block it.
  useEffect(() => {
    if (cursor) return
    sequenceRef.current.cancel()
    ownerRef.current = null
    lastPointRef.current = null
  }, [cursor])

  // A finished cursor is an annotation nobody asked to keep. Leaving it pinned
  // means a badge parked over a paragraph while the host is writing elsewhere.
  useEffect(() => {
    if (!cursor || isBusyPhase(cursor.phase)) return
    const timer = setTimeout(dismiss, TERMINAL_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [cursor, dismiss])

  /**
   * Re-measure the current target after the document reflows.
   *
   * The overlay is positioned in the scroll container's content space, computed
   * once when the cursor lands. Dragging the chat panel divider resizes the
   * canvas and re-wraps the text underneath it, so those coordinates silently
   * stop describing where the block actually is. Replay the measurement
   * against the new layout, reusing the existing pulse so the badge does not
   * re-animate on every frame of a drag.
   */
  useEffect(() => {
    const container = scrollRef.current
    if (typeof ResizeObserver === 'undefined') return

    let frame = 0
    const remeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const request = lastPointRef.current
        if (!request) return
        const resolved = resolveTarget(
          request.targetKey,
          toResolvedRange(request.range),
        )
        // The block went away (a rebuild, or the reader navigated). Leaving a
        // stale outline behind would be worse than dropping the cursor.
        if (!resolved) {
          lastPointRef.current = null
          ownerRef.current = null
          setCursor(null)
          return
        }
        commitTarget(
          resolved,
          request.source,
          request.activity,
          request.phase,
          request.pulse,
        )
      })
    }

    const observer = new ResizeObserver(remeasure)
    if (container) observer.observe(container)
    window.addEventListener('resize', remeasure)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', remeasure)
    }
  }, [commitTarget, resolveTarget, scrollRef])

  useEffect(() => {
    if (!presenceEnabled || !broadcastAgentCursor) return
    broadcastAgentCursor(
      agentId,
      cursor
        ? {
            x: cursor.broadcastX,
            y: cursor.broadcastY,
            activity: cursor.activity,
            phase: cursor.phase,
            selectionRects: cursor.broadcastSelectionRects,
          }
        : null,
    )
  }, [agentId, broadcastAgentCursor, cursor, presenceEnabled])

  // Leaving the document must not strand a Docsmith cursor in everyone's view.
  useEffect(
    () => () => {
      broadcastAgentCursor?.(agentId, null)
    },
    [agentId, broadcastAgentCursor],
  )

  return {
    cursor,
    portalTarget,
    point,
    update,
    clear,
    cursorEnabled,
    setCursorEnabled,
    followEnabled,
    setFollowEnabled,
  }
}

function toResolvedRange(
  range: { from?: number | null; to?: number | null } | null,
): { from: number; to: number } | undefined {
  if (!range) return undefined
  const { from, to } = range
  if (typeof from !== 'number' || typeof to !== 'number') return undefined
  if (!Number.isFinite(from) || !Number.isFinite(to)) return undefined
  if (to <= from) return undefined
  return { from, to }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

/**
 * Auto-follow centres *off-screen* targets only. Scrolling a block that is
 * already comfortably visible would yank the page out from under a reader for
 * no gain.
 */
function isElementInView(element: HTMLElement, container: HTMLElement) {
  const rect = element.getBoundingClientRect()
  const bounds = container.getBoundingClientRect()
  const margin = Math.min(80, bounds.height * 0.15)
  return (
    rect.top >= bounds.top + margin && rect.bottom <= bounds.bottom - margin
  )
}

/**
 * Client rects for a character range inside a region element.
 *
 * The offsets arrive in the same collapsed-whitespace space Docsmith was shown
 * the block in, so the DOM's original whitespace is skipped when locating them.
 * `<br>` contributes nothing, matching `textContent`.
 */
export function visibleRangeRects(
  element: HTMLElement,
  from: number,
  to: number,
): DOMRect[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      return parent?.closest('script, style, template')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT
    },
  })

  const nodes: Text[] = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node instanceof Text) nodes.push(node)
  }
  if (!nodes.length) return []

  const mapped = mapCollapsedRange(
    nodes.map((node) => node.data),
    from,
    to,
  )
  if (!mapped) return []

  try {
    const range = document.createRange()
    range.setStart(nodes[mapped.start.chunk], mapped.start.offset)
    range.setEnd(nodes[mapped.end.chunk], mapped.end.offset)
    return Array.from(range.getClientRects())
  } catch {
    return []
  }
}
