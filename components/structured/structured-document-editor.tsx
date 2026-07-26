'use client'

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  EditorContent,
  useEditor,
  type Editor,
} from '@tiptap/react'
import Collaboration from '@tiptap/extension-collaboration'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  createStructuredExtensions,
  HtmlSvgBlock,
  Todo,
} from '@html-docs/editor/structured/schema'
import { sanitizeStructuredHtml } from '@html-docs/editor/structured/serializer'
import { applyStructuredCommandsToEditor } from '@html-docs/editor/structured/commands'
import type {
  StructuredCommand,
  StructuredDocumentProjection,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  CheckSquare,
  Code2,
  Heading1,
  Image as ImageIcon,
  Italic,
  Link,
  List,
  ListOrdered,
  GripVertical,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Undo2,
  Underline,
  Video,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useSupabaseStructuredDocument } from '@/hooks/use-supabase-structured-document'

export interface StructuredSelection {
  nodeId: string | null
  text: string
  from: number
  to: number
}

export interface StructuredAnnotation {
  id: string
  nodeId: string
  selectedText: string
  kind: 'comment' | 'highlight'
}

interface StructuredDocumentEditorProps {
  documentId: string
  title: string
  projection: StructuredDocumentProjection
  editable: boolean
  annotations?: StructuredAnnotation[]
  annotationsReady?: boolean
  onSelectionChange?: (selection: StructuredSelection) => void
  onContextMenu?: (selection: StructuredSelection & { x: number; y: number }) => void
  onAnnotationClick?: (annotationId: string, kind: StructuredAnnotation['kind']) => void
  onAnnotationStatusChange?: (detachedById: Record<string, boolean>) => void
}

export interface StructuredDocumentEditorHandle {
  applyProposal: (proposal: {
    commands: StructuredCommand[]
    targetChecks: StructuredTargetCheck[]
    acceptedCommandIndexes?: number[]
  }) => Promise<{
    applied: boolean
    appliedCommandIndexes: number[]
    conflicts: unknown[]
    theme: StructuredDocumentProjection['theme']
  }>
}

interface ToolbarState {
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  canUndo: boolean
  canRedo: boolean
  block: string
}

const INITIAL_TOOLBAR_STATE: ToolbarState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  canUndo: false,
  canRedo: false,
  block: 'paragraph',
}

function stopNodeViewEvent(event: Event) {
  event.preventDefault()
  event.stopPropagation()
}

const InteractiveTodo = Todo.extend({
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let currentNode = node
      const dom = document.createElement('div')
      dom.setAttribute('data-structured-todo', '')
      dom.setAttribute('data-checked', node.attrs.checked ? 'true' : 'false')

      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = Boolean(node.attrs.checked)
      checkbox.setAttribute('aria-label', 'Toggle to-do')

      const contentDOM = document.createElement('span')
      dom.append(checkbox, contentDOM)

      checkbox.addEventListener('change', () => {
        const position = typeof getPos === 'function' ? getPos() : undefined
        if (typeof position !== 'number') return
        editor
          .chain()
          .command(({ tr }) => {
            tr.setNodeMarkup(position, undefined, {
              ...currentNode.attrs,
              checked: checkbox.checked,
            })
            return true
          })
          .run()
      })

      return {
        dom,
        contentDOM,
        update(updatedNode: ProseMirrorNode) {
          if (updatedNode.type.name !== currentNode.type.name) return false
          currentNode = updatedNode
          checkbox.checked = Boolean(updatedNode.attrs.checked)
          dom.setAttribute(
            'data-checked',
            updatedNode.attrs.checked ? 'true' : 'false',
          )
          return true
        },
        stopEvent(event: Event) {
          return event.target === checkbox
        },
      }
    }
  },
})

/**
 * HTML/SVG is deliberately atomic and scriptless in structured documents.
 * The preview runs in a sandboxed iframe; source editing updates one node
 * attribute and therefore participates in the same collaborative undo stack.
 */
