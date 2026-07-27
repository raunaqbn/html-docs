import type { JSONContent } from '@tiptap/core'

export const STRUCTURED_SCHEMA_VERSION = 1

export type EditorEngine = 'regions' | 'structured'
export type StructuredPageMode = 'paged' | 'pageless'

export interface StructuredDocumentTheme {
  pageMode: StructuredPageMode
  pageBackground: string
  contentBackground: string
  textColor: string
  mutedColor: string
  accentColor: string
  fontFamily: string
  headingFontFamily: string
  contentWidth: number
}

export const STRUCTURED_PAGE_WIDTH = 1080
export const PREVIOUS_STRUCTURED_PAGE_WIDTH = 960
export const LEGACY_STRUCTURED_PAGE_WIDTH = 760
export const STANDARD_STRUCTURED_PAGE_WIDTH = 816

export const DEFAULT_STRUCTURED_THEME: StructuredDocumentTheme = {
  pageMode: 'paged',
  pageBackground: '#f5f5f4',
  contentBackground: '#ffffff',
  textColor: '#1c1917',
  mutedColor: '#78716c',
  accentColor: '#0f766e',
  fontFamily:
    'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  headingFontFamily:
    'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  contentWidth: STRUCTURED_PAGE_WIDTH,
}

/**
 * Structured documents created during the first editor pilots used 760px and
 * 816px pages. Upgrade those defaults to the roomier desktop page while
 * preserving every explicitly wider/custom layout.
 */
export function normalizeStructuredTheme(
  theme?: Partial<StructuredDocumentTheme> | null,
): StructuredDocumentTheme {
  const normalized = {
    ...DEFAULT_STRUCTURED_THEME,
    ...(theme || {}),
  }
  if (
    normalized.contentWidth === LEGACY_STRUCTURED_PAGE_WIDTH ||
    normalized.contentWidth === STANDARD_STRUCTURED_PAGE_WIDTH ||
    normalized.contentWidth === PREVIOUS_STRUCTURED_PAGE_WIDTH
  ) {
    normalized.contentWidth = STRUCTURED_PAGE_WIDTH
  }
  normalized.pageMode =
    normalized.pageMode === 'pageless' ? 'pageless' : 'paged'
  return normalized
}

export interface StructuredDocumentProjection {
  document_id: string
  schema_version: number
  content: JSONContent
  theme: StructuredDocumentTheme
  compiled_html: string
  plain_text: string
  room_id: string
  /** Base64-encoded latest merged Yjs snapshot stored in Supabase. */
  yjs_state?: string | null
  yjs_updated_at?: string | null
  /** Deprecated compatibility field from the original Liveblocks pilot. */
  liveblocks_updated_at: string | null
  projected_at: string
  created_at?: string
  updated_at?: string
}

export interface StructuredTargetCheck {
  nodeId: string
  expectedTextHash?: string
  expectedAttributes?: Record<string, unknown>
}

export interface ReplaceText {
  type: 'replace_text'
  nodeId: string
  text: string
  from?: number
  to?: number
}

export interface InsertNodes {
  type: 'insert_nodes'
  anchorNodeId: string
  position: 'before' | 'after' | 'inside_start' | 'inside_end'
  nodes: JSONContent[]
}

export interface DeleteNodes {
  type: 'delete_nodes'
  nodeIds: string[]
}

export interface MoveNode {
  type: 'move_node'
  nodeId: string
  anchorNodeId: string
  position: 'before' | 'after'
}

export interface SetNodeType {
  type: 'set_node_type'
  nodeId: string
  nodeType: string
  attributes?: Record<string, unknown>
}

export const STRUCTURED_INLINE_MARK_TYPES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'textStyle',
] as const

export type StructuredInlineMarkType =
  (typeof STRUCTURED_INLINE_MARK_TYPES)[number]

export interface StructuredMark {
  type: StructuredInlineMarkType
  attrs?: {
    href?: string
    target?: '_blank' | null
    color?: string
    backgroundColor?: string
    fontFamily?: string
    fontSize?: string
    lineHeight?: string
  }
}

export interface SetMarks {
  type: 'set_marks'
  nodeId: string
  from: number
  to: number
  add?: StructuredMark[]
  remove?: StructuredInlineMarkType[]
}

export interface SetNodeAttributes {
  type: 'set_node_attributes'
  nodeId: string
  attributes: Record<string, unknown>
}

export interface SetDocumentTheme {
  type: 'set_document_theme'
  theme: Partial<StructuredDocumentTheme>
}

/**
 * Explicit whole-document transformation. Keeping this as one command makes
 * preview, collaborative undo, and recovery semantics unambiguous.
 */
export interface ReplaceDocument {
  type: 'replace_document'
  content: JSONContent
  theme?: Partial<StructuredDocumentTheme>
}

export type StructuredCommand =
  | ReplaceText
  | InsertNodes
  | DeleteNodes
  | MoveNode
  | SetNodeType
  | SetMarks
  | SetNodeAttributes
  | SetDocumentTheme
  | ReplaceDocument

export type TransactionProposalStatus =
  | 'pending'
  | 'accepted'
  | 'partially_accepted'
  | 'rejected'
  | 'conflicted'

export interface TransactionProposal {
  id: string
  documentId: string
  targetChecks: StructuredTargetCheck[]
  commands: StructuredCommand[]
  explanation: string
  status: TransactionProposalStatus
  model?: string | null
  promptReference?: string | null
  createdAt?: string
  resolvedAt?: string | null
}

function newNodeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function createInitialStructuredContent(): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: newNodeId(), textAlign: null },
      },
    ],
  }
}
