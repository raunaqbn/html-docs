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
import { TextSelection } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import {
  createStructuredExtensions,
  HtmlSvgBlock,
  Todo,
} from '@html-docs/editor/structured/schema'
import {
  createStructuredHtmlPreviewDocument,
  sanitizeStructuredHtml,
} from '@html-docs/editor/structured/serializer'
import { applyStructuredCommandsToEditor } from '@html-docs/editor/structured/commands'
import { repairLegacyStructuredLineBreaks } from '@html-docs/editor/structured/formatting'
import type {
  StructuredCommand,
  StructuredDocumentProjection,
  StructuredPageMode,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import {
  CheckSquare,
  Code2,
  Heading1,
  List,
  ListOrdered,
  GripVertical,
  Minus,
  Quote,
  Table2,
} from 'lucide-react'
import { useSupabaseStructuredDocument } from '@/hooks/use-supabase-structured-document'
import {
  INITIAL_STRUCTURED_TOOLBAR_STATE,
  StructuredToolbar,
  type StructuredToolbarState,
} from '@/components/structured/structured-toolbar'
import { StructuredFindReplace } from '@/components/structured/structured-find-replace'
import { StructuredTableContextMenu } from '@/components/structured/structured-table-context-menu'
import { toast } from 'sonner'

export interface StructuredSelection {
  nodeId: string | null
  text: string
  from: number
  to: number
  /** Character offsets inside nodeId, used by Docsmith set_marks commands. */
  blockFrom?: number
  blockTo?: number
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
  resolveAgentCursorTarget: (
    nodeId: string | null,
    range?: { from: number; to: number },
  ) => {
    element: HTMLElement
    container: HTMLElement
    rects?: DOMRect[]
  } | null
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
      let cleanupResize: (() => void) | null = null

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

      const resizeHandle = document.createElement('button')
      resizeHandle.type = 'button'
      resizeHandle.className = 'structured-html-resize-handle'
      resizeHandle.setAttribute('aria-label', 'Resize HTML or SVG preview')
      resizeHandle.title = 'Drag to resize'

      const applyDimensions = () => {
        const width = Number(currentNode.attrs.width)
        const height = Number(currentNode.attrs.height)
        dom.style.width =
          Number.isFinite(width) && width > 0
            ? `min(100%, ${Math.round(width)}px)`
            : '100%'
        iframe.style.height =
          Number.isFinite(height) && height > 0
            ? `${Math.round(height)}px`
            : '280px'
      }

      const updateMode = () => {
        previewButton.dataset.active = sourceMode ? 'false' : 'true'
        sourceButton.dataset.active = sourceMode ? 'true' : 'false'
        iframe.hidden = sourceMode
        textarea.hidden = !sourceMode
        resizeHandle.hidden = sourceMode
        const source = String(currentNode.attrs.source || '')
        iframe.setAttribute(
          'scrolling',
          /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(source) ? 'no' : 'auto',
        )
        iframe.srcdoc = createStructuredHtmlPreviewDocument(
          source,
        )
        textarea.value = source
        applyDimensions()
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

      resizeHandle.addEventListener('pointerdown', (event) => {
        stopNodeViewEvent(event)
        cleanupResize?.()

        const startX = event.clientX
        const startY = event.clientY
        const startWidth = dom.getBoundingClientRect().width
        const startHeight = iframe.getBoundingClientRect().height
        const parentWidth =
          dom.parentElement?.getBoundingClientRect().width || startWidth

        const onPointerMove = (moveEvent: PointerEvent) => {
          const width = Math.min(
            parentWidth,
            Math.max(160, startWidth + moveEvent.clientX - startX),
          )
          const height = Math.min(
            1200,
            Math.max(100, startHeight + moveEvent.clientY - startY),
          )
          dom.style.width = `${Math.round(width)}px`
          iframe.style.height = `${Math.round(height)}px`
        }
        const finishResize = (upEvent: PointerEvent) => {
          const width = Math.min(
            parentWidth,
            Math.max(160, startWidth + upEvent.clientX - startX),
          )
          const height = Math.min(
            1200,
            Math.max(100, startHeight + upEvent.clientY - startY),
          )
          cleanupResize?.()
          writeAttributes({
            width: Math.round(width),
            height: Math.round(height),
          })
        }
        cleanupResize = function removeResizeListeners() {
          document.removeEventListener('pointermove', onPointerMove)
          document.removeEventListener('pointerup', finishResize)
          document.removeEventListener('pointercancel', removeResizeListeners)
          cleanupResize = null
        }
        document.addEventListener('pointermove', onPointerMove)
        document.addEventListener('pointerup', finishResize, { once: true })
        document.addEventListener('pointercancel', cleanupResize, { once: true })
      })

      dom.append(controls, iframe, textarea, resizeHandle)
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
        destroy() {
          cleanupResize?.()
        },
      }
    }
  },
})