const InteractiveHtmlSvgBlock = HtmlSvgBlock.extend({
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let currentNode = node
      let sourceMode = currentNode.attrs.mode === 'source'

      const dom = document.createElement('div')
      dom.className = 'structured-html-node'
      dom.contentEditable = 'false'

      const controls = document.createElement('div')
      controls.className = 'structured-html-controls'
      const previewButton = document.createElement('button')
      previewButton.type = 'button'
      previewButton.textContent = 'Preview'
      const sourceButton = document.createElement('button')
      sourceButton.type = 'button'
      sourceButton.textContent = 'Source'
      controls.append(previewButton, sourceButton)

      const iframe = document.createElement('iframe')
      iframe.className = 'structured-html-preview'
      iframe.setAttribute('sandbox', '')
      iframe.title = 'Sandboxed HTML or SVG preview'

      const textarea = document.createElement('textarea')
      textarea.className = 'structured-html-source'
      textarea.spellcheck = false

      const updateMode = () => {
        previewButton.dataset.active = sourceMode ? 'false' : 'true'
        sourceButton.dataset.active = sourceMode ? 'true' : 'false'
        iframe.hidden = sourceMode
        textarea.hidden = !sourceMode
        iframe.srcdoc = sanitizeStructuredHtml(String(currentNode.attrs.source || ''))
        textarea.value = String(currentNode.attrs.source || '')
      }

      const writeAttributes = (attributes: Record<string, unknown>) => {
        const position = typeof getPos === 'function' ? getPos() : undefined
        if (typeof position !== 'number') return
        editor
          .chain()
          .command(({ tr }) => {
            tr.setNodeMarkup(position, undefined, {
              ...currentNode.attrs,
              ...attributes,
            })
            return true
          })
          .run()
      }

      previewButton.addEventListener('click', (event) => {
        stopNodeViewEvent(event)
        sourceMode = false
        writeAttributes({ mode: 'preview' })
        updateMode()
      })
      sourceButton.addEventListener('click', (event) => {
        stopNodeViewEvent(event)
        sourceMode = true
        writeAttributes({ mode: 'source' })
        updateMode()
        textarea.focus()
      })
      textarea.addEventListener('input', () => {
        writeAttributes({ source: textarea.value, mode: 'source' })
      })
      textarea.addEventListener('mousedown', (event) => event.stopPropagation())
      textarea.addEventListener('keydown', (event) => event.stopPropagation())

      dom.append(controls, iframe, textarea)
      updateMode()

      return {
        dom,
        update(updatedNode: ProseMirrorNode) {
          if (updatedNode.type.name !== currentNode.type.name) return false
          currentNode = updatedNode
          sourceMode = currentNode.attrs.mode === 'source'
          updateMode()
          return true
        },
        stopEvent(event: Event) {
          return dom.contains(event.target as globalThis.Node)
        },
      }
    }
  },
})

function toolbarState(editor: Editor): ToolbarState {
  let block = 'paragraph'
  if (editor.isActive('heading', { level: 1 })) block = 'heading-1'
  else if (editor.isActive('heading', { level: 2 })) block = 'heading-2'
  else if (editor.isActive('heading', { level: 3 })) block = 'heading-3'
  else if (editor.isActive('blockquote')) block = 'blockquote'
  else if (editor.isActive('codeBlock')) block = 'codeBlock'

  return {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    canUndo: editor.can().chain().focus().undo().run(),
    canRedo: editor.can().chain().focus().redo().run(),
    block,
  }
}

function selectedBlockId(source: Pick<Editor, 'state'>): string | null {
  const { $from } = source.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const id = $from.node(depth).attrs.id
    if (typeof id === 'string' && id) return id
  }
  return null
}

function findTextRangeInNode(
  node: ProseMirrorNode,
  nodePosition: number,
  selectedText: string,
): { from: number; to: number } | null {
  const offset = node.textContent.indexOf(selectedText)
  if (offset < 0 || !selectedText) return null

  const endOffset = offset + selectedText.length
  let textOffset = 0
  let from: number | null = null
  let to: number | null = null

  node.descendants((child, relativePosition) => {
    if (!child.isText || !child.text) return
    const childStart = textOffset
    const childEnd = childStart + child.text.length
    if (from === null && offset >= childStart && offset < childEnd) {
      from = nodePosition + 1 + relativePosition + (offset - childStart)
    }
    if (endOffset > childStart && endOffset <= childEnd) {
      to = nodePosition + 1 + relativePosition + (endOffset - childStart)
    }
    textOffset = childEnd
  })

  return from !== null && to !== null && to > from ? { from, to } : null
}

