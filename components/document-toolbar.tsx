'use client'

import { useRef, useState } from 'react'
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Link2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  ChevronsUpDown,
  ChevronDown,
  Check,
  MoreHorizontal,
  Film,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'

/**
 * Font picker — expanded from the original 4-item Arial/TNR/Georgia/
 * Courier set to a Notion-flavored, grouped library. All system stacks
 * with no extra network cost; pickers like Inter and Charter degrade
 * gracefully to ui-sans-serif / ui-serif on platforms that don't have
 * the named font installed.
 *
 * `value` is what document.execCommand('fontName', ...) actually receives —
 * keep it a single token (no commas) because contenteditable will quote-
 * wrap multi-token values and they then never match in CSS.
 */
const FONT_GROUPS: Array<{
  group: string
  fonts: { label: string; value: string; preview: string }[]
}> = [
  {
    group: 'Sans-serif',
    fonts: [
      { label: 'Default', value: 'inherit', preview: 'inherit' },
      { label: 'Inter', value: 'Inter', preview: 'Inter, ui-sans-serif, system-ui, sans-serif' },
      // Work Sans is loaded via next/font in app/layout.tsx; the picker
      // exposes it here so users can apply it through execCommand. Value
      // matches the family name the font file actually registers under.
      { label: 'Work Sans', value: 'Work Sans', preview: '"Work Sans", ui-sans-serif, system-ui, sans-serif' },
      { label: 'System UI', value: 'system-ui', preview: 'system-ui, -apple-system, sans-serif' },
      { label: 'Helvetica', value: 'Helvetica', preview: 'Helvetica, Arial, sans-serif' },
      { label: 'Arial', value: 'Arial', preview: 'Arial, sans-serif' },
      { label: 'Verdana', value: 'Verdana', preview: 'Verdana, sans-serif' },
    ],
  },
  {
    group: 'Serif',
    fonts: [
      { label: 'Charter', value: 'Charter', preview: 'Charter, Cambria, Georgia, serif' },
      { label: 'Georgia', value: 'Georgia', preview: 'Georgia, serif' },
      { label: 'Times New Roman', value: 'Times New Roman', preview: '"Times New Roman", Times, serif' },
      { label: 'Palatino', value: 'Palatino', preview: 'Palatino, "Palatino Linotype", serif' },
    ],
  },
  {
    group: 'Monospace',
    fonts: [
      { label: 'JetBrains Mono', value: 'JetBrains Mono', preview: '"JetBrains Mono", ui-monospace, monospace' },
      { label: 'Fira Code', value: 'Fira Code', preview: '"Fira Code", ui-monospace, monospace' },
      { label: 'SF Mono', value: 'SF Mono', preview: '"SF Mono", Menlo, Monaco, monospace' },
      { label: 'Menlo', value: 'Menlo', preview: 'Menlo, Monaco, monospace' },
      { label: 'Courier New', value: 'Courier New', preview: '"Courier New", Courier, monospace' },
    ],
  },
  {
    group: 'Display',
    fonts: [
      { label: 'Impact', value: 'Impact', preview: 'Impact, "Arial Black", sans-serif' },
      { label: 'Comic Sans', value: 'Comic Sans MS', preview: '"Comic Sans MS", "Comic Sans", cursive' },
      { label: 'Brush Script', value: 'Brush Script MT', preview: '"Brush Script MT", cursive' },
    ],
  },
]

const DEFAULT_FONT_LABEL = 'Default'
const DEFAULT_TEXT_COLOR = '#1a1915'
const DEFAULT_HIGHLIGHT_COLOR = '#f4ddd2'

type ToolbarColor = {
  label: string
  value: string
}

type SavedEditorSelection = {
  root: Document | ShadowRoot
  range: Range
  regionElement: HTMLElement
}

type InlineStyleMap = Record<string, string>

const TEXT_COLORS: ToolbarColor[] = [
  { label: 'Ink', value: '#1a1915' },
  { label: 'Muted gray', value: '#7a7770' },
  { label: 'Terracotta', value: '#c96442' },
  { label: 'Deep terracotta', value: '#8a3d22' },
  { label: 'Sage', value: '#5a8556' },
  { label: 'Amber', value: '#b8884a' },
  { label: 'Blue', value: '#4a6fa5' },
  { label: 'Purple', value: '#8a6fa8' },
  { label: 'Red', value: '#b8533a' },
]

