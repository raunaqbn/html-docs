'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, ListTree } from 'lucide-react'

/**
 * Left-rail document outline (table of contents), Google-Docs style.
 * Ported from meta_docs.
 *
 * Reads the live headings straight out of the editor's Shadow DOM (the
 * doc body renders into an open shadow root, exposed by ShadowDomViewer
 * via onShadowRootReady → the parent's `shadowRoot` state). We don't need
 * IDs or anchors on the headings: clicking an entry re-queries the shadow
 * root and scrolls the matching element into view by its position, which
 * stays correct as the user edits.
 */

const HEADING_SELECTOR = 'h1, h2, h3'

interface TocHeading {
  id: string
  index: number
  text: string
  level: number
}

/** All non-empty headings in document order — the single source of
 *  truth used by both extraction (for rendering) and scroll (by index)
 *  so the two never drift apart. */
function getHeadingEls(root: ShadowRoot): HTMLElement[] {
  return (Array.from(root.querySelectorAll(HEADING_SELECTOR)) as HTMLElement[]).filter(
    (el) => (el.textContent || '').trim().length > 0,
  )
}

interface OutlinePanelProps {
  shadowRoot: ShadowRoot | null
  /** Bumped by the parent when the doc structure changes so the outline
   *  re-extracts even if the MutationObserver missed a wholesale rebuild
   *  (e.g. switching tabs, version restore, AI block insert). */
  contentSignature: string
}

export function OutlinePanel({ shadowRoot, contentSignature }: OutlinePanelProps) {
  const [headings, setHeadings] = useState<TocHeading[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  // Collapsed sections (F3), keyed by heading index. Folding a heading hides
  // its following siblings in the doc until the next same-or-higher heading.
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())

  const extract = useCallback(() => {
    if (!shadowRoot) {
      setHeadings([])
      return
    }
    setHeadings(
      getHeadingEls(shadowRoot).map((el, i) => ({
        id: `toc-${i}`,
        index: i,
        text: (el.textContent || '').trim(),
        level: Number(el.tagName.slice(1)) || 1,
      })),
    )
  }, [shadowRoot])

  // Re-extract when the shadow root materializes or the content changes,
  // and observe live edits so the outline tracks typing/structure changes.
  useEffect(() => {
    extract()
    if (!shadowRoot) return
    // Debounce: typing fires childList/characterData mutations continuously;
    // re-extracting the whole outline on every keystroke would compete with
    // editing for the main thread. Re-extract ~250ms after edits settle.
    let timer: ReturnType<typeof setTimeout> | null = null
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(extract, 250)
    })
    observer.observe(shadowRoot, { subtree: true, childList: true, characterData: true })
    return () => {
      observer.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [extract, shadowRoot, contentSignature])

  // Apply the current fold state to the doc (F3): for each collapsed heading,
  // hide its following siblings until the next heading of the same-or-higher
  // level. Re-runs when the fold set or heading list changes (e.g. after an
  // edit re-extracts), so folds survive editing. Toggling inline `display` is
  // an attribute mutation, which the content observer above (childList /
  // characterData only) ignores — no feedback loop.
  useEffect(() => {
    if (!shadowRoot) return
    const headingEls = getHeadingEls(shadowRoot)
    if (headingEls.length === 0) return
    const container = headingEls[0].parentElement
    if (!container) return

    // Which heading elements are collapsed (collapse set is keyed by the
    // filtered heading index).
    const collapsedEls = new Set<HTMLElement>()
    headingEls.forEach((el, i) => {
      if (collapsed.has(i)) collapsedEls.add(el)
    })

    // Walk the blocks in document order. `collapseStack` holds the levels of
    // collapsed headings whose section is still open, so a block is hidden iff
    // it sits under ANY collapsed ancestor — folding a parent keeps a
    // non-folded child's content hidden too (fixes nested-fold leakage).
    const collapseStack: number[] = []
    for (const node of Array.from(container.children) as HTMLElement[]) {
      const tag = node.tagName.toLowerCase()
      const isHeading = /^h[1-3]$/.test(tag)
      if (isHeading) {
        const level = Number(tag.slice(1))
        while (
          collapseStack.length > 0 &&
          collapseStack[collapseStack.length - 1] >= level
        ) {
          collapseStack.pop() // sibling/ancestor section ended
        }
        // The heading itself is hidden only when an ancestor section is folded.
        node.style.display = collapseStack.length > 0 ? 'none' : ''
        if (collapsedEls.has(node)) collapseStack.push(level)
      } else {
        node.style.display = collapseStack.length > 0 ? 'none' : ''
      }
    }

    return () => {
      // Restore visibility if the outline unmounts (panel closed) or the
      // shadow root changes while sections are folded — otherwise content
      // would be stranded hidden with no control left to expand it. During a
      // normal fold/unfold this runs and the effect immediately re-applies,
      // so the visible end state is unchanged.
      for (const node of Array.from(container.children) as HTMLElement[]) {
        node.style.display = ''
      }
    }
  }, [shadowRoot, collapsed, headings])

  const toggleCollapse = useCallback((index: number) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const scrollTo = useCallback(
    (heading: TocHeading) => {
      if (!shadowRoot) return
      const el = getHeadingEls(shadowRoot)[heading.index]
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setActiveId(heading.id)
    },
    [shadowRoot],
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <ListTree className="size-3.5" />
        Outline
      </div>
      <div className="flex-1 overflow-y-auto">
        {headings.length === 0 ? (
          <p className="px-3 py-4 text-xs text-muted-foreground">
            No headings yet. Add H1–H3 headings to build an outline.
          </p>
        ) : (
          <ul className="py-1.5">
            {headings.map((heading) => (
              <li key={heading.id} className="flex items-center">
                <button
                  onClick={() => toggleCollapse(heading.index)}
                  aria-label={
                    collapsed.has(heading.index) ? 'Expand section' : 'Collapse section'
                  }
                  aria-expanded={!collapsed.has(heading.index)}
                  className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  style={{ marginLeft: 8 + (heading.level - 1) * 14 }}
                >
                  {collapsed.has(heading.index) ? (
                    <ChevronRight className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                </button>
                <button
                  onClick={() => scrollTo(heading)}
                  title={heading.text}
                  className={`min-w-0 flex-1 truncate py-1 pr-3 pl-1 text-left text-sm transition-colors hover:bg-secondary ${
                    activeId === heading.id ? 'font-medium text-accent' : 'text-foreground'
                  }`}
                >
                  {heading.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