function moveSelectedTopLevelBlock(editor: Editor, direction: -1 | 1): boolean {
  const { $from } = editor.state.selection
  if ($from.depth < 1) return false
  const index = $from.index(0)
  const nextIndex = index + direction
  if (nextIndex < 0 || nextIndex >= editor.state.doc.childCount) return false

  const current = editor.state.doc.child(index)
  const sibling = editor.state.doc.child(nextIndex)
  const currentPosition = $from.before(1)
  const targetPosition =
    direction < 0
      ? currentPosition - sibling.nodeSize
      : currentPosition + sibling.nodeSize
  const transaction = editor.state.tr.delete(
    currentPosition,
    currentPosition + current.nodeSize,
  )
  transaction.insert(targetPosition, current)
  editor.view.dispatch(transaction.scrollIntoView())
  return true
}

function ToolbarButton({
  active,
  label,
  disabled,
  onClick,
  children,
}: {
  active?: boolean
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      className={cn(active && 'bg-accent text-accent-foreground')}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

const SLASH_COMMANDS = [
  { label: 'Heading 1', icon: Heading1, command: 'heading1' },
  { label: 'Bulleted list', icon: List, command: 'bulletList' },
  { label: 'Numbered list', icon: ListOrdered, command: 'orderedList' },
  { label: 'To-do', icon: CheckSquare, command: 'todo' },
  { label: 'Quote', icon: Quote, command: 'blockquote' },
  { label: 'Callout', icon: Quote, command: 'callout' },
  { label: 'Code block', icon: Code2, command: 'codeBlock' },
  { label: 'Divider', icon: Minus, command: 'divider' },
  { label: 'Table', icon: Table2, command: 'table' },
] as const

/**
 * Tables are block nodes, so inserting one directly from a list nests it in
 * the current list item. Lift the item first so the table becomes a sibling
 * block, matching the behavior of Notion's table command.
 */
export function insertStructuredTable(editor: Editor): boolean {
  const chain = editor.chain().focus()
  if (editor.isActive('listItem')) {
    chain.liftListItem('listItem')
  }
  return chain
    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    .run()
}

function runInsertCommand(editor: Editor, command: string) {
  const chain = editor.chain().focus()
  if (command === 'heading1') chain.toggleHeading({ level: 1 }).run()
  else if (command === 'bulletList') chain.toggleBulletList().run()
  else if (command === 'orderedList') chain.toggleOrderedList().run()
  else if (command === 'blockquote') chain.toggleBlockquote().run()
  else if (command === 'codeBlock') chain.toggleCodeBlock().run()
  else if (command === 'divider') chain.setHorizontalRule().run()
  else if (command === 'table') insertStructuredTable(editor)
  else if (command === 'todo') {
    chain.insertContent({ type: 'todo', attrs: { checked: false } }).run()
  } else if (command === 'callout') {
    chain
      .insertContent({
        type: 'callout',
        attrs: { tone: 'info' },
        content: [{ type: 'paragraph' }],
      })
      .run()
  }
}

function removeSlashAndRunInsertCommand(editor: Editor, command: string) {
  const { from } = editor.state.selection
  const slashPosition = from - 1

  if (
    slashPosition >= 0 &&
    editor.state.doc.textBetween(slashPosition, from) === '/'
  ) {
    editor
      .chain()
      .focus()
      .deleteRange({ from: slashPosition, to: from })
      .run()
  }

  runInsertCommand(editor, command)
}

export const StructuredDocumentEditor = forwardRef<
  StructuredDocumentEditorHandle,
  StructuredDocumentEditorProps
>(function StructuredDocumentEditor(
  {
    documentId,
    title,
    projection,
    editable,
    annotations = [],
    annotationsReady = false,
    onSelectionChange,
    onContextMenu,
    onAnnotationClick,
    onAnnotationStatusChange,
  },
  ref,
) {
  const [state, setState] = useState(INITIAL_TOOLBAR_STATE)
  const [slashOpen, setSlashOpen] = useState(false)
  const [activeSlashIndex, setActiveSlashIndex] = useState(0)
  const [documentTheme, setDocumentTheme] = useState(projection.theme)
  const [annotationRevision, setAnnotationRevision] = useState(0)
  const readinessRecorded = useRef(false)
  const annotationStatusRef = useRef('')
  const slashOpenRef = useRef(false)
  const activeSlashIndexRef = useRef(0)
  const structuredEditorRef = useRef<Editor | null>(null)
  const onSelectionChangeRef = useRef(onSelectionChange)
  const onContextMenuRef = useRef(onContextMenu)
  const onAnnotationClickRef = useRef(onAnnotationClick)
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange
    onContextMenuRef.current = onContextMenu
    onAnnotationClickRef.current = onAnnotationClick
  }, [onAnnotationClick, onContextMenu, onSelectionChange])
  const structuredSync = useSupabaseStructuredDocument({
    documentId,
    projection,
    editable,
  })
  const lastConnectionStatusRef = useRef(structuredSync.status)
  const effectiveEditable = structuredSync.editable
  const effectiveEditableRef = useRef(effectiveEditable)
  useEffect(() => {
    effectiveEditableRef.current = effectiveEditable
  }, [effectiveEditable])

  const openSlashMenu = useCallback(() => {
    slashOpenRef.current = true
    activeSlashIndexRef.current = 0
    setActiveSlashIndex(0)
    setSlashOpen(true)
  }, [])

  const closeSlashMenu = useCallback(() => {
    slashOpenRef.current = false
    setSlashOpen(false)
  }, [])

  const moveSlashSelection = useCallback((delta: number) => {
    const nextIndex =
      (activeSlashIndexRef.current + delta + SLASH_COMMANDS.length) %
      SLASH_COMMANDS.length
    activeSlashIndexRef.current = nextIndex
    setActiveSlashIndex(nextIndex)
  }, [])

  const setSlashSelection = useCallback((index: number) => {
    activeSlashIndexRef.current = index
    setActiveSlashIndex(index)
  }, [])

  const extensions = useMemo(
    () => [
      Collaboration.configure({
        document: structuredSync.ydoc,
        field: 'default',
      }),
      ...createStructuredExtensions({
        htmlBlockExtension: InteractiveHtmlSvgBlock,
        todoExtension: InteractiveTodo,
      }),
    ],
    [structuredSync.ydoc],
  )

  const updateSelection = useCallback((editor: Editor) => {
    setState(toolbarState(editor))
    const { from, to } = editor.state.selection
    onSelectionChangeRef.current?.({
      nodeId: selectedBlockId(editor),
      text: editor.state.doc.textBetween(from, to, ' '),
      from,
      to,
    })
  }, [])

  const editor = useEditor(
    {
      extensions,
      editable: effectiveEditable,
      immediatelyRender: false,
      editorProps: {
        attributes: {
          class: 'structured-prosemirror',
          'aria-label': title || 'Structured document',
        },
        handleKeyDown(view, event) {
          if (slashOpenRef.current) {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              event.stopPropagation()
              moveSlashSelection(1)
              return true
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              event.stopPropagation()
              moveSlashSelection(-1)
              return true
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              const activeEditor = structuredEditorRef.current
              if (!activeEditor) return true
              removeSlashAndRunInsertCommand(
                activeEditor,
                SLASH_COMMANDS[activeSlashIndexRef.current].command,
              )
              closeSlashMenu()
              return true
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              closeSlashMenu()
              return true
            }
          }

          if (
            effectiveEditableRef.current &&
            event.key === '/' &&
            view.state.selection.empty &&
            view.state.selection.$from.parent.textContent.length === 0
          ) {
            window.setTimeout(openSlashMenu, 0)
          } else if (event.key === 'Escape') {
            closeSlashMenu()
          }
          return false
        },
        handleDOMEvents: {
          contextmenu(view, event) {
            const { from, to } = view.state.selection
            const handleContextMenu = onContextMenuRef.current
            if (from === to || !handleContextMenu) return false
            event.preventDefault()
            handleContextMenu({
              nodeId: selectedBlockId(view),
              text: view.state.doc.textBetween(from, to, ' '),
              from,
              to,
              x: event.clientX,
              y: event.clientY,
            })
            return true
          },
          click(_view, event) {
            const element =
              event.target instanceof Element
                ? event.target.closest<HTMLElement>('[data-structured-anchor]')
                : null
            const annotationId = element?.dataset.structuredAnchor
            const handleAnnotationClick = onAnnotationClickRef.current
            if (!annotationId || !handleAnnotationClick) return false
            handleAnnotationClick(
              annotationId,
              element.dataset.anchorKind === 'highlight'
                ? 'highlight'
                : 'comment',
            )
            return true
          },
        },
      },
      onCreate: ({ editor }) => updateSelection(editor),
      onSelectionUpdate: ({ editor }) => updateSelection(editor),
      onTransaction: ({ editor }) => {
        setState(toolbarState(editor))
        setAnnotationRevision((revision) => revision + 1)
      },
      onBlur: closeSlashMenu,
    },
    [
      closeSlashMenu,
      extensions,
      moveSlashSelection,
      openSlashMenu,
      updateSelection,
    ],
  )
  const ready = structuredSync.ready

  useEffect(() => {
    structuredEditorRef.current = editor
    return () => {
      if (structuredEditorRef.current === editor) {
        structuredEditorRef.current = null
      }
    }
  }, [editor])

  useEffect(() => {
    if (
      !editor ||
      editor.isDestroyed ||
      editor.isEditable === effectiveEditable
    ) {
      return
    }
    // Permission discovery must not replace the collaboration editor. A
    // replacement briefly leaves two ProseMirror views attached to the same
    // Y.Doc and can make the old view resolve a selection against the new
    // document. Toggle the existing view instead.
    editor.setEditable(effectiveEditable)
  }, [editor, effectiveEditable])

  useEffect(() => {
    if (!editor || !ready || !effectiveEditable || !annotationsReady) return
    const markType = editor.schema.marks.structuredAnchor
    if (!markType) return

    const activeIds = new Set(annotations.map((annotation) => annotation.id))
    const existingIds = new Set<string>()
    const transaction = editor.state.tr

    editor.state.doc.descendants((node, position) => {
      if (!node.isText) return
      for (const mark of node.marks) {
        if (mark.type !== markType) continue
        const anchorId = String(mark.attrs.anchorId || '')
        if (anchorId && activeIds.has(anchorId)) {
          existingIds.add(anchorId)
        } else {
          transaction.removeMark(position, position + node.nodeSize, mark)
        }
      }
    })

    const detachedById: Record<string, boolean> = {}
    for (const annotation of annotations) {
      if (existingIds.has(annotation.id)) {
        detachedById[annotation.id] = false
        continue
      }

      let matched = false
      editor.state.doc.descendants((node, position) => {
        if (matched || node.attrs.id !== annotation.nodeId) return
        const range = findTextRangeInNode(
          node,
          position,
          annotation.selectedText,
        )
        if (!range) return
        transaction.addMark(
          range.from,
          range.to,
          markType.create({
            anchorId: annotation.id,
            kind: annotation.kind,
            detached: false,
          }),
        )
        matched = true
      })
      detachedById[annotation.id] = !matched
    }

    if (transaction.steps.length > 0) {
      transaction
        .setMeta('addToHistory', false)
        .setMeta('htmlDocsStructuredAnnotations', true)
      editor.view.dispatch(transaction)
    }

    const serializedStatus = JSON.stringify(detachedById)
    if (serializedStatus !== annotationStatusRef.current) {
      annotationStatusRef.current = serializedStatus
      onAnnotationStatusChange?.(detachedById)
    }
  }, [
    annotations,
    annotationsReady,
    annotationRevision,
    effectiveEditable,
    editor,
    onAnnotationStatusChange,
    ready,
  ])

  useEffect(() => {
    if (!ready || readinessRecorded.current) return
    readinessRecorded.current = true
    void fetch('/api/structured-editor-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId,
        type: 'editor_ready',
        detail: {
          schemaVersion: projection.schema_version,
          projectedAt: projection.projected_at,
        },
      }),
      keepalive: true,
    }).catch(() => {})
  }, [documentId, projection.projected_at, projection.schema_version, ready])

  useEffect(() => {
    const previous = lastConnectionStatusRef.current
    lastConnectionStatusRef.current = structuredSync.status
    if (
      structuredSync.status !== 'error' ||
      previous === 'error'
    ) {
      return
    }
    void fetch('/api/structured-editor-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId,
        type: 'sync_failure',
        detail: {
          previousStatus: previous,
          provider: 'supabase',
          message: structuredSync.errorMessage,
        },
      }),
      keepalive: true,
    }).catch(() => {})
  }, [
    documentId,
    structuredSync.errorMessage,
    structuredSync.status,
  ])

  useImperativeHandle(
    ref,
    () => ({
      async applyProposal(proposal) {
        if (!editor || !effectiveEditable) {
          return {
            applied: false,
            appliedCommandIndexes: [],
            conflicts: [{ message: 'The editor is not ready or is read-only.' }],
            theme: documentTheme,
          }
        }
        const result = await applyStructuredCommandsToEditor(
          editor,
          documentTheme,
          proposal.commands,
          proposal.targetChecks,
          proposal.acceptedCommandIndexes,
        )
        if (result.applied) setDocumentTheme(result.theme)
        return {
          applied: result.applied,
          appliedCommandIndexes: result.appliedCommandIndexes,
          conflicts: result.conflicts,
          theme: result.theme,
        }
      },
    }),
    [documentTheme, effectiveEditable, editor],
  )

  if (!ready && structuredSync.status === 'error') {
    return (
      <StructuredProjectionFallback
        projection={projection}
        title={title}
        message={
          structuredSync.errorMessage ||
          'Supabase synchronization is unavailable. Showing the latest durable copy read-only.'
        }
      />
    )
  }

  if (!editor || !ready) {
    return (
      <div className="flex min-h-[420px] items-center justify-center text-sm text-muted-foreground">
        Connecting to the Supabase document…
      </div>
    )
  }

  const promptForUrl = (kind: 'image' | 'video' | 'embed') => {
    const src = window.prompt(`${kind[0].toUpperCase()}${kind.slice(1)} URL`)
    if (!src?.trim()) return
    if (kind === 'image') {
      editor.chain().focus().setImage({ src: src.trim() }).run()
    } else {
      editor
        .chain()
        .focus()
        .insertContent({ type: kind, attrs: { src: src.trim() } })
        .run()
    }
  }

  const runHistoryCommand = (kind: 'undo' | 'redo') => {
    const applied =
      kind === 'undo'
        ? editor.chain().focus().undo().run()
        : editor.chain().focus().redo().run()
    const wasExpected = kind === 'undo' ? state.canUndo : state.canRedo
    if (applied || !wasExpected) return
    void fetch('/api/structured-editor-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentId,
        type: 'undo_failure',
        detail: { command: kind },
      }),
      keepalive: true,
    }).catch(() => {})
  }

  const insertHtml = () => {
    const source = window.prompt(
      'Paste HTML or SVG. Scripts are removed and the preview is sandboxed.',
      '<svg viewBox="0 0 320 120" xmlns="http://www.w3.org/2000/svg"><rect width="320" height="120" rx="16" fill="#ccfbf1"/><text x="160" y="68" text-anchor="middle" font-family="sans-serif">Editable SVG</text></svg>',
    )
    if (!source?.trim()) return
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'htmlBlock',
        attrs: { source: sanitizeStructuredHtml(source), mode: 'preview' },
      })
      .run()
  }

  return (
    <div
      className="structured-editor-shell"
      style={{
        '--structured-page': documentTheme.pageBackground,
        '--structured-paper': documentTheme.contentBackground,
        '--structured-ink': documentTheme.textColor,
        '--structured-muted': documentTheme.mutedColor,
        '--structured-accent': documentTheme.accentColor,
        '--structured-width': `${documentTheme.contentWidth}px`,
        '--structured-font': documentTheme.fontFamily,
        '--structured-heading-font': documentTheme.headingFontFamily,
      } as React.CSSProperties}
    >
      {structuredSync.status === 'error' && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
          {structuredSync.errorMessage ||
            'Supabase sync is reconnecting. Your local edits are queued.'}
        </div>
      )}
      {effectiveEditable && (
        <div className="structured-toolbar" aria-label="Document formatting">
          <ToolbarButton
            label="Undo"
            disabled={!state.canUndo}
            onClick={() => runHistoryCommand('undo')}
          >
            <Undo2 />
          </ToolbarButton>
          <ToolbarButton
            label="Redo"
            disabled={!state.canRedo}
            onClick={() => runHistoryCommand('redo')}
          >
            <Redo2 />
          </ToolbarButton>
          <span className="structured-toolbar-separator" />
          <select
            aria-label="Block type"
            value={state.block}
            onChange={(event) => {
              const value = event.target.value
              const chain = editor.chain().focus()
              if (value === 'paragraph') chain.setParagraph().run()
              else if (value.startsWith('heading-')) {
                chain
                  .setHeading({
                    level: Number(value.slice(-1)) as 1 | 2 | 3,
                  })
                  .run()
              } else if (value === 'blockquote') chain.toggleBlockquote().run()
              else if (value === 'codeBlock') chain.toggleCodeBlock().run()
            }}
          >
            <option value="paragraph">Paragraph</option>
            <option value="heading-1">Heading 1</option>
            <option value="heading-2">Heading 2</option>
            <option value="heading-3">Heading 3</option>
            <option value="blockquote">Quote</option>
            <option value="codeBlock">Code</option>
          </select>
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
          <span className="structured-toolbar-separator" />
          <ToolbarButton
            label="Bulleted list"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List />
          </ToolbarButton>
          <ToolbarButton
            label="Numbered list"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered />
          </ToolbarButton>
          <ToolbarButton
            label="Quote"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote />
          </ToolbarButton>
          <ToolbarButton
            label="Link"
            onClick={() => {
              const href = window.prompt(
                'Link URL',
                editor.getAttributes('link').href || 'https://',
              )
              if (href === null) return
              if (!href.trim()) editor.chain().focus().unsetLink().run()
              else editor.chain().focus().setLink({ href: href.trim() }).run()
            }}
          >
            <Link />
          </ToolbarButton>
          <ToolbarButton
            label="Divider"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <Minus />
          </ToolbarButton>
          <ToolbarButton
            label="Table"
            onClick={() => insertStructuredTable(editor)}
          >
            <Table2 />
          </ToolbarButton>
          <ToolbarButton label="Image" onClick={() => promptForUrl('image')}>
            <ImageIcon />
          </ToolbarButton>
          <ToolbarButton label="Video" onClick={() => promptForUrl('video')}>
            <Video />
          </ToolbarButton>
          <ToolbarButton label="Embed" onClick={() => promptForUrl('embed')}>
            <Code2 />
          </ToolbarButton>
          <ToolbarButton label="HTML or SVG" onClick={insertHtml}>
            <Code2 />
          </ToolbarButton>
          <span className="structured-toolbar-separator" />
          <ToolbarButton
            label="Move block up"
            onClick={() => moveSelectedTopLevelBlock(editor, -1)}
          >
            <ArrowUp />
          </ToolbarButton>
          <ToolbarButton
            label="Move block down"
            onClick={() => moveSelectedTopLevelBlock(editor, 1)}
          >
            <ArrowDown />
          </ToolbarButton>
        </div>
      )}

      <div className="structured-canvas">
        <div className="structured-paper">
          {effectiveEditable && (
            <DragHandle
              editor={editor}
              nested
              className="structured-drag-handle"
            >
              <button
                type="button"
                aria-label="Drag to reorder block"
                title="Drag to reorder block"
              >
                <GripVertical />
              </button>
            </DragHandle>
          )}
          <EditorContent editor={editor} />
          {slashOpen && effectiveEditable && (
            <div
              className="structured-slash-menu"
              role="menu"
              aria-label="Block commands"
              aria-activedescendant={`structured-slash-command-${SLASH_COMMANDS[activeSlashIndex].command}`}
            >
              {SLASH_COMMANDS.map((item, index) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.command}
                    id={`structured-slash-command-${item.command}`}
                    type="button"
                    role="menuitem"
                    data-active={index === activeSlashIndex}
                    tabIndex={-1}
                    onMouseEnter={() => setSlashSelection(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      removeSlashAndRunInsertCommand(editor, item.command)
                      closeSlashMenu()
                    }}
                  >
                    <Icon />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

export function StructuredProjectionFallback({
  projection,
  title,
  message,
}: {
  projection: StructuredDocumentProjection
  title: string
  message?: string
}) {
  return (
    <div className="flex h-full min-h-[520px] flex-col bg-muted/40">
      {message && (
        <div className="flex items-center justify-center gap-3 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <span>{message}</span>
          <button
            type="button"
            className="rounded border border-amber-300 bg-white px-2 py-1 font-medium hover:bg-amber-100"
            onClick={() => window.location.reload()}
          >
            Reconnect
          </button>
        </div>
      )}
      <iframe
        title={`${title} — latest saved copy`}
        srcDoc={projection.compiled_html}
        sandbox=""
        className="min-h-[520px] flex-1 border-0 bg-white"
      />
    </div>
  )
}