const HIGHLIGHT_COLORS: ToolbarColor[] = [
  { label: 'Terracotta', value: '#f4ddd2' },
  { label: 'Sage', value: '#e3ebd9' },
  { label: 'Amber', value: '#f4e9d4' },
  { label: 'Blue', value: '#dde6f0' },
  { label: 'Purple', value: '#ebe0f0' },
  { label: 'Red', value: '#f4dcd2' },
]

interface DocumentToolbarProps {
  /** Called with the zoom factor as a unit scale (1 = 100%) whenever the
   *  user picks a zoom level. The viewer applies the CSS transform. */
  onZoomChange?: (scale: number) => void
  onUndo?: () => void
  onRedo?: () => void
  /** Opens the document-aware deterministic HTML-video generator. */
  onGenerateVideo?: () => void
  /** Region-preserving block-type change (heading/paragraph/list/quote/etc).
   *  Preferred over execCommand('formatBlock'/'insertUnorderedList'), which
   *  either strips the region's data-editable-region + contenteditable (dead
   *  block) or nests a <ul>/<ol> INSIDE the paragraph (malformed). */
  onSetBlockType?: (
    regionKey: string,
    blockTypeId: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'quote' | 'code' | 'callout',
  ) => void
  /** Persist block-level styles (text-align, margin-left) on the region's
   *  wrapper in the shell. execCommand alignment/indent only touch the DOM and
   *  are lost on reload because per-region save keeps only innerHTML. */
  onSetRegionStyle?: (regionKey: string, patch: Record<string, string | null>) => void
}

