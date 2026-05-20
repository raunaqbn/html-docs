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
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  ChevronDown,
  Check,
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
  onUndo?: () => void
  onRedo?: () => void
}

export function DocumentToolbar({ onUndo, onRedo }: DocumentToolbarProps) {
  // Track the most recently picked font so the trigger button reflects
  // the user's choice. We don't try to read the current selection's
  // computed font (cross-shadow-DOM hassle); this is a fire-and-forget
  // label that resets when the user picks again.
  const [activeFontLabel, setActiveFontLabel] = useState<string>(DEFAULT_FONT_LABEL)
  const [activeZoom, setActiveZoom] = useState<string>('100%')
  const [activeBlockLabel, setActiveBlockLabel] = useState<string>('Normal text')
  const [activeTextColor, setActiveTextColor] = useState<string>(DEFAULT_TEXT_COLOR)
  const [activeHighlightColor, setActiveHighlightColor] = useState<string>(DEFAULT_HIGHLIGHT_COLOR)
  const savedSelectionRef = useRef<SavedEditorSelection | null>(null)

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
    restoreSelection()

    try {
      return document.execCommand(command, false, value)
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

  const applyBlockFormat = (label: string, value: string) => {
    handleFormat('formatBlock', value)
    setActiveBlockLabel(label)
  }

  const applyZoom = (zoom: string) => {
    setActiveZoom(zoom)
  }

  return (
    <div className="overflow-x-auto scrollbar-hide">
      <div
        className="flex items-center gap-0.5 px-2 sm:px-3 py-1.5 border-b border-border bg-muted min-w-max"
        onPointerDownCapture={saveSelection}
      >
        {/* Undo/Redo */}
        <ToolbarButton onClick={onUndo} title="Undo (Ctrl+Z)">
          <Undo2 className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={onRedo} title="Redo (Ctrl+Y)">
          <Redo2 className="size-4" />
        </ToolbarButton>
        <ToolbarDivider />

        {/* Zoom - hidden on mobile */}
        <div className="hidden sm:block">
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
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Heading styles */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors min-w-[80px] sm:min-w-[100px] justify-between text-foreground">
              <span className="truncate">{activeBlockLabel}</span>
              <ChevronDown className="size-3 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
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

        <ToolbarDivider />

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

        <ToolbarDivider className="hidden md:block" />

        {/* Font size */}
        <div className="flex items-center">
          <button 
            onClick={() => handleFormat('decreaseFontSize')}
            className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
          >
            −
          </button>
          <span className="px-2 py-1 text-sm min-w-[32px] text-center border border-border rounded bg-card text-foreground">
            11
          </span>
          <button 
            onClick={() => handleFormat('increaseFontSize')}
            className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
          >
            +
          </button>
        </div>

        <ToolbarDivider />

        {/* Text formatting */}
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

        <ToolbarDivider />

        {/* Link */}
        <ToolbarButton onClick={handleLink} title="Insert link (Ctrl+K)">
          <Link2 className="size-4" />
        </ToolbarButton>

        <ToolbarDivider className="hidden sm:block" />

        {/* Alignment - hidden on mobile */}
        <div className="hidden sm:flex items-center gap-0.5">
          <ToolbarButton onClick={() => handleFormat('justifyLeft')} title="Align left">
            <AlignLeft className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('justifyCenter')} title="Align center">
            <AlignCenter className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('justifyRight')} title="Align right">
            <AlignRight className="size-4" />
          </ToolbarButton>
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Lists */}
        <ToolbarButton onClick={() => handleFormat('insertUnorderedList')} title="Bulleted list">
          <List className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={() => handleFormat('insertOrderedList')} title="Numbered list">
          <ListOrdered className="size-4" />
        </ToolbarButton>

        <ToolbarDivider className="hidden sm:block" />

        {/* Indentation - hidden on mobile */}
        <div className="hidden sm:flex items-center gap-0.5">
          <ToolbarButton onClick={() => handleFormat('outdent')} title="Decrease indent">
            <IndentDecrease className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('indent')} title="Increase indent">
            <IndentIncrease className="size-4" />
          </ToolbarButton>
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Clear formatting */}
        <ToolbarButton onClick={() => handleFormat('removeFormat')} title="Clear formatting" className="hidden sm:flex">
          <RemoveFormatting className="size-4" />
        </ToolbarButton>
      </div>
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
  return <div className={`w-px h-5 bg-border mx-1 shrink-0 ${className}`} />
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
