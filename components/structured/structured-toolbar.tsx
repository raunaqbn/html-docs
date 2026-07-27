'use client'

import { useCallback, useRef, type ReactNode } from 'react'
import type { Editor } from '@tiptap/react'
import {
  captureStructuredSelection,
  changeStructuredBlockIndent,
  clearStructuredFormatting,
  restoreStructuredSelection,
  setStructuredBlockLineHeight,
  type StructuredSelectionBookmark,
} from '@html-docs/editor/structured/formatting'
import {
  canRunStructuredTableCommand,
  runStructuredTableCommand,
} from '@html-docs/editor/structured/table-commands'
import type { StructuredPageMode } from '@html-docs/editor/structured/types'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  ChevronDown,
  Code2,
  FileText,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Search,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Video,
  StretchHorizontal,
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

export interface StructuredToolbarState {
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  bulletList: boolean
  orderedList: boolean
  blockquote: boolean
  link: boolean
  inTable: boolean
  canUndo: boolean
  canRedo: boolean
  block: string
  textAlign: 'left' | 'center' | 'right' | 'justify'
  fontFamily: string
  fontSize: number
  lineHeight: string
  textColor: string
  backgroundColor: string
  wordCount: number
  characterCount: number
}

export const INITIAL_STRUCTURED_TOOLBAR_STATE: StructuredToolbarState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  bulletList: false,
  orderedList: false,
  blockquote: false,
  link: false,
  inTable: false,
  canUndo: false,
  canRedo: false,
  block: 'paragraph',
  textAlign: 'left',
  fontFamily: '',
  fontSize: 16,
  lineHeight: '1.72',
  textColor: '#1c1917',
  backgroundColor: 'transparent',
  wordCount: 0,
  characterCount: 0,
}

interface FontOption {
  label: string
  value: string
  preview: string
}

const FONT_GROUPS: Array<{ label: string; options: FontOption[] }> = [
  {
    label: 'Sans-serif',
    options: [
      { label: 'Default', value: '', preview: 'inherit' },
      {
        label: 'Inter',
        value: 'Inter',
        preview: 'Inter, ui-sans-serif, system-ui, sans-serif',
      },
      {
        label: 'Work Sans',
        value: 'Work Sans',
        preview: '"Work Sans", ui-sans-serif, system-ui, sans-serif',
      },
      {
        label: 'Arial',
        value: 'Arial',
        preview: 'Arial, Helvetica, sans-serif',
      },
      {
        label: 'Verdana',
        value: 'Verdana',
        preview: 'Verdana, sans-serif',
      },
    ],
  },
  {
    label: 'Serif',
    options: [
      {
        label: 'Charter',
        value: 'Charter',
        preview: 'Charter, Cambria, Georgia, serif',
      },
      { label: 'Georgia', value: 'Georgia', preview: 'Georgia, serif' },
      {
        label: 'Times New Roman',
        value: 'Times New Roman',
        preview: '"Times New Roman", Times, serif',
      },
    ],
  },
  {
    label: 'Monospace',
    options: [
      {
        label: 'JetBrains Mono',
        value: 'JetBrains Mono',
        preview: '"JetBrains Mono", ui-monospace, monospace',
      },
      {
        label: 'Courier New',
        value: 'Courier New',
        preview: '"Courier New", Courier, monospace',
      },
    ],
  },
]

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 24, 30, 36, 48, 60, 72, 96]

const TEXT_COLORS = [
  { label: 'Ink', value: '#1c1917' },
  { label: 'Gray', value: '#78716c' },
  { label: 'Red', value: '#b91c1c' },
  { label: 'Orange', value: '#c2410c' },
  { label: 'Amber', value: '#a16207' },
  { label: 'Green', value: '#15803d' },
  { label: 'Blue', value: '#1d4ed8' },
  { label: 'Purple', value: '#7e22ce' },
] as const

const HIGHLIGHT_COLORS = [
  { label: 'Citron', value: '#f2edc0' },
  { label: 'Yellow', value: '#fef08a' },
  { label: 'Green', value: '#dcfce7' },
  { label: 'Blue', value: '#dbeafe' },
  { label: 'Purple', value: '#f3e8ff' },
  { label: 'Red', value: '#fee2e2' },
] as const