export function DocumentToolbar({ onUndo, onRedo, onZoomChange, onSetBlockType, onSetRegionStyle, onGenerateVideo }: DocumentToolbarProps) {
  // Track the most recently picked font so the trigger button reflects
  // the user's choice. We don't try to read the current selection's
  // computed font (cross-shadow-DOM hassle); this is a fire-and-forget
  // label that resets when the user picks again.
  const [activeFontLabel, setActiveFontLabel] = useState<string>(DEFAULT_FONT_LABEL)
  const [fontSizePx, setFontSizePx] = useState<number>(16)
  const [activeZoom, setActiveZoom] = useState<string>('100%')
  const [activeBlockLabel, setActiveBlockLabel] = useState<string>('Normal text')
  const [activeTextColor, setActiveTextColor] = useState<string>(DEFAULT_TEXT_COLOR)
  const [activeHighlightColor, setActiveHighlightColor] = useState<string>(DEFAULT_HIGHLIGHT_COLOR)
  const [activeLineHeight, setActiveLineHeight] = useState<string>('normal')
  const savedSelectionRef = useRef<SavedEditorSelection | null>(null)
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false)

  const getEditableRegion = (node: Node | null): HTMLElement | null => {
    const element = node instanceof Element ? node : node?.parentElement
    return element?.closest?.('[data-editable-region]') as HTMLElement | null
  }

  const getActiveSelection = () => {
    const activeElement = document.activeElement as HTMLElement | null
    const shadowRoot = activeElement?.shadowRoot
    const shadowSelection = shadowRoot
      ? (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.()
      : null

    if (shadowRoot && shadowSelection?.rangeCount) {
      return { root: shadowRoot, selection: shadowSelection }
    }

    const selection = document.getSelection()
    if (selection?.rangeCount) {
      return { root: document, selection }
    }

    return null
  }

  const saveSelection = () => {
    const current = getActiveSelection()

    if (!current) {
      return
    }

    const range = current.selection.getRangeAt(0)
    const regionElement = getEditableRegion(range.commonAncestorContainer)

    if (!regionElement) {
      return
    }

    savedSelectionRef.current = {
      root: current.root,
      range: range.cloneRange(),
      regionElement,
    }
  }

  const restoreSelection = (): SavedEditorSelection | null => {
    const savedSelection = savedSelectionRef.current

    if (!savedSelection) {
      return null
    }

    const selection = savedSelection.root === document
      ? document.getSelection()
      : (savedSelection.root as unknown as { getSelection?: () => Selection | null }).getSelection?.()

    if (!selection) {
      return null
    }

    selection.removeAllRanges()
    selection.addRange(savedSelection.range)

    return savedSelection
  }

  const dispatchRegionInput = (regionElement: HTMLElement) => {
    regionElement.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const moveSelectionToSpan = (
    savedSelection: SavedEditorSelection,
    span: HTMLSpanElement,
    textNode?: Text,
  ) => {
    const selection = savedSelection.root === document
      ? document.getSelection()
      : (savedSelection.root as unknown as { getSelection?: () => Selection | null }).getSelection?.()

    if (!selection) {
      return
    }

    const nextRange = document.createRange()

    if (textNode) {
      nextRange.setStart(textNode, textNode.length)
      nextRange.collapse(true)
    } else {
      nextRange.selectNodeContents(span)
    }

    selection.removeAllRanges()
    selection.addRange(nextRange)
    savedSelection.range = nextRange.cloneRange()
  }

  const applyStyles = (element: HTMLElement, styles: InlineStyleMap) => {
    Object.entries(styles).forEach(([property, value]) => {
      element.style.setProperty(property, value, 'important')
    })
  }

  const applyStylesToSelection = (element: HTMLElement, styles: InlineStyleMap) => {
    applyStyles(element, styles)
    element.querySelectorAll<HTMLElement>('*').forEach((child) => {
      applyStyles(child, styles)
    })
  }

  const applyInlineStyle = (styles: InlineStyleMap) => {
    const savedSelection = restoreSelection()

    if (!savedSelection) {
      return false
    }

    try {
      const range = savedSelection.range
      const span = document.createElement('span')

      if (range.collapsed) {
        const typingAnchor = document.createTextNode('\u200B')
        span.appendChild(typingAnchor)
        applyStyles(span, styles)
        range.insertNode(span)
        savedSelection.regionElement.focus({ preventScroll: true })
        moveSelectionToSpan(savedSelection, span, typingAnchor)
      } else {
        span.appendChild(range.extractContents())
        applyStylesToSelection(span, styles)
        range.insertNode(span)
        savedSelection.regionElement.focus({ preventScroll: true })
        moveSelectionToSpan(savedSelection, span)
      }

      dispatchRegionInput(savedSelection.regionElement)
      return true
    } catch (error) {
      console.warn('[document-toolbar] inline style failed:', error)
      return false
    }
  }

  const handleFormat = (command: string, value?: string) => {
    // CRITICAL: re-focus the editable region BEFORE execCommand. Clicking a
    // toolbar button (or a dropdown item) moves focus out of the
    // contenteditable region; document.execCommand only mutates the
    // *focused* editable, so without this the command silently no-ops and
    // the user sees their formatting "not apply / get undone". (This is why
    // color worked — applyInlineStyle re-focuses — but bold/italic/heading/
    // font/link did not.) restoreSelection then re-applies the exact saved
    // range inside the now-focused region.
    const saved = savedSelectionRef.current
    if (saved?.regionElement) {
      saved.regionElement.focus({ preventScroll: true })
    }
    restoreSelection()

    try {
      const ok = document.execCommand(command, false, value)
      // execCommand normally fires a native `input` event that the viewer
      // persists, but that's unreliable for selections inside a shadow
      // root. Dispatch one explicitly so the edit is always saved.
      if (saved?.regionElement) {
        dispatchRegionInput(saved.regionElement)
      }
      return ok
    } catch (e) {
      // execCommand can throw in narrow browser cases (esp. when the
      // current selection lives inside a shadow root that the host
      // document doesn't have native access to). Swallow so the toolbar
      // never crashes the app — at worst the format silently no-ops.
      console.warn('[document-toolbar] execCommand failed:', command, e)
      return false
    }
  }

  const handleLink = () => {
    // The selection is captured into savedSelectionRef as the user
    // works the toolbar — read the selected text from there.
    const selectedText = savedSelectionRef.current?.range.toString() ?? ''
    const url = window.prompt(
      'Link URL:',
      /^https?:\/\/\S+$/i.test(selectedText.trim())
        ? selectedText.trim()
        : 'https://',
    )
    if (!url || !url.trim()) return
    const href = url.trim()
    if (selectedText) {
      // Wrap the selected text in a link.
      handleFormat('createLink', href)
    } else {
      // No selection — insert the URL as its own link.
      const safe = href
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
      handleFormat(
        'insertHTML',
        `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`,
      )
    }
  }

  const applyFont = (label: string, value: string) => {
    if (value === 'inherit') {
      // "Default" — wipe any previous fontName attribute by removing the
      // inline style on the selection. execCommand doesn't have a clean
      // "unset font" so we apply system-ui as the closest approximation.
      handleFormat('fontName', 'system-ui')
    } else {
      handleFormat('fontName', value)
    }
    setActiveFontLabel(label)
  }

  const applyTextColor = (color: string) => {
    const sel = savedSelectionRef.current
    if (sel && sel.range.collapsed) {
      // Caret only — use execCommand so the chosen colour applies to the
      // NEXT typed character. The inline-style path would insert an empty
      // zero-width-space span and place the caret inside it; to the user
      // the cursor looks like it disappeared.
      handleFormat('foreColor', color)
    } else if (!applyInlineStyle({ color })) {
      handleFormat('foreColor', color)
    }
    setActiveTextColor(color)
  }

  const applyHighlightColor = (color: string) => {
    const sel = savedSelectionRef.current
    if (sel && sel.range.collapsed) {
      if (!handleFormat('hiliteColor', color)) handleFormat('backColor', color)
    } else if (!applyInlineStyle({ 'background-color': color })) {
      if (!handleFormat('hiliteColor', color)) handleFormat('backColor', color)
    }
    setActiveHighlightColor(color)
  }

  const clearTextColor = () => {
    const sel = savedSelectionRef.current
    if (sel && !sel.range.collapsed) {
      applyInlineStyle({ color: 'inherit' })
    } else {
      // No selection — clear the pending colour. execCommand with
      // 'inherit' is a browser-dependent no-op; the active-state reset
      // below is what the user sees regardless.
      handleFormat('foreColor', 'inherit')
    }
    setActiveTextColor(DEFAULT_TEXT_COLOR)
  }

  const clearHighlightColor = () => {
    const sel = savedSelectionRef.current
    if (sel && !sel.range.collapsed) {
      applyInlineStyle({ 'background-color': 'transparent' })
    } else {
      if (!handleFormat('hiliteColor', 'transparent')) {
        handleFormat('backColor', 'transparent')
      }
    }
    setActiveHighlightColor(DEFAULT_HIGHLIGHT_COLOR)
  }

  // Route a block-type change through the region-preserving converter. Returns
  // true if it was handled (so callers can skip the lossy execCommand path).
  const convertBlock = (
    blockTypeId: 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'quote' | 'code' | 'callout',
  ): boolean => {
    const regionKey = savedSelectionRef.current?.regionElement?.getAttribute(
      'data-editable-region',
    )
    if (onSetBlockType && regionKey) {
      onSetBlockType(regionKey, blockTypeId)
      return true
    }
    return false
  }

  // Persist a block-level style (align, indent) on the region wrapper via the
  // shell. Returns true if handled. Falls back to execCommand otherwise.
  const applyBlockStyle = (patch: Record<string, string | null>): boolean => {
    const regionKey = savedSelectionRef.current?.regionElement?.getAttribute(
      'data-editable-region',
    )
    if (onSetRegionStyle && regionKey) {
      onSetRegionStyle(regionKey, patch)
      return true
    }
    return false
  }

  // Current indent (px) read off the region wrapper's inline margin-left.
  const currentIndentPx = (): number => {
    const el = savedSelectionRef.current?.regionElement
    const m = el ? parseInt(el.style.marginLeft || '0', 10) : 0
    return Number.isFinite(m) ? m : 0
  }

  const applyLineHeight = (value: string) => {
    const persistedValue = value === 'normal' ? null : value
    if (!applyBlockStyle({ 'line-height': persistedValue })) {
      applyInlineStyle({ 'line-height': value })
    }
    setActiveLineHeight(value)
  }

  // Font size: apply as an inline style on the selection (persists in
  // innerHTML), replacing the defunct execCommand('increase/decreaseFontSize').
  const changeFontSize = (delta: number) => {
    const next = Math.max(8, Math.min(96, fontSizePx + delta))
    setFontSizePx(next)
    if (!applyInlineStyle({ 'font-size': `${next}px` })) {
      // no selection to style — the size still updates for the next typing run
    }
  }

  const applyBlockFormat = (label: string, value: string) => {
    // Prefer the region-preserving converter: execCommand('formatBlock')
    // replaces the block element and drops its data-editable-region +
    // contenteditable, producing a dead block you can't type into.
    const blockTypeId = value === 'p' ? 'text' : (value as 'h1' | 'h2' | 'h3')
    if (!convertBlock(blockTypeId)) {
      handleFormat('formatBlock', value)
    }
    setActiveBlockLabel(label)
  }

  const applyZoom = (zoom: string) => {
    setActiveZoom(zoom)
    // Translate the "125%" label into a unit scale and hand it to the
    // viewer, which owns the content element and applies the transform.
    const pct = parseInt(zoom, 10)
    if (!Number.isNaN(pct) && onZoomChange) {
      onZoomChange(pct / 100)
    }
  }

  /** Re-focus the saved editable region before applying a format from the
   *  mobile drawer. Without this the shadow-DOM selection API is inactive
   *  and restoreSelection / execCommand silently no-op. */
  const withDrawerFocus = (fn: () => void) => {
    const saved = savedSelectionRef.current
    if (saved?.regionElement) {
      saved.regionElement.focus({ preventScroll: true })
    }
    fn()
  }

  return (
    <div className="overflow-x-auto scrollbar-hide">
      <div
        className="flex items-end gap-1 px-2 sm:px-3 py-1.5 border-b border-border bg-muted min-w-max"
        onPointerDownCapture={saveSelection}
      >
        {/* Undo/Redo — utility actions, ungrouped */}
        <div className="flex items-center gap-0.5 pb-[3px]">
          <ToolbarButton onClick={onUndo} title="Undo (Ctrl+Z)">
            <Undo2 className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={onRedo} title="Redo (Ctrl+Y)">
            <Redo2 className="size-4" />
          </ToolbarButton>
        </div>
        <ToolbarDivider className="self-stretch" />

        {/* View */}
        <ToolbarGroup label="view" className="hidden sm:flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors text-foreground">
                {activeZoom}
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {['50%', '75%', '90%', '100%', '125%', '150%', '200%'].map((zoom) => (
                <ToolbarMenuItem
                  key={zoom}
                  selected={activeZoom === zoom}
                  onSelect={() => applyZoom(zoom)}
                >
                  {zoom}
                </ToolbarMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </ToolbarGroup>

        <ToolbarDivider className="hidden sm:block self-stretch" />

        {/* Text */}
        <ToolbarGroup label="text">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors min-w-[80px] sm:min-w-[100px] justify-between text-foreground">
                <span className="truncate">{activeBlockLabel}</span>
                <ChevronDown className="size-3 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-48"
              // Don't return focus to the trigger button on close — a block-type
              // change rebuilds the doc and re-focuses the converted region
              // (so the user can type immediately). Radix's default
              // focus-the-trigger would steal that focus back to the toolbar,
              // leaving the caret out of the document ("pick Heading, then
              // typing does nothing").
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              <ToolbarMenuItem
                selected={activeBlockLabel === 'Normal text'}
                onSelect={() => applyBlockFormat('Normal text', 'p')}
              >
                Normal text
              </ToolbarMenuItem>
              <ToolbarMenuItem
                selected={activeBlockLabel === 'Heading 1'}
                onSelect={() => applyBlockFormat('Heading 1', 'h1')}
              >
                <span className="text-2xl font-bold">Heading 1</span>
              </ToolbarMenuItem>
              <ToolbarMenuItem
                selected={activeBlockLabel === 'Heading 2'}
                onSelect={() => applyBlockFormat('Heading 2', 'h2')}
              >
                <span className="text-xl font-bold">Heading 2</span>
              </ToolbarMenuItem>
              <ToolbarMenuItem
                selected={activeBlockLabel === 'Heading 3'}
                onSelect={() => applyBlockFormat('Heading 3', 'h3')}
              >
                <span className="text-lg font-bold">Heading 3</span>
              </ToolbarMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Font family — grouped picker. Hidden on mobile. */}
          <div className="hidden md:block">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors min-w-[120px] justify-between text-foreground">
                  <span className="truncate">{activeFontLabel}</span>
                  <ChevronDown className="size-3 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-[400px] overflow-y-auto w-56">
                {/* Group via DropdownMenuGroup (a Radix-aware wrapper).
                    Wrapping items in a bare <div> threw Radix's roving
                    focus + scope tracking off and crashed the app the
                    moment the user opened the dropdown. */}
                {FONT_GROUPS.map((g, gi) => (
                  <DropdownMenuGroup key={g.group}>
                    {gi > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground py-1">
                      {g.group}
                    </DropdownMenuLabel>
                    {g.fonts.map((f) => (
                      <ToolbarMenuItem
                        key={f.value}
                        selected={activeFontLabel === f.label}
                        onSelect={() => applyFont(f.label, f.value)}
                      >
                        <span style={{ fontFamily: f.preview }}>{f.label}</span>
                      </ToolbarMenuItem>
                    ))}
                  </DropdownMenuGroup>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Font size */}
          <div className="flex items-center">
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => changeFontSize(-1)}
              className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
            >
              −
            </button>
            <span className="px-2 py-1 text-sm min-w-[32px] text-center border border-border rounded bg-card text-foreground">
              {fontSizePx}
            </span>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => changeFontSize(1)}
              className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
            >
              +
            </button>
          </div>
        </ToolbarGroup>

        <ToolbarDivider className="self-stretch" />

        {/* Style */}
        <ToolbarGroup label="style">
          <ToolbarButton onClick={() => handleFormat('bold')} title="Bold (Ctrl+B)">
            <Bold className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('italic')} title="Italic (Ctrl+I)">
            <Italic className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('underline')} title="Underline (Ctrl+U)">
            <Underline className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('strikethrough')} title="Strikethrough" className="hidden sm:flex">
            <Strikethrough className="size-4" />
          </ToolbarButton>

          {/* Text color */}
          <div className="hidden sm:block">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  title="Text color"
                  className="p-1.5 rounded transition-colors flex items-center justify-center gap-1 hover:bg-secondary text-muted-foreground hover:text-foreground"
                >
                  <div className="flex flex-col items-center">
                    <span className="text-sm font-bold leading-4">A</span>
                    <div
                      className="w-4 h-1 -mt-0.5 rounded-full"
                      style={{ backgroundColor: activeTextColor }}
                    />
                  </div>
                  <ChevronDown className="size-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-52"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuLabel>Text color</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => clearTextColor()}>
                  <span className="flex size-4 items-center justify-center" />
                  <span className="size-4 rounded-sm border border-dashed border-border bg-background" />
                  <span>Clear</span>
                  <span className="ml-auto font-mono text-[10px] text-muted-foreground uppercase">
                    none
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {TEXT_COLORS.map((color) => (
                  <ColorMenuItem
                    key={color.value}
                    color={color.value}
                    label={color.label}
                    selected={activeTextColor === color.value}
                    onSelect={() => applyTextColor(color.value)}
                  />
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Highlight color */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                title="Highlight color"
                className="p-1.5 rounded transition-colors flex items-center justify-center gap-1 hover:bg-secondary text-muted-foreground hover:text-foreground"
              >
                <span
                  className="text-sm font-bold px-0.5 leading-4 rounded-sm text-foreground"
                  style={{ backgroundColor: activeHighlightColor }}
                >
                  ab
                </span>
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-52"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <DropdownMenuLabel>Highlight color</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => clearHighlightColor()}>
                <span className="flex size-4 items-center justify-center" />
                <span className="size-4 rounded-sm border border-dashed border-border bg-background" />
                <span>Clear</span>
                <span className="ml-auto font-mono text-[10px] text-muted-foreground uppercase">
                  none
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {HIGHLIGHT_COLORS.map((color) => (
                <ColorMenuItem
                  key={color.value}
                  color={color.value}
                  label={color.label}
                  selected={activeHighlightColor === color.value}
                  onSelect={() => applyHighlightColor(color.value)}
                />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </ToolbarGroup>

        <ToolbarDivider className="self-stretch" />

        {/* Insert */}
        <ToolbarGroup label="insert">
          <ToolbarButton onClick={handleLink} title="Insert link (Ctrl+K)">
            <Link2 className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => { if (!convertBlock('bullet')) handleFormat('insertUnorderedList') }}
            title="Bulleted list"
          >
            <List className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => { if (!convertBlock('numbered')) handleFormat('insertOrderedList') }}
            title="Numbered list"
          >
            <ListOrdered className="size-4" />
          </ToolbarButton>
          {onGenerateVideo && (
            <ToolbarButton onClick={onGenerateVideo} title="Generate HTML video">
              <Film className="size-4" />
            </ToolbarButton>
          )}
        </ToolbarGroup>

        {/* Layout — alignment, indent, clear formatting; hidden on mobile */}
        <ToolbarDivider className="hidden sm:block self-stretch" />
        <ToolbarGroup label="layout" className="hidden sm:flex">
          <ToolbarButton onClick={() => { if (!applyBlockStyle({ 'text-align': null })) handleFormat('justifyLeft') }} title="Align left">
            <AlignLeft className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => { if (!applyBlockStyle({ 'text-align': 'center' })) handleFormat('justifyCenter') }} title="Align center">
            <AlignCenter className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => { if (!applyBlockStyle({ 'text-align': 'right' })) handleFormat('justifyRight') }} title="Align right">
            <AlignRight className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => { if (!applyBlockStyle({ 'text-align': 'justify' })) handleFormat('justifyFull') }} title="Justify">
            <AlignJustify className="size-4" />
          </ToolbarButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                title="Line spacing"
                className="p-1.5 rounded transition-colors flex items-center justify-center gap-1 hover:bg-secondary text-muted-foreground hover:text-foreground"
              >
                <ChevronsUpDown className="size-4" />
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              {[
                ['normal', 'Document default'],
                ['1', 'Single'],
                ['1.15', 'Comfortable'],
                ['1.5', 'Spacious'],
                ['2', 'Double'],
              ].map(([value, label]) => (
                <ToolbarMenuItem
                  key={value}
                  selected={activeLineHeight === value}
                  onSelect={() => applyLineHeight(value)}
                >
                  {label}
                </ToolbarMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolbarButton onClick={() => { const n = Math.max(0, currentIndentPx() - 40); if (!applyBlockStyle({ 'margin-left': n > 0 ? `${n}px` : null })) handleFormat('outdent') }} title="Decrease indent">
            <IndentDecrease className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => { const n = Math.min(400, currentIndentPx() + 40); if (!applyBlockStyle({ 'margin-left': `${n}px` })) handleFormat('indent') }} title="Increase indent">
            <IndentIncrease className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('removeFormat')} title="Clear formatting">
            <RemoveFormatting className="size-4" />
          </ToolbarButton>
        </ToolbarGroup>

        {/* More — mobile only */}
        <ToolbarDivider className="sm:hidden self-stretch" />
        <ToolbarButton
          onClick={() => setMoreDrawerOpen(true)}
          title="More formatting"
          className="sm:hidden"
        >
          <MoreHorizontal className="size-4" />
        </ToolbarButton>
      </div>

      {/* ── Mobile formatting drawer ────────────────────────────── */}
      <Drawer open={moreDrawerOpen} onOpenChange={setMoreDrawerOpen}>
        <DrawerContent className="max-h-[70vh]">
          <DrawerHeader className="pb-1">
            <DrawerTitle className="text-sm font-medium">Formatting</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6 space-y-5">
            {/* ── Text ─────────────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Text</h4>
              <div className="grid grid-cols-4 gap-2">
                <DrawerToolButton icon={<Strikethrough className="size-5" />} label="Strike" onClick={() => withDrawerFocus(() => handleFormat('strikethrough'))} />
                <DrawerToolButton icon={<RemoveFormatting className="size-5" />} label="Clear" onClick={() => withDrawerFocus(() => handleFormat('removeFormat'))} />
              </div>
            </section>

            {/* ── Alignment ────────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Alignment</h4>
              <div className="grid grid-cols-4 gap-2">
                <DrawerToolButton icon={<AlignLeft className="size-5" />} label="Left" onClick={() => withDrawerFocus(() => { if (!applyBlockStyle({ 'text-align': null })) handleFormat('justifyLeft') })} />
                <DrawerToolButton icon={<AlignCenter className="size-5" />} label="Center" onClick={() => withDrawerFocus(() => { if (!applyBlockStyle({ 'text-align': 'center' })) handleFormat('justifyCenter') })} />
                <DrawerToolButton icon={<AlignRight className="size-5" />} label="Right" onClick={() => withDrawerFocus(() => { if (!applyBlockStyle({ 'text-align': 'right' })) handleFormat('justifyRight') })} />
                <DrawerToolButton icon={<AlignJustify className="size-5" />} label="Justify" onClick={() => withDrawerFocus(() => { if (!applyBlockStyle({ 'text-align': 'justify' })) handleFormat('justifyFull') })} />
              </div>
            </section>

            {/* ── Line spacing ─────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Line spacing</h4>
              <div className="grid grid-cols-4 gap-2">
                {[
                  ['1', 'Single'],
                  ['1.15', 'Comfort'],
                  ['1.5', 'Spacious'],
                  ['2', 'Double'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={`rounded-lg px-2 py-2 text-xs transition-colors ${activeLineHeight === value ? 'bg-accent-soft text-foreground' : 'hover:bg-secondary text-muted-foreground hover:text-foreground'}`}
                    onClick={() => withDrawerFocus(() => applyLineHeight(value))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {/* ── Indentation ──────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Indentation</h4>
              <div className="grid grid-cols-4 gap-2">
                <DrawerToolButton icon={<IndentDecrease className="size-5" />} label="Decrease" onClick={() => withDrawerFocus(() => { const n = Math.max(0, currentIndentPx() - 40); if (!applyBlockStyle({ 'margin-left': n > 0 ? `${n}px` : null })) handleFormat('outdent') })} />
                <DrawerToolButton icon={<IndentIncrease className="size-5" />} label="Increase" onClick={() => withDrawerFocus(() => { const n = Math.min(400, currentIndentPx() + 40); if (!applyBlockStyle({ 'margin-left': `${n}px` })) handleFormat('indent') })} />
              </div>
            </section>

            {/* ── Text Color ───────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Text color</h4>
              <div className="flex flex-wrap gap-2">
                <button
                  className="size-8 rounded-full border-2 border-dashed border-border bg-background"
                  title="Clear"
                  onClick={() => withDrawerFocus(() => clearTextColor())}
                />
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    className={`size-8 rounded-full border-2 transition-colors ${activeTextColor === c.value ? 'border-foreground scale-110' : 'border-transparent'}`}
                    style={{ backgroundColor: c.value }}
                    title={c.label}
                    onClick={() => withDrawerFocus(() => applyTextColor(c.value))}
                  />
                ))}
              </div>
            </section>

            {/* ── Highlight Color ──────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Highlight</h4>
              <div className="flex flex-wrap gap-2">
                <button
                  className="size-8 rounded-full border-2 border-dashed border-border bg-background"
                  title="Clear"
                  onClick={() => withDrawerFocus(() => clearHighlightColor())}
                />
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    className={`size-8 rounded-full border-2 transition-colors ${activeHighlightColor === c.value ? 'border-foreground scale-110' : 'border-transparent'}`}
                    style={{ backgroundColor: c.value }}
                    title={c.label}
                    onClick={() => withDrawerFocus(() => applyHighlightColor(c.value))}
                  />
                ))}
              </div>
            </section>

            {/* ── Font Family ──────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Font</h4>
              <div className="grid grid-cols-2 gap-1">
                {FONT_GROUPS.flatMap((g) => g.fonts).map((f) => (
                  <button
                    key={f.value}
                    className={`text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                      activeFontLabel === f.label
                        ? 'bg-accent-soft text-accent'
                        : 'hover:bg-secondary text-foreground'
                    }`}
                    style={{ fontFamily: f.preview }}
                    onClick={() => withDrawerFocus(() => applyFont(f.label, f.value))}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </section>

            {/* ── Zoom ─────────────────────────────────────────── */}
            <section>
              <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Zoom</h4>
              <div className="flex flex-wrap gap-2">
                {['50%', '75%', '90%', '100%', '125%', '150%', '200%'].map((z) => (
                  <button
                    key={z}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      activeZoom === z
                        ? 'bg-accent-soft text-accent'
                        : 'hover:bg-secondary text-foreground'
                    }`}
                    onClick={() => applyZoom(z)}
                  >
                    {z}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function ToolbarButton({ 
  children, 
  onClick, 
  title,
  active = false,
  className = ''
}: { 
  children: React.ReactNode
  onClick?: () => void
  title?: string
  active?: boolean
  className?: string
}) {
  return (
    <button
      // Don't steal focus from the editable region on press — keep the
      // contenteditable focused so execCommand applies to it. (The toolbar
      // captures the selection on pointerdown-capture separately.)
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded transition-colors flex items-center justify-center ${
        active ? 'bg-accent-soft text-accent' : 'hover:bg-secondary text-muted-foreground hover:text-foreground'
      } ${className}`}
    >
      {children}
    </button>
  )
}

function ToolbarDivider({ className = '' }: { className?: string }) {
  return <div className={`w-px bg-border mx-1 shrink-0 self-stretch ${className}`} />
}

/**
 * A labeled zone in the toolbar — controls on top, an engraved mono
 * caption underneath (e.g. "text", "style", "insert"). The caption is
 * decorative signage, not a live status — it never changes at runtime.
 */
function ToolbarGroup({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={`flex flex-col items-center gap-1 ${className}`}>
      <div className="flex items-center gap-0.5">{children}</div>
      <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground/60">
        {label}
      </span>
    </div>
  )
}

function DrawerToolButton({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      className="flex flex-col items-center gap-1.5 p-2.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
      onClick={onClick}
    >
      {icon}
      <span className="text-[10px] leading-none">{label}</span>
    </button>
  )
}

function ToolbarMenuItem({
  children,
  selected,
  onSelect,
}: {
  children: React.ReactNode
  selected: boolean
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem
      className={selected ? 'bg-accent-soft text-accent' : ''}
      onSelect={() => {
        onSelect()
      }}
    >
      <span className="flex size-4 items-center justify-center">
        {selected && <Check className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </DropdownMenuItem>
  )
}

function ColorMenuItem({
  color,
  label,
  selected,
  onSelect,
}: {
  color: string
  label: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem
      className={selected ? 'bg-accent-soft text-accent' : ''}
      onSelect={() => {
        onSelect()
      }}
    >
      <span className="flex size-4 items-center justify-center">
        {selected && <Check className="size-3.5" />}
      </span>
      <span
        className="size-4 rounded-sm border border-border shadow-sm"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
      <span className="ml-auto font-mono text-[10px] text-muted-foreground uppercase">
        {color}
      </span>
    </DropdownMenuItem>
  )
}