function toolbarState(editor: Editor): StructuredToolbarState {
  let block = 'paragraph'
  if (editor.isActive('heading', { level: 1 })) block = 'heading-1'
  else if (editor.isActive('heading', { level: 2 })) block = 'heading-2'
  else if (editor.isActive('heading', { level: 3 })) block = 'heading-3'
  else if (editor.isActive('blockquote')) block = 'blockquote'
  else if (editor.isActive('codeBlock')) block = 'codeBlock'

  const textStyle = editor.getAttributes('textStyle')
  const blockAttributes = editor.isActive('heading')
    ? editor.getAttributes('heading')
    : editor.getAttributes('paragraph')
  const fontSize = Number.parseInt(String(textStyle.fontSize || '16'), 10)
  const text = editor.state.doc.textContent
  const trimmedText = text.trim()

  return {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    blockquote: editor.isActive('blockquote'),
    link: editor.isActive('link'),
    inTable: editor.isActive('table'),
    canUndo: editor.can().chain().focus().undo().run(),
    canRedo: editor.can().chain().focus().redo().run(),
    block,
    textAlign:
      blockAttributes.textAlign === 'center' ||
      blockAttributes.textAlign === 'right' ||
      blockAttributes.textAlign === 'justify'
        ? blockAttributes.textAlign
        : 'left',
    fontFamily:
      typeof textStyle.fontFamily === 'string' ? textStyle.fontFamily : '',
    fontSize: Number.isFinite(fontSize) ? fontSize : 16,
    lineHeight:
      typeof blockAttributes.lineHeight === 'string'
        ? blockAttributes.lineHeight
        : '1.72',
    textColor:
      typeof textStyle.color === 'string' ? textStyle.color : '#1c1917',
    backgroundColor:
      typeof textStyle.backgroundColor === 'string'
        ? textStyle.backgroundColor
        : 'transparent',
    wordCount: trimmedText ? trimmedText.split(/\s+/u).length : 0,
    characterCount: text.length,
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
  const [state, setState] = useState(INITIAL_STRUCTURED_TOOLBAR_STATE)
  const [slashOpen, setSlashOpen] = useState(false)
  const [activeSlashIndex, setActiveSlashIndex] = useState(0)
  const [findOpen, setFindOpen] = useState(false)
  const [tableContextMenu, setTableContextMenu] = useState<{
    x: number
    y: number
  } | null>(null)
  const [editorZoom, setEditorZoom] = useState(1)
  const [documentTheme, setDocumentTheme] = useState(projection.theme)
  const [annotationRevision, setAnnotationRevision] = useState(0)
  const readinessRecorded = useRef(false)
  const legacyLineBreaksChecked = useRef(false)
  const annotationStatusRef = useRef('')
  const slashOpenRef = useRef(false)
  const activeSlashIndexRef = useRef(0)
  const structuredEditorRef = useRef<Editor | null>(null)
  const structuredCanvasRef = useRef<HTMLDivElement | null>(null)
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
    const nodeId = selectedBlockId(editor)
    let blockStart: number | null = null
    let blockSize = 0
    if (nodeId) {
      editor.state.doc.descendants((node, position) => {
        if (blockStart === null && node.attrs.id === nodeId) {
          blockStart = position + 1
          blockSize = node.content.size
          return false
        }
        return blockStart === null
      })
    }
    onSelectionChangeRef.current?.({
      nodeId,
      text: editor.state.doc.textBetween(from, to, ' '),
      from,
      to,
      blockFrom:
        blockStart === null
          ? undefined
          : Math.max(0, Math.min(blockSize, from - blockStart)),
      blockTo:
        blockStart === null
          ? undefined
          : Math.max(0, Math.min(blockSize, to - blockStart)),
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
          spellcheck: 'true',
          autocapitalize: 'sentences',
        },
        handleKeyDown(view, event) {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLocaleLowerCase() === 'f'
          ) {
            event.preventDefault()
            event.stopPropagation()
            setFindOpen(true)
            return true
          }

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
            const { selection } = view.state
            const { from, to } = selection
            const target =
              event.target instanceof Element
                ? event.target.closest('td, th')
                : null
            const isCellSelection = selection instanceof CellSelection

            if (
              effectiveEditableRef.current &&
              target &&
              (isCellSelection || from === to)
            ) {
              event.preventDefault()
              event.stopPropagation()

              // Target the cell under the pointer for a normal right-click.
              // Preserve a multi-cell selection so Merge Cells can act on
              // the selected rectangle.
              if (!isCellSelection) {
                const hit = view.posAtCoords({
                  left: event.clientX,
                  top: event.clientY,
                })
                if (hit) {
                  view.dispatch(
                    view.state.tr.setSelection(
                      TextSelection.near(view.state.doc.resolve(hit.pos)),
                    ),
                  )
                }
              }

              setTableContextMenu({
                x: event.clientX,
                y: event.clientY,
              })
              return true
            }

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
    if (
      !editor ||
      editor.isDestroyed ||
      !ready ||
      !effectiveEditable ||
      legacyLineBreaksChecked.current
    ) {
      return
    }
    legacyLineBreaksChecked.current = true
    repairLegacyStructuredLineBreaks(editor)
  }, [editor, effectiveEditable, ready])

  useEffect(() => {
    if (
      !editor ||
      editor.isDestroyed ||
      !ready ||
      !effectiveEditable ||
      !annotationsReady
    ) {
      return
    }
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
      resolveAgentCursorTarget(nodeId, range) {
        if (!editor || !structuredCanvasRef.current) return null

        const selector = nodeId
          ? `[data-id="${CSS.escape(nodeId)}"], [data-node-id="${CSS.escape(nodeId)}"]`
          : '[data-id], [data-node-id]'
        let element =
          editor.view.dom.querySelector<HTMLElement>(selector)

        // Custom NodeViews do not automatically copy ProseMirror attributes
        // onto their root DOM node. Resolve them through the live editor
        // position so Docsmith can still point at todos, embeds, and HTML.
        let position: number | null = null
        let nodeSize = 0
        if (nodeId) {
          editor.state.doc.descendants((node, pos) => {
            if (position === null && node.attrs.id === nodeId) {
              position = pos
              nodeSize = node.content.size
              return false
            }
            return position === null
          })
        }
        if (!element && position !== null) {
          const nodeDom = editor.view.nodeDOM(position)
          if (nodeDom instanceof HTMLElement) element = nodeDom
        }

        if (!element && !nodeId) {
          element = editor.view.dom.firstElementChild as HTMLElement | null
        }
        if (!element) return null
        let rects: DOMRect[] | undefined
        if (range && position !== null && range.to > range.from) {
          try {
            const start = position + 1 + Math.max(0, Math.min(nodeSize, range.from))
            const end = position + 1 + Math.max(0, Math.min(nodeSize, range.to))
            const startDom = editor.view.domAtPos(start)
            const endDom = editor.view.domAtPos(end)
            const domRange = document.createRange()
            domRange.setStart(startDom.node, startDom.offset)
            domRange.setEnd(endDom.node, endDom.offset)
            rects = Array.from(domRange.getClientRects())
          } catch {
            rects = undefined
          }
        }
        return {
          element,
          container: structuredCanvasRef.current,
          rects,
        }
      },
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
        attrs: {
          source: sanitizeStructuredHtml(source),
          mode: 'preview',
          width: 480,
          height: 280,
        },
      })
      .run()
  }

  const changePageMode = async (pageMode: StructuredPageMode) => {
    if (pageMode === documentTheme.pageMode) return
    const previousTheme = documentTheme
    setDocumentTheme((current) => ({ ...current, pageMode }))
    try {
      const response = await fetch(
        `/api/structured-documents/${documentId}/state`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pageMode }),
        },
      )
      const payload = (await response.json().catch(() => null)) as {
        theme?: StructuredDocumentProjection['theme']
        error?: string
      } | null
      if (!response.ok || !payload?.theme) {
        throw new Error(payload?.error || 'The page format could not be saved.')
      }
      setDocumentTheme(payload.theme)
    } catch (error) {
      setDocumentTheme(previousTheme)
      toast.error(
        error instanceof Error
          ? error.message
          : 'The page format could not be saved.',
      )
    }
  }

  return (
    <div
      className="structured-editor-shell"
      data-page-mode={documentTheme.pageMode}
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
        <StructuredToolbar
          editor={editor}
          state={state}
          zoom={editorZoom}
          pageMode={documentTheme.pageMode}
          onZoomChange={setEditorZoom}
          onPageModeChange={(pageMode) => void changePageMode(pageMode)}
          onUndo={() => runHistoryCommand('undo')}
          onRedo={() => runHistoryCommand('redo')}
          onFind={() => setFindOpen(true)}
          onInsertTable={() => insertStructuredTable(editor)}
          onInsertMedia={promptForUrl}
          onInsertHtml={insertHtml}
          onMoveBlock={(direction) =>
            moveSelectedTopLevelBlock(editor, direction)
          }
        />
      )}

      <StructuredFindReplace
        editor={editor}
        open={findOpen}
        onClose={() => setFindOpen(false)}
      />

      {tableContextMenu && (
        <StructuredTableContextMenu
          editor={editor}
          x={tableContextMenu.x}
          y={tableContextMenu.y}
          onClose={() => setTableContextMenu(null)}
        />
      )}

      <div ref={structuredCanvasRef} className="structured-canvas">
        <div
          className="structured-paper"
          style={{ zoom: editorZoom } as React.CSSProperties}
        >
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
      <div className="structured-statusbar" aria-label="Document status">
        <span>
          {state.wordCount.toLocaleString()} words ·{' '}
          {state.characterCount.toLocaleString()} characters
        </span>
        <span>
          {structuredSync.status === 'saving'
            ? 'Saving…'
            : structuredSync.status === 'connected'
              ? 'Saved · Supabase collaboration on'
              : structuredSync.status === 'connecting'
                ? 'Connecting…'
                : 'Reconnecting…'}
        </span>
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