const ALIGNMENT_OPTIONS = [
  { label: 'Align left', value: 'left', icon: AlignLeft },
  { label: 'Align center', value: 'center', icon: AlignCenter },
  { label: 'Align right', value: 'right', icon: AlignRight },
  { label: 'Justify', value: 'justify', icon: AlignJustify },
] as const

const LINE_HEIGHTS = [
  { label: 'Single', value: '1' },
  { label: 'Comfortable', value: '1.15' },
  { label: 'Spacious', value: '1.5' },
  { label: 'Double', value: '2' },
] as const

function ToolbarButton({
  active = false,
  disabled = false,
  label,
  onClick,
  children,
}: {
  active?: boolean
  disabled?: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      className="structured-toolbar-button"
      data-active={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function ToolbarGroup({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`structured-toolbar-group ${className}`}>
      <div className="structured-toolbar-group-controls">{children}</div>
      <span>{label}</span>
    </div>
  )
}

function ToolbarDivider({ className = '' }: { className?: string }) {
  return <span className={`structured-toolbar-separator ${className}`} />
}

function MenuItem({
  selected = false,
  onSelect,
  children,
}: {
  selected?: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <DropdownMenuItem
      className={selected ? 'bg-accent-soft text-foreground' : ''}
      onSelect={onSelect}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {selected && <Check className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </DropdownMenuItem>
  )
}

function setBlockType(editor: Editor, block: string) {
  const chain = editor.chain().focus()
  if (block === 'paragraph') chain.setParagraph().run()
  else if (block.startsWith('heading-')) {
    chain
      .setHeading({ level: Number(block.slice(-1)) as 1 | 2 | 3 })
      .run()
  } else if (block === 'blockquote') chain.toggleBlockquote().run()
  else if (block === 'codeBlock') chain.toggleCodeBlock().run()
}

interface StructuredToolbarProps {
  editor: Editor
  state: StructuredToolbarState
  zoom: number
  pageMode: StructuredPageMode
  onZoomChange: (zoom: number) => void
  onPageModeChange: (pageMode: StructuredPageMode) => void
  onUndo: () => void
  onRedo: () => void
  onFind: () => void
  onInsertTable: () => void
  onInsertMedia: (kind: 'image' | 'video' | 'embed') => void
  onInsertHtml: () => void
  onMoveBlock: (direction: -1 | 1) => void
}

export function StructuredToolbar({
  editor,
  state,
  zoom,
  pageMode,
  onZoomChange,
  onPageModeChange,
  onUndo,
  onRedo,
  onFind,
  onInsertTable,
  onInsertMedia,
  onInsertHtml,
  onMoveBlock,
}: StructuredToolbarProps) {
  const selectionBookmark = useRef<StructuredSelectionBookmark | null>(null)
  const rememberSelection = useCallback(() => {
    selectionBookmark.current = captureStructuredSelection(editor)
  }, [editor])
  const runWithSelection = useCallback(
    (command: () => void) => {
      restoreStructuredSelection(editor, selectionBookmark.current)
      selectionBookmark.current = null
      command()
    },
    [editor],
  )
  const activeFont =
    FONT_GROUPS.flatMap((group) => group.options).find(
      (option) => option.value === state.fontFamily,
    )?.label || (state.fontFamily || 'Default')
  const AlignmentIcon =
    ALIGNMENT_OPTIONS.find((option) => option.value === state.textAlign)?.icon ||
    AlignLeft

  return (
    <div
      className="structured-toolbar"
      aria-label="Document formatting"
      onMouseDownCapture={rememberSelection}
    >
      <ToolbarGroup label="history">
        <ToolbarButton label="Undo" disabled={!state.canUndo} onClick={onUndo}>
          <Undo2 />
        </ToolbarButton>
        <ToolbarButton label="Redo" disabled={!state.canRedo} onClick={onRedo}>
          <Redo2 />
        </ToolbarButton>
        <ToolbarButton label="Find and replace" onClick={onFind}>
          <Search />
        </ToolbarButton>
      </ToolbarGroup>

      <ToolbarDivider />

      <ToolbarGroup label="view" className="structured-toolbar-secondary">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-toolbar-zoom"
              onMouseDown={(event) => event.preventDefault()}
            >
              {Math.round(zoom * 100)}%
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((value) => (
              <MenuItem
                key={value}
                selected={zoom === value}
                onSelect={() => onZoomChange(value)}
              >
                {Math.round(value * 100)}%
              </MenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-page-mode"
              aria-label="Page format"
              title="Page format"
              onMouseDown={(event) => event.preventDefault()}
            >
              {pageMode === 'paged' ? <FileText /> : <StretchHorizontal />}
              <span>{pageMode === 'paged' ? 'Pages' : 'Pageless'}</span>
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <MenuItem
              selected={pageMode === 'paged'}
              onSelect={() => onPageModeChange('paged')}
            >
              <span className="flex items-center gap-2">
                <FileText className="size-4" />
                Pages
              </span>
            </MenuItem>
            <MenuItem
              selected={pageMode === 'pageless'}
              onSelect={() => onPageModeChange('pageless')}
            >
              <span className="flex items-center gap-2">
                <StretchHorizontal className="size-4" />
                Pageless
              </span>
            </MenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ToolbarGroup>

      <ToolbarDivider />

      <ToolbarGroup label="text">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-toolbar-block"
              onMouseDown={(event) => event.preventDefault()}
            >
              <span>
                {state.block === 'paragraph'
                  ? 'Normal text'
                  : state.block === 'blockquote'
                    ? 'Quote'
                    : state.block === 'codeBlock'
                      ? 'Code'
                      : state.block.replace('-', ' ')}
              </span>
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-48"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {[
              ['paragraph', 'Normal text'],
              ['heading-1', 'Heading 1'],
              ['heading-2', 'Heading 2'],
              ['heading-3', 'Heading 3'],
              ['blockquote', 'Quote'],
              ['codeBlock', 'Code block'],
            ].map(([value, label]) => (
              <MenuItem
                key={value}
                selected={state.block === value}
                onSelect={() =>
                  runWithSelection(() => setBlockType(editor, value))
                }
              >
                {label}
              </MenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-toolbar-font"
              onMouseDown={(event) => event.preventDefault()}
            >
              <span>{activeFont}</span>
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-[390px] w-56 overflow-y-auto"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {FONT_GROUPS.map((group, groupIndex) => (
              <DropdownMenuGroup key={group.label}>
                {groupIndex > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {group.label}
                </DropdownMenuLabel>
                {group.options.map((option) => (
                  <MenuItem
                    key={option.label}
                    selected={state.fontFamily === option.value}
                    onSelect={() => {
                      runWithSelection(() => {
                        if (option.value) {
                          editor.chain().focus().setFontFamily(option.value).run()
                        } else {
                          editor.chain().focus().unsetFontFamily().run()
                        }
                      })
                    }}
                  >
                    <span style={{ fontFamily: option.preview }}>
                      {option.label}
                    </span>
                  </MenuItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="structured-toolbar-size">
          <ToolbarButton
            label="Decrease font size"
            onClick={() =>
              editor
                .chain()
                .focus()
                .setFontSize(`${Math.max(8, state.fontSize - 1)}px`)
                .run()
            }
          >
            <Minus />
          </ToolbarButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
              type="button"
              className="structured-toolbar-size-value"
              aria-label="Font size"
              onMouseDown={(event) => event.preventDefault()}
              >
                {state.fontSize}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-72 overflow-y-auto"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              {FONT_SIZES.map((size) => (
                <MenuItem
                  key={size}
                  selected={state.fontSize === size}
                  onSelect={() =>
                    runWithSelection(() =>
                      editor.chain().focus().setFontSize(`${size}px`).run(),
                    )
                  }
                >
                  {size}
                </MenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolbarButton
            label="Increase font size"
            onClick={() =>
              editor
                .chain()
                .focus()
                .setFontSize(`${Math.min(96, state.fontSize + 1)}px`)
                .run()
            }
          >
            <Plus />
          </ToolbarButton>
        </div>
      </ToolbarGroup>

      <ToolbarDivider />

      <ToolbarGroup label="style">
        <ToolbarButton
          label="Bold"
          active={state.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={state.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic />
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          active={state.underline}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          active={state.strike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough />
        </ToolbarButton>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-color-trigger"
              aria-label="Text color"
              title="Text color"
              onMouseDown={(event) => event.preventDefault()}
            >
              <span>A</span>
              <i style={{ backgroundColor: state.textColor }} />
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-52"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <DropdownMenuLabel>Text color</DropdownMenuLabel>
            <MenuItem
              selected={!state.textColor || state.textColor === '#1c1917'}
              onSelect={() =>
                runWithSelection(() =>
                  editor.chain().focus().unsetColor().run(),
                )
              }
            >
              Default
            </MenuItem>
            <DropdownMenuSeparator />
            {TEXT_COLORS.map((color) => (
              <MenuItem
                key={color.value}
                selected={state.textColor === color.value}
                onSelect={() =>
                  runWithSelection(() =>
                    editor.chain().focus().setColor(color.value).run(),
                  )
                }
              >
                <span
                  className="size-4 rounded-sm border border-border"
                  style={{ backgroundColor: color.value }}
                />
                {color.label}
              </MenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-highlight-trigger"
              aria-label="Highlight color"
              title="Highlight color"
              onMouseDown={(event) => event.preventDefault()}
            >
              <span style={{ backgroundColor: state.backgroundColor }}>ab</span>
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-52"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <DropdownMenuLabel>Highlight color</DropdownMenuLabel>
            <MenuItem
              selected={
                !state.backgroundColor ||
                state.backgroundColor === 'transparent'
              }
              onSelect={() =>
                runWithSelection(() =>
                  editor.chain().focus().unsetBackgroundColor().run(),
                )
              }
            >
              Clear
            </MenuItem>
            <DropdownMenuSeparator />
            {HIGHLIGHT_COLORS.map((color) => (
              <MenuItem
                key={color.value}
                selected={state.backgroundColor === color.value}
                onSelect={() =>
                  runWithSelection(() =>
                    editor
                      .chain()
                      .focus()
                      .setBackgroundColor(color.value)
                      .run(),
                  )
                }
              >
                <span
                  className="size-4 rounded-sm border border-border"
                  style={{ backgroundColor: color.value }}
                />
                {color.label}
              </MenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ToolbarGroup>

      <ToolbarDivider />

      <ToolbarGroup label="insert">
        <ToolbarButton
          label="Link"
          active={state.link}
          onClick={() => {
            const href = window.prompt(
              'Link URL',
              editor.getAttributes('link').href || 'https://',
            )
            if (href === null) return
            if (href.trim()) {
              editor.chain().focus().setLink({ href: href.trim() }).run()
            } else {
              editor.chain().focus().unsetLink().run()
            }
          }}
        >
          <Link />
        </ToolbarButton>
        <ToolbarButton
          label="Bulleted list"
          active={state.bulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={state.orderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered />
        </ToolbarButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-insert-trigger"
              onMouseDown={(event) => event.preventDefault()}
            >
              <Plus />
              Insert
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <DropdownMenuItem onSelect={onInsertTable}>
              <Table2 />
              Table
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onInsertMedia('image')}>
              <ImageIcon />
              Image
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onInsertMedia('video')}>
              <Video />
              Video
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onInsertMedia('embed')}>
              <Code2 />
              Embed
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onInsertHtml}>
              <Code2 />
              HTML or SVG
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() =>
                editor.chain().focus().setHorizontalRule().run()
              }
            >
              <Minus />
              Divider
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                editor.chain().focus().toggleBlockquote().run()
              }
            >
              <Quote />
              Quote
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ToolbarGroup>

      <ToolbarDivider />

      <ToolbarGroup label="layout">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-button"
              aria-label="Text alignment"
              title="Text alignment"
              onMouseDown={(event) => event.preventDefault()}
            >
              <AlignmentIcon />
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {ALIGNMENT_OPTIONS.map((option) => {
              const Icon = option.icon
              return (
                <MenuItem
                  key={option.value}
                  selected={state.textAlign === option.value}
                  onSelect={() =>
                    runWithSelection(() =>
                      editor.chain().focus().setTextAlign(option.value).run(),
                    )
                  }
                >
                  <span className="flex items-center gap-2">
                    <Icon className="size-4" />
                    {option.label}
                  </span>
                </MenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="structured-toolbar-trigger structured-line-height"
              title="Line spacing"
              onMouseDown={(event) => event.preventDefault()}
            >
              {state.lineHeight === '1.72' ? 'Line' : state.lineHeight}
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <MenuItem
              selected={state.lineHeight === '1.72'}
              onSelect={() =>
                runWithSelection(() =>
                  setStructuredBlockLineHeight(editor, null),
                )
              }
            >
              Document default
            </MenuItem>
            {LINE_HEIGHTS.map((option) => (
              <MenuItem
                key={option.value}
                selected={state.lineHeight === option.value}
                onSelect={() =>
                  runWithSelection(() =>
                    setStructuredBlockLineHeight(editor, option.value),
                  )
                }
              >
                {option.label} ({option.value})
              </MenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <ToolbarButton
          label="Decrease indent"
          onClick={() => changeStructuredBlockIndent(editor, -40)}
        >
          <IndentDecrease />
        </ToolbarButton>
        <ToolbarButton
          label="Increase indent"
          onClick={() => changeStructuredBlockIndent(editor, 40)}
        >
          <IndentIncrease />
        </ToolbarButton>
        <ToolbarButton
          label="Clear formatting"
          onClick={() => clearStructuredFormatting(editor)}
        >
          <RemoveFormatting />
        </ToolbarButton>
      </ToolbarGroup>

      {state.inTable && (
        <>
          <ToolbarDivider />
          <ToolbarGroup label="table">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="structured-toolbar-trigger"
                  aria-label="Table actions"
                  title="Table actions (or right-click a cell)"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  <Table2 />
                  Table
                  <ChevronDown />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuLabel>Rows</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'addRowBefore')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'addRowBefore')
                  }
                >
                  Add row above
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'addRowAfter')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'addRowAfter')
                  }
                >
                  Add row below
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!canRunStructuredTableCommand(editor, 'deleteRow')}
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'deleteRow')
                  }
                >
                  Delete row
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Columns</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'addColumnBefore')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'addColumnBefore')
                  }
                >
                  Add column left
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'addColumnAfter')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'addColumnAfter')
                  }
                >
                  Add column right
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'deleteColumn')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'deleteColumn')
                  }
                >
                  Delete column
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'mergeCells')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'mergeCells')
                  }
                >
                  Merge cells
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!canRunStructuredTableCommand(editor, 'splitCell')}
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'splitCell')
                  }
                >
                  Split cell
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'toggleHeaderRow')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'toggleHeaderRow')
                  }
                >
                  Toggle header row
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={
                    !canRunStructuredTableCommand(editor, 'toggleHeaderColumn')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'toggleHeaderColumn')
                  }
                >
                  Toggle header column
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  disabled={
                    !canRunStructuredTableCommand(editor, 'deleteTable')
                  }
                  onSelect={() =>
                    runStructuredTableCommand(editor, 'deleteTable')
                  }
                >
                  <Trash2 />
                  Delete table
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </ToolbarGroup>
        </>
      )}

      <ToolbarDivider />

      <ToolbarGroup label="block">
        <ToolbarButton label="Move block up" onClick={() => onMoveBlock(-1)}>
          <ArrowUp />
        </ToolbarButton>
        <ToolbarButton label="Move block down" onClick={() => onMoveBlock(1)}>
          <ArrowDown />
        </ToolbarButton>
      </ToolbarGroup>
    </div>
  )
}
