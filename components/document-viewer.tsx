'use client'

import { useState, useCallback, useRef, useEffect, useMemo, Component, Suspense, lazy, type ReactNode, type ErrorInfo } from 'react'
import dynamic from 'next/dynamic'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Download, History, MessageSquare, Clock, FileText, Menu, Share2, LogOut, User, Presentation, Eye, Monitor, Smartphone, X as XIcon, Wand2, Loader2, Pencil, Trash2, Globe, RefreshCw, PanelLeftOpen, Settings, MessageCircleQuestion, CheckCircle2, AlertTriangle, CloudOff, LockKeyhole } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  ShadowDomViewer,
  type RegionInputActivity,
} from '@/components/shadow-dom-viewer'
import { BlockControls } from '@/components/block-controls'
import { BlockMenu } from '@/components/blocks/block-menu'
import { SlashCommandMenu } from '@/components/blocks/slash-command-menu'
import { useSlashTrigger } from '@/components/blocks/use-slash-trigger'
import { useBlockKeymap } from '@/components/blocks/use-block-keymap'
import type { BlockType, BlockTypeId } from '@/components/blocks/block-types'
import { BLOCK_TYPES } from '@/components/blocks/block-types'
import type {
  TableCommand,
  TableCommandChange,
  TableContext,
} from '@html-docs/editor/runtime/table-operations'
import { resolveSplitBlockTags } from '@html-docs/editor/runtime/split-block'
import {
  normalizeShellHtml,
  optimisticConvertShell,
  shellHtmlEquivalent,
} from '@html-docs/editor/runtime/shell-html'
import { useBlockHover } from '@/hooks/use-block-hover'
import { useIsMobile } from '@/hooks/use-mobile'
import { Room } from '@/components/collaboration/room'
import { Avatars, CollaboratorsList } from '@/components/collaboration/presence'
import { Cursors, useCursorTracking } from '@/components/collaboration/cursors'
import type { AttachedSource } from '@/components/chat/source-picker'
import { DocsmithCursorLayer } from '@/components/docsmith/agent-cursor-overlay'
import { useDocsmithCursor } from '@/hooks/use-docsmith-cursor'
import { DocsmithPaperclipMark } from '@/components/docsmith/docsmith-character'
import { SidePanelResizer } from '@/components/side-panel-resizer'
import { LoadingFallback } from '@/components/collaboration/room'
import { createComment, getDocumentComments, type Comment } from '@/lib/actions/comments'
import {
  createHighlight,
  getHighlights,
  deleteHighlight,
  type Highlight,
} from '@/lib/actions/highlights'
import { ContextMenu } from '@/components/context-menu'
import { CommentInputDialog } from '@/components/comment-input-dialog'
// SuggestionPanel removed — Suggest Edits was non-functional and confused
// users. Re-introduce when there's an actual suggest-edits flow worth
// shipping, including server actions for accept/reject and a real auth
// model. The component still exists at components/suggestions/suggestion-panel.tsx.
// import { SuggestionPanel } from '@/components/suggestions/suggestion-panel'
import { DocumentToolbar } from '@/components/document-toolbar'
import { LeftPane } from '@/components/left-pane'
import { ViewStats } from '@/components/view-stats'
import { FeedbackButton } from '@/components/feedback-button'
import { recordDocumentView } from '@/lib/actions/document-views'
// Structural mutations come from '@/lib/actions/structural', which is the same
// set of server actions wrapped so only one is ever in flight per document.
// Overlapping structural writes were making the server reject one of them,
// after the client had already discarded the affected regions' queued text.
import {
  commitSlashInsertAfter,
  commitSplitRegion,
  commitMergeRegionWithPrevious,
  commitMarkdownTransform,
  commitExitCodeOnEnter,
  commitMultiRegionDelete,
  convertRegionType,
  setRegionStyle,
  deleteRegion,
  duplicateRegion,
  insertBlockAfter,
  insertEmptyRegion,
  moveRegionToSibling,
  setRegionIndentLevel,
  splitRegion,
  updateHtmlBlock,
  upgradeRegionToDivWrapper,
} from '@/lib/actions/structural'
import {
  beautifyDocument,
  updateNotionPageSettings,
  deleteDocumentAuthorized,
  getDocument,
  getRenderedHtml,
  getRenderedStructuredMarkdown,
  recordSharedDocument,
  redetectRegions,
  restoreDocumentSnapshot,
  touchDocumentTimestamp,
  updateDocumentTitle,
  updateRegion,
} from '@/lib/actions/documents'
import type { RegionMutationResult } from '@/lib/actions/documents'
import { createVersion } from '@/lib/actions/versions'
import { uploadDocImage } from '@/lib/actions/images'
import { fileToDataUrl } from '@/lib/clipboard-import'
import type { BeautifyTemplateId } from '@/lib/beautify-templates'
import type { BeautifyProviderId } from '@/lib/beautify-providers'
import { perf } from '@/lib/perf'
import { validateRegionSplit } from '@/lib/region-split-safety'
import {
  buildRegionSnapshot,
  updateCharacterUndoTracking,
} from '@/lib/editor-undo'
import { htmlToMarkdown } from '@/lib/export/markdown'
import { buildHtmlForGoogleDocsPaste } from '@/lib/export/google-docs-html'
import { buildPrintEditionPdf } from '@/lib/export/print-edition-pdf'
import { EditableTitle, type EditableTitleHandle } from '@/components/editable-title'
import { Sparkles, MoreVertical } from 'lucide-react'
// Transcription deprecated — hidden from UI but code preserved.
// import { Mic } from 'lucide-react'
// import { TranscriptionPanel } from '@/components/transcription/transcription-panel'
// import { useAudioRecorder } from '@/hooks/use-audio-recorder'
import { FeatureTour } from '@/components/feature-tour'
import { NotificationBell } from '@/components/notification-bell'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { PublishPopover } from '@/components/publish-popover'
import { useAuth } from '@/lib/auth-context'
import { useCollaborativeRegions } from '@/hooks/use-collaborative-regions'
import { useBlockDrag } from '@/hooks/use-block-drag'
import { createClient as createSupabaseBrowserClient } from '@/lib/supabase/client'
import { COLLAB_BACKEND } from '@/lib/collab-backend'
import { colorFor } from '@/lib/presence-colors'
import { gravatarUrlFor } from '@/lib/gravatar'
import { useSupabasePresence } from '@/hooks/use-supabase-presence'
import {
  SupabaseCursorLayer,
  SupabasePresenceAvatars,
} from '@/components/collaboration/supabase-cursors'
import type {
  StructuredAnnotation,
  StructuredDocumentEditorHandle,
} from '@/components/structured/structured-document-editor'
// Liveblocks broadcast/listener hooks were used for cross-session comment
// and region sync, both of which were causing tab-process crashes via
// self-echo. Re-import when adding back collaborative features.
// import { useBroadcastEvent, useEventListener } from '@/liveblocks.config'
import type { DocumentWithRegions } from '@/lib/types'
import type { RegionSaveStatus } from '@html-docs/editor/runtime/region-save-queue'
import type {
  StructuredCommand,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import { DEFAULT_STRUCTURED_THEME } from '@html-docs/editor/structured/types'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

function DeferredPanelLoading() {
  return (
    <div className="flex h-full min-h-32 items-center justify-center text-sm text-muted-foreground">
      <Loader2 className="mr-2 size-4 animate-spin" />
      Loading…
    </div>
  )
}

const PdfViewer = dynamic(
  () => import('@/components/pdf-viewer').then((mod) => mod.PdfViewer),
  { ssr: false, loading: DeferredPanelLoading },
)
const MediaViewer = dynamic(
  () => import('@/components/media-viewer').then((mod) => mod.MediaViewer),
  { ssr: false, loading: DeferredPanelLoading },
)
const CommentPanel = dynamic(
  () => import('@/components/comments/comment-panel').then((mod) => mod.CommentPanel),
  { ssr: false, loading: DeferredPanelLoading },
)
const ChatPanel = dynamic(
  () => import('@/components/chat/chat-panel').then((mod) => mod.ChatPanel),
  { ssr: false, loading: DeferredPanelLoading },
)
const DocsmithVoiceMode = dynamic(
  () => import('@/components/docsmith/docsmith-voice-mode').then((mod) => mod.DocsmithVoiceMode),
  { ssr: false, loading: DeferredPanelLoading },
)
const RefineInputDialog = dynamic(
  () => import('@/components/refine-input-dialog').then((mod) => mod.RefineInputDialog),
  { ssr: false },
)
const RefinePanel = dynamic(
  () => import('@/components/refine-panel').then((mod) => mod.RefinePanel),
  { ssr: false, loading: DeferredPanelLoading },
)
const VersionPanel = dynamic(
  () => import('@/components/versions/version-panel').then((mod) => mod.VersionPanel),
  { ssr: false, loading: DeferredPanelLoading },
)
const AppendixPanel = dynamic(
  () => import('@/components/appendix/appendix-panel').then((mod) => mod.AppendixPanel),
  { ssr: false, loading: DeferredPanelLoading },
)
const HtmlVideoDialog = dynamic(
  () => import('@/components/html-video-dialog').then((mod) => mod.HtmlVideoDialog),
  { ssr: false },
)
const HtmlBlockDialog = dynamic(
  () => import('@/components/html-block-dialog').then((mod) => mod.HtmlBlockDialog),
  { ssr: false },
)
const ShareDialog = dynamic(
  () => import('@/components/share-dialog').then((mod) => mod.ShareDialog),
  { ssr: false },
)
const BeautifyDocumentDialog = dynamic(
  () => import('@/components/beautify-document-dialog').then((mod) => mod.BeautifyDocumentDialog),
  { ssr: false },
)
const StructuredDocumentEditor = lazy(() =>
  import('@/components/structured/structured-document-editor').then((mod) => ({
    default: mod.StructuredDocumentEditor,
  })),
)
const StructuredProjectionFallback = lazy(() =>
  import('@/components/structured/structured-document-editor').then((mod) => ({
    default: mod.StructuredProjectionFallback,
  })),
)

/**
 * Error boundary for side panels (Docsmith chat, etc.) so a crash
 * in a panel doesn't take down the entire document page.
 */
class PanelErrorBoundary extends Component<
  { children: ReactNode; onClose?: () => void },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: ReactNode; onClose?: () => void }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PanelErrorBoundary] panel crashed:', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-6 text-center gap-3">
          <p className="text-sm text-muted-foreground">
            This panel ran into an issue.
          </p>
          <div className="flex gap-2">
            <button
              className="text-xs px-3 py-1.5 rounded-md bg-secondary hover:bg-secondary/80 text-secondary-foreground"
              onClick={() => this.setState({ hasError: false, error: null })}
            >
              Retry
            </button>
            {this.props.onClose && (
              <button
                className="text-xs px-3 py-1.5 rounded-md border border-border hover:bg-muted text-muted-foreground"
                onClick={this.props.onClose}
              >
                Close panel
              </button>
            )}
          </div>
          {this.state.error && (
            <p className="text-[10px] text-muted-foreground/60 font-mono max-w-xs truncate mt-2">
              {this.state.error.message}
            </p>
          )}
        </div>
      )
    }
    return this.props.children
  }
}

type PanelType = 'none' | 'comments' | 'versions' | 'chat' | 'appendix' | 'refine' | 'convert'

interface DocumentViewerProps {
  document: DocumentWithRegions
  isShared?: boolean
  reviewFooter?: React.ReactNode
}

// Image picker — opens the system file dialog and resolves with the
// chosen File (or null if cancelled). Resolves null on `cancel` event
// (modern browsers) or never if the user dismisses without firing
// either event (older browsers — input element gets garbage-collected
// when the resolve happens, so the leak is bounded).
function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null)
      return
    }
    const input = window.document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    let settled = false
    const finish = (file: File | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
    window.document.body.appendChild(input)
    input.click()
  })
}

// 5MB matches the server-side cap in lib/actions/images.ts. Client
// check gives us a polite toast instead of waiting for the server
// rejection.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

// Auto-versioning: snapshot a version once editing has been idle this long,
// so each editing session leaves roughly one version behind (Google-Docs
// style). A capture also fires on tab-hide / unmount if edits are pending.
const AUTO_VERSION_IDLE_MS = 3 * 60_000
const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
])

function validateImageForUpload(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    return `Unsupported image type ${file.type || '(unknown)'}. Use PNG/JPG/WEBP/GIF/SVG.`
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `Image too large (${Math.round(file.size / 1024 / 1024)}MB). Max 5MB.`
  }
  return null
}

/**
 * Build the `/p/<id>` URL the presentation overlay's iframe loads.
 *
 * The `/p` route requires a `?token=` for unlisted docs. The token may
 * be in the current URL (/d/[id]?token=… links) — but NOT on /s/<code>
 * short links, which carry no token. So fall back to the doc's own
 * `share_token`; without it the iframe would 403 ("Access denied").
 */
function buildPresentUrl(id: string, fallbackToken?: string | null): string {
  let token: string | null = fallbackToken ?? null
  if (typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('token')
    if (fromUrl) token = fromUrl
  }
  return token ? `/p/${id}?token=${encodeURIComponent(token)}` : `/p/${id}`
}

/** True when the viewport is phone-sized — used to default the
 *  presentation overlay to its Mobile frame instead of Desktop. */
function prefersMobilePresent(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 767px)').matches
  )
}

interface UndoEntry {
  htmlContent: string
  regions: Array<{ region_key: string; content: string }>
  focusRegionKey?: string
}

type HtmlBlockDialogState =
  | {
      mode: 'insert'
      regionKey: string
      regionInnerHtml: string
      regionIsBlank: boolean
    }
  | {
      mode: 'edit'
      regionKey: string
      initialHtml: string
    }

// Nearest sibling element carrying [data-editable-region] in the given
// direction, within the same parent. Mirrors the cheerio prevAll/nextAll
// scope used by moveRegion/moveRegionToSibling (same-section reordering).
function regionSibling(
  root: ShadowRoot,
  regionKey: string,
  direction: 'up' | 'down',
): HTMLElement | null {
  const el = root.querySelector(
    `[data-editable-region="${CSS.escape(regionKey)}"]`,
  ) as HTMLElement | null
  if (!el) return null
  let sib =
    direction === 'up' ? el.previousElementSibling : el.nextElementSibling
  while (sib && !sib.hasAttribute('data-editable-region')) {
    sib = direction === 'up' ? sib.previousElementSibling : sib.nextElementSibling
  }
  return (sib as HTMLElement | null) ?? null
}

type NotionPageFont = 'default' | 'serif' | 'mono'
type NotionPageSettings = {
  font: NotionPageFont
  smallText: boolean
  fullWidth: boolean
  locked: boolean
}

function readNotionPageSettings(html: string): NotionPageSettings {
  const article =
    html.match(/<article\b[^>]*\bdata-blank-doc(?:=(?:"true"|'true'|true))?[^>]*>/i)?.[0] ??
    ''
  const font = article.match(
    /\bdata-notion-font\s*=\s*["'](default|serif|mono)["']/i,
  )?.[1]
  return {
    font: font === 'serif' || font === 'mono' ? font : 'default',
    smallText: /\bdata-small-text\s*=\s*["']true["']/i.test(article),
    fullWidth: /\bdata-full-width\s*=\s*["']true["']/i.test(article),
    locked: /\bdata-page-locked\s*=\s*["']true["']/i.test(article),
  }
}

function DocumentViewerContent({ document: initialDocument, reviewFooter, isShared = false, collaborative = false }: DocumentViewerProps & { collaborative?: boolean }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [document, setDocument] = useState(initialDocument)
  const footer = isShared && document.id === initialDocument.id &&
    (document.visibility === 'public' || document.visibility === 'unlisted') ? reviewFooter : null
  const documentRef = useRef(document)
  useEffect(() => {
    documentRef.current = document
  }, [document])
  const [documentRefreshKey, setDocumentRefreshKey] = useState(0)
  const documentRefreshRequestRef = useRef(0)
  const [versionHistoryRefreshKey, setVersionHistoryRefreshKey] = useState(0)
  const isStructured = document.editor_engine === 'structured'
  const isNativeFile =
    document.type === 'pdf' || document.type === 'audio' || document.type === 'video'
  const notionPageSettings = useMemo(
    () => readNotionPageSettings(document.html_content),
    [document.html_content],
  )
  const isNotionStyle =
    !isStructured &&
    Boolean(document.is_blank) &&
    !/\bdata-canvas\s*=\s*["']gdoc["']/i.test(document.html_content)
  const reportedStructuredClientFailures = useRef(new Set<string>())

  useEffect(() => {
    if (!isStructured) return

    const report = (
      kind: 'error' | 'unhandledrejection',
      message: string,
      stack?: string,
      source?: string,
      line?: number,
      column?: number,
    ) => {
      const signature = `${kind}:${message}:${stack || ''}`
      if (reportedStructuredClientFailures.current.has(signature)) return
      reportedStructuredClientFailures.current.add(signature)
      void fetch('/api/structured-editor-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: document.id,
          type: 'client_failure',
          detail: {
            kind,
            message: message.slice(0, 1_000),
            stack: stack?.slice(0, 4_000),
            source,
            line,
            column,
          },
        }),
        keepalive: true,
      }).catch(() => {})
    }

    const handleError = (event: ErrorEvent) => {
      report(
        'error',
        event.message || 'Unknown structured editor error',
        event.error instanceof Error ? event.error.stack : undefined,
        event.filename || undefined,
        event.lineno || undefined,
        event.colno || undefined,
      )
    }
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason
      report(
        'unhandledrejection',
        reason instanceof Error ? reason.message : String(reason),
        reason instanceof Error ? reason.stack : undefined,
      )
    }

    window.addEventListener('error', handleError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)
    return () => {
      window.removeEventListener('error', handleError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    }
  }, [document.id, isStructured])

  // Dashboard / Learn deep-links land here with ?share=1
  // OR ?tip=<name> (slash | comments | collab). The tip
  // variant also pops a small toast explaining how to use the feature
  // — so a visitor arriving from /learn doesn't just see the doc, they
  // see the doc *with the relevant surface open* and instructions.
  // All captured ONCE on mount; URL params are scrubbed afterward so
  // a refresh doesn't re-trigger.
  const initialTip = useMemo(
    () => searchParams?.get('tip') ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const autoOpenShare = useMemo(
    () =>
      searchParams?.get('share') === '1' ||
      initialTip === 'share' ||
      initialTip === 'collab',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // Links handed back by the agent API (POST /api/v1/docs) carry
  // ?present=1 so the recipient lands straight in the distraction-free
  // presentation overlay — far friendlier than the full editor,
  // especially on a phone.
  const autoOpenPresent = useMemo(
    () => searchParams?.get('present') === '1',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // NOTE: an earlier attempt added `useEffect(() => setDocument(initialDocument), [initialDocument])`
  // here so that router.refresh() after a structural mutation would reflect
  // in the UI. That was a mistake — local `document` state holds optimistic
  // edits (typing, Liveblocks region updates), and any time the server prop
  // reference changed (from any cause) we'd silently reset all of it,
  // wiping in-flight work and triggering full ShadowDomViewer rebuilds.
  // Symptoms were: typing felt laggy, comments looked broken, deletes
  // visually flickered and reverted. Keep local state mounted-once;
  // structural mutations refresh the route and the user reloads if they
  // want to see the new structure (until we have a proper diff-and-apply).
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showSignInPrompt, setShowSignInPrompt] = useState(false)
  const [showBeautifyDialog, setShowBeautifyDialog] = useState(false)
  const [showHtmlVideoDialog, setShowHtmlVideoDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isDeletingDocument, setIsDeletingDocument] = useState(false)
  // User avatar menu + the feedback popover it now opens (moved out of
  // its own top-level icon). Controlled so the menu item can close one
  // and open the other explicitly.
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  // "Save to Shared with me / Discard" prompt, shown when a non-owner
  // viewer exits a shared doc.
  const [showExitSaveDialog, setShowExitSaveDialog] = useState(false)
  const [isSavingShared, setIsSavingShared] = useState(false)
  const [isBeautifying, setIsBeautifying] = useState(false)
  const [showPresentDialog, setShowPresentDialog] = useState(false)
  // Slug and published-at mirror the document so the publish control updates
  // without a reload.
  const [publishOpen, setPublishOpen] = useState(false)
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false)
  const [publishedSlug, setPublishedSlug] = useState<string | null>(
    document.published_slug ?? null,
  )
  const [publishedAt, setPublishedAt] = useState<string | null>(
    document.published_at ?? null,
  )
  // Google Docs export dialog. The dialog opens IMMEDIATELY on click
  // (so the user has explicit context for the wait — no silent
  // background work) and shows a loading state until the LLM
  // returns. When `gdocsExport` populates, the dialog swaps to a
  // preview + Copy/Download buttons. The user can cancel at any
  // point; cancellation discards any in-flight result via the
  // run-id ref so a delayed response from a cancelled run doesn't
  // pop a stale dialog later.
  const [gdocsDialogOpen, setGdocsDialogOpen] = useState(false)
  const [gdocsExport, setGdocsExport] = useState<{
    html: string
    plain: string
  } | null>(null)
  const gdocsRunIdRef = useRef(0)
  // Cache the last Google Docs export for this document so re-opening
  // the dialog doesn't burn another LLM call.
  const gdocsCacheRef = useRef<{ docId: string; result: { html: string; plain: string } } | null>(null)
  // Print-edition PDF export: same "open dialog immediately, then swap
  // from loading to result" pattern as the Google Docs export above.
  // Runs an LLM re-typesetting pass + headless Chromium render
  // server-side, so it can take a couple of minutes — a blocking modal
  // with an explicit Download button (instead of a toast + silent
  // auto-download) makes the wait legible and gives a persistent error
  // state instead of one that vanishes with the toast.
  const [printEditionDialogOpen, setPrintEditionDialogOpen] = useState(false)
  const [printEditionResult, setPrintEditionResult] = useState<{
    base64: string
    filename: string
  } | null>(null)
  const [printEditionError, setPrintEditionError] = useState<string | null>(null)
  const printEditionRunIdRef = useRef(0)
  // After a quick PDF export, offer the user a prettier re-typeset version
  const [showPrintEditionOffer, setShowPrintEditionOffer] = useState(false)
  const [presentHtml, setPresentHtml] = useState<string | null>(null)
  // Default the presentation frame to Mobile on phone-sized viewports
  // (the explicit set in handlePresent / the auto-open effect keeps it
  // fresh if the device changed after mount).
  const [presentMode, setPresentMode] = useState<'desktop' | 'mobile'>(
    () => (prefersMobilePresent() ? 'mobile' : 'desktop'),
  )
  const presentIframeRef = useRef<HTMLIFrameElement>(null)
  const titleRef = useRef<EditableTitleHandle>(null)
  const shadowRootRef = useRef<ShadowRoot | null>(null)
  const structuredEditorRef = useRef<StructuredDocumentEditorHandle>(null)
  const regionSaveControllerRef = useRef<{
    flush: () => Promise<void>
    retry: () => void
    discard: (regionKeys: string[]) => void
    restore: (entries: Record<string, string>) => void
    getPending: () => Record<string, string>
  } | null>(null)
  const [regionSaveStatus, setRegionSaveStatus] = useState<RegionSaveStatus>({
    state: 'saved',
    pendingCount: 0,
    savingRegionKeys: [],
    failedRegionKeys: [],
  })
  const blankAutofocusDoneRef = useRef(false)
  // Auto-versioning: true once the doc has been edited since the last
  // captured version, cleared after a successful capture. The timer holds
  // the pending "idle long enough → snapshot" callback.
  const dirtySinceVersionRef = useRef(false)
  const autoVersionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [isRedetecting, setIsRedetecting] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null)
  const [hasEdited, setHasEdited] = useState(false)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  // Mirrors activeRegion for reloadDoc's undo-push (see below) to read
  // without adding activeRegion to reloadDoc's own deps — that would
  // recreate reloadDoc (and everything downstream holding it as a dep)
  // on every focus change.
  const activeRegionRef = useRef<string | null>(null)
  useEffect(() => {
    activeRegionRef.current = activeRegion
  }, [activeRegion])
  const [activeBounds, setActiveBounds] = useState<DOMRect | null>(null)
  const [showRegionOutlines, setShowRegionOutlines] = useState(true)

  // ── Structural undo/redo stack ──────────────────────────────────────
  // Character-level undo is handled by the browser's native historyUndo
  // (allowed through the beforeinput guard in ShadowDomViewer). But
  // structural operations (split, delete, type convert, multi-block
  // delete) replace the DOM wholesale via reloadDoc, breaking the
  // browser's undo stack. This lightweight custom stack captures
  // snapshots before those operations so Cmd+Z can restore them.
  const undoStackRef = useRef<UndoEntry[]>([])
  const redoStackRef = useRef<UndoEntry[]>([])
  const structuralRestoreRequestRef = useRef(0)
  const lastStructuralOpRef = useRef<number>(0)
  // Tracks whether character-level edits (typing, paste) have occurred
  // since the last structural op. When true, Cmd+Z routes to the
  // browser's native undo (which knows about the character edits)
  // instead of popping the structural stack (which would undo far more
  // than the user expects — the "paste then undo removes too much" bug).
  const charEditsSinceStructuralRef = useRef(false)
  const characterUndoBaselinesRef = useRef(new Map<string, string>())
  const activeCharacterUndoRegionsRef = useRef(new Set<string>())

  const resetCharacterUndoTracking = useCallback(() => {
    charEditsSinceStructuralRef.current = false
    characterUndoBaselinesRef.current.clear()
    activeCharacterUndoRegionsRef.current.clear()
  }, [])

  const getRegionSnapshot = useCallback(
    (
      regions: Array<{ region_key: string; content: string }>,
      overrides: Record<string, string> = {},
    ) =>
      buildRegionSnapshot(
        regions,
        regionSaveControllerRef.current?.getPending() ?? {},
        overrides,
      ),
    [],
  )

  const captureUndoEntry = useCallback(
    (htmlContent = documentRef.current.html_content): UndoEntry => ({
      htmlContent,
      regions: getRegionSnapshot(documentRef.current.regions),
      focusRegionKey: activeRegionRef.current ?? undefined,
    }),
    [getRegionSnapshot],
  )

  const pushUndo = useCallback((regionOverride?: {
    regionKey: string
    content: string
  }) => {
    const currentDocument = documentRef.current
    undoStackRef.current.push({
      htmlContent: currentDocument.html_content,
      regions: getRegionSnapshot(
        currentDocument.regions,
        regionOverride
          ? { [regionOverride.regionKey]: regionOverride.content }
          : {},
      ),
      focusRegionKey: activeRegionRef.current ?? undefined,
    })
    redoStackRef.current = [] // clear redo on new action
    if (undoStackRef.current.length > 30) undoStackRef.current.shift()
    lastStructuralOpRef.current = Date.now()
    resetCharacterUndoTracking()
  }, [getRegionSnapshot, resetCharacterUndoTracking])

  // Immediate (non-debounced) signal from ShadowDomViewer that the user
  // performed a character-level edit. Native undo/redo events carry the
  // resulting live HTML as well, allowing structural undo to resume once all
  // regions have returned to the last structural baseline.
  const handleInputActivity = useCallback((activity: RegionInputActivity) => {
    const persistedContent =
      documentRef.current.regions.find(
        (region) => region.region_key === activity.regionKey,
      )?.content ?? ''
    charEditsSinceStructuralRef.current = updateCharacterUndoTracking(
      characterUndoBaselinesRef.current,
      activeCharacterUndoRegionsRef.current,
      activity,
      persistedContent,
    )
  }, [])
  const flushPendingRegionSaves = useCallback(async () => {
    await regionSaveControllerRef.current?.flush()
  }, [])

  // Auto-open the right surface for whichever deep-link param landed.
  // The demo doc is reachable from /learn (which is public), so the
  // visitor here may be anonymous. We open the dialogs unconditionally
  // — the surfaces themselves render anon-friendly content (ShareDialog
  // shows a "Sign in to share" panel; the comments panel shows existing
  // comments read-only and gates creation later). Tip toasts go to
  // top-center where they're actually visible instead of bottom-right.
  // Scrub params at the end so a refresh doesn't re-trigger.
  useEffect(() => {
    if (autoOpenShare) setShowShareDialog(true)

    if (autoOpenPresent) {
      // Open straight into the presentation overlay, defaulting to the
      // Mobile frame on phones.
      setPresentHtml(buildPresentUrl(document.id, document.share_token))
      setPresentMode(prefersMobilePresent() ? 'mobile' : 'desktop')
      setShowPresentDialog(true)
    }

    const toastOpts = { duration: 8000, position: 'top-center' as const }
    if (initialTip === 'comments') {
      setActivePanel('comments')
      toast.info(
        'Highlight any text and use the right-click menu (or the toolbar) to leave a comment.',
        toastOpts,
      )
    } else if (initialTip === 'slash') {
      toast.info(
        'Type / inside any block to insert headings, lists, images, and more.',
        toastOpts,
      )
    } else if (initialTip === 'collab') {
      toast.info(
        'Open a doc in another browser to see live cursors and presence.',
        toastOpts,
      )
    }

    if (autoOpenShare || autoOpenPresent || initialTip || searchParams?.has('publish')) {
      const url = new URL(window.location.href)
      url.searchParams.delete('publish')
      url.searchParams.delete('share')
      url.searchParams.delete('present')
      url.searchParams.delete('tip')
      window.history.replaceState(null, '', url.toString())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // (Spotlight-first-comment effect lives after the `allComments`
  // useState declaration below — referencing it up here would hit a
  // temporal dead zone and crash the entire page on hydration.)

  const isReviewing = false

  // View-first mode: owned documents open in read mode by default.
  // Blank (newly created) docs skip straight to editing. Shared docs
  // are always read-only regardless.
  const [isEditing, setIsEditing] = useState(() => {
    if (isShared) return false
    return document.is_blank ?? false
  })
  const [isFinishingEditing, setIsFinishingEditing] = useState(false)

  const handleDoneEditing = useCallback(async () => {
    if (isFinishingEditing) return
    setIsFinishingEditing(true)
    try {
      // Clicking Done first blurs the active contenteditable region. Its blur
      // handler snapshots the latest DOM into the save queue synchronously,
      // so flushing here is a reliable save barrier before read-only mode
      // rebuilds the Shadow DOM.
      await regionSaveControllerRef.current?.flush()
      const pending = regionSaveControllerRef.current?.getPending() ?? {}
      if (Object.keys(pending).length > 0) {
        regionSaveControllerRef.current?.retry()
        toast.error(
          'Your changes are still saving. Please wait for Saved, then try Done again.',
        )
        return
      }
      await touchDocumentTimestamp(document.id)
      setIsEditing(false)
    } catch (error) {
      console.error('[document-viewer] done save barrier failed:', error)
      toast.error('Could not finish saving. Your draft is still preserved locally.')
    } finally {
      setIsFinishingEditing(false)
    }
  }, [document.id, isFinishingEditing])

  // Derived read-only flag — true when the user shouldn't be able to
  // edit content (shared viewer, reviewing, or view-mode).
  const notionPageLocked =
    isNotionStyle && notionPageSettings.locked
  const readOnly = isShared || isReviewing || !isEditing || notionPageLocked

  const [activePanel, setActivePanel] = useState<PanelType>('none')
  const [voiceModeOpen, setVoiceModeOpen] = useState(false)
  /** A voice session keeps running while the dock is collapsed. */
  const [voiceRunning, setVoiceRunning] = useState(false)
  const [voiceStartRequest, setVoiceStartRequest] = useState(0)
  const [docsmithContextSources, setDocsmithContextSources] = useState<
    AttachedSource[]
  >([])
  const isMobile = useIsMobile()

  const openDocsmithVoice = (startImmediately = false) => {
    if (!isShared && !notionPageLocked) setIsEditing(true)
    setActivePanel('none')
    setVoiceModeOpen(true)
    if (startImmediately) {
      setVoiceStartRequest((request) => request + 1)
    }
  }

  // Left navigation pane (tabs + outline). Open by default on desktop,
  // collapsed on mobile (it overlays there). Persisted to localStorage.
  const [leftPaneOpen, setLeftPaneOpen] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const saved = window.localStorage.getItem('html-docs:left-pane-open')
    // Default: open on desktop, closed on mobile/narrow.
    const wide = window.matchMedia('(min-width: 768px)').matches
    setLeftPaneOpen(saved == null ? wide : saved === '1')
  }, [])
  const toggleLeftPane = useCallback(() => {
    setLeftPaneOpen((prev) => {
      const next = !prev
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('html-docs:left-pane-open', next ? '1' : '0')
      }
      return next
    })
  }, [])

  // Owner-facing view stats: record one view per editor open, then let the
  // chip re-pull (bump refresh key once the record lands).
  const [viewStatsRefresh, setViewStatsRefresh] = useState(0)

  // Panel auto-open is now handled inside fetchCommentData (below).
  // After comments load, the logic decides: unresolved comments →
  // open comments panel; no comments → open Docsmith chat. This
  // replaces the old eager Docsmith auto-open that always won the
  // race and masked unresolved comments. Desktop + owned docs only.

  // BlockMenu (the "⋮" popover on hover handles) — null when closed.
  // Stores the regionKey + the screen-space rect of the trigger button so
  // the popover can position next to it. We don't store the BlockType
  // here; the menu handles its own internal "main" vs "turn-into" view.
  const [blockMenu, setBlockMenu] = useState<{
    regionKey: string
    isHtmlBlock: boolean
    anchorRect: { top: number; left: number; width: number; height: number }
  } | null>(null)
  const [htmlBlockDialog, setHtmlBlockDialog] =
    useState<HtmlBlockDialogState | null>(null)
  const [regionsWithComments, setRegionsWithComments] = useState<Set<string>>(new Set())
  const [commentHighlights, setCommentHighlights] = useState<{
    regionKey: string
    selectedText: string
    commentId: string
    anchorOffset?: number
  }[]>([])
  // Standalone (author-attributed) highlights, independent of comment threads.
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [commentsLoaded, setCommentsLoaded] = useState(false)
  const [highlightsLoaded, setHighlightsLoaded] = useState(false)
  // Bumped on any comment data change (local mutation or remote Realtime
  // event). CommentPanel uses this as a useEffect dep to re-fetch its own
  // local comments cache. Cheaper than lifting all comment state up.
  const [commentRefreshKey, setCommentRefreshKey] = useState(0)
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null)
  const [allComments, setAllComments] = useState<Comment[]>([])
  const [commentAnchorTops, setCommentAnchorTops] = useState<Record<string, number | null>>({})
  // The user's current text selection inside the editor — fed by the
  // viewers via onSelectionChange and consumed by ChatPanel so Docsmith
  // knows what the user is looking at without us having to ask.
  const [currentSelection, setCurrentSelection] = useState<{
    regionKey: string
    regionKeys: string[]
    text: string
    rect?: DOMRect
    /** Visible-text offsets inside regionKey for precise agent commands. */
    from?: number
    to?: number
  } | null>(null)

  // Per-panel widths so each side panel remembers how wide the user
  // dragged it. Persisted to localStorage with `html-docs:panel-width:<type>`
  // and restored on mount. Most panels default to 384px (legacy `sm:w-96`);
  // comments default wider (460px) because threads — author row, quoted
  // text, body, replies — get cramped and over-wrapped at 384px.
  const [panelWidths, setPanelWidths] = useState<Record<PanelType, number>>({
    none: 384,
    comments: 420,
    versions: 384,
    chat: 420,
    appendix: 384,
    refine: 420,
    convert: 420,
  })
  useEffect(() => {
    if (typeof window === 'undefined') return
    const next: Record<PanelType, number> = { ...panelWidths }
    let changed = false
    for (const type of ['comments', 'versions', 'chat', 'appendix', 'refine', 'convert'] as const) {
      const raw = window.localStorage.getItem(`html-docs:panel-width:${type}`)
      const parsed = raw ? parseInt(raw, 10) : NaN
      if (Number.isFinite(parsed) && parsed >= 320 && parsed <= 720) {
        next[type] = parsed
        changed = true
      }
    }
    if (changed) setPanelWidths(next)
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const setPanelWidth = useCallback((type: PanelType, w: number) => {
    setPanelWidths((prev) => ({ ...prev, [type]: w }))
    if (typeof window !== 'undefined' && type !== 'none') {
      window.localStorage.setItem(`html-docs:panel-width:${type}`, String(w))
    }
  }, [])

  // ── Transcription (DEPRECATED — hidden from UI, code preserved) ────
  // To re-enable: uncomment the imports at the top (Mic, TranscriptionPanel,
  // useAudioRecorder), add 'transcription' back to PanelType, restore the
  // panelWidths entry, and uncomment the header icon + aside block below.
  // ── End Transcription ──────────────────────────────────────────────

  // Demo polish: on ?tip=comments, once comments are actually loaded
  // (this state populates async via fetchCommentData below), spotlight
  // the first open root comment so the visitor sees a real thread
  // instead of an empty-looking panel. Runs once.
  // MUST live after `allComments` is declared — referencing it earlier
  // would hit the temporal dead zone and crash render.
  const spotlightedRef = useRef(false)
  useEffect(() => {
    if (initialTip !== 'comments' || spotlightedRef.current) return
    if (!allComments || allComments.length === 0) return
    const firstOpen = allComments.find((c) => !c.parent_id && !c.resolved)
    if (firstOpen) {
      spotlightedRef.current = true
      setActiveCommentId(firstOpen.id)
    }
  }, [allComments, initialTip])
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    regionKey: string
    selectedText: string
    anchorOffset?: number
    structuredRange?: { from: number; to: number }
    isHtmlBlock?: boolean
    tableContext?: TableContext
    onTableCommand?: (command: TableCommand, value?: string) => boolean
  } | null>(null)
  const [commentDialog, setCommentDialog] = useState<{
    x: number
    y: number
    regionKey: string
    selectedText: string
    anchorOffset?: number
    structuredRange?: { from: number; to: number }
  } | null>(null)
  const [refineDialog, setRefineDialog] = useState<{
    x: number
    y: number
    regionKey: string
    originalContent: string
    selectedText: string
  } | null>(null)
  const [refinePanelData, setRefinePanelData] = useState<{
    regionKey: string
    originalContent: string
    selectedText: string
    instruction: string
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // The scrollable document pane — anchor for Supabase presence cursors
  // (content-space coordinates) and their positioned overlay.
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  // Content zoom factor (1 = 100%), driven by the toolbar zoom control.
  // Applied as a CSS transform on the content wrapper below.
  const [contentZoom, setContentZoom] = useState(1)

  // Pending focus target — set by reloadDoc before setDocument fires,
  // consumed by a useLayoutEffect that runs AFTER ShadowDomViewer's
  // child effects have rebuilt the DOM. Replaces the prior setTimeout
  // retry loop (up to 8 × 30ms = 240ms of dead time on every Enter).
  const pendingFocusRef = useRef<{
    key: string
    caret: 'start' | 'end' | number
  } | null>(null)

  // Orphan-placeholder reconciliation. ShadowDomViewer fires
  // onOrphanPlaceholder when it sees a {{region-...}} in the shell with
  // no matching local row — usually means an optimistic apply missed a
  // key. Refetch the doc ONCE per orphan key so the row gets pulled in
  // from DB. The "once per key" gate is critical: without it, a STUCK
  // orphan (placeholder in shell with no DB row at all) would loop
  // forever — refetch → re-render → orphan still there → another
  // refetch — adding ~300ms to every interaction. Cap at one attempt
  // and accept the empty-render fallback if the row truly doesn't exist.
  const orphanRefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refetchedOrphansRef = useRef<Set<string>>(new Set())
  const handleOrphanPlaceholder = useCallback(
    (key: string) => {
      if (refetchedOrphansRef.current.has(key)) return // already tried
      if (orphanRefetchTimerRef.current) return // already scheduled
      refetchedOrphansRef.current.add(key)
      orphanRefetchTimerRef.current = setTimeout(async () => {
        orphanRefetchTimerRef.current = null
        try {
          const fresh = await getDocument(document.id)
          if (fresh) setDocument(fresh)
        } catch (e) {
          console.error('[document-viewer] orphan reconcile fetch failed:', e)
        }
      }, 500)
    },
    [document.id],
  )

  // Block hover tracking for Phase 1: Basic Block UI
  const { hoveredRegion, hoveredBounds, pinHover, unpinHover } =
    useBlockHover(shadowRootRef)
  // Mirror of the shadow root in *state* (not just a ref) so hooks that
  // depend on it (useSlashTrigger) re-run when it materializes. The ref
  // above stays for useBlockHover which uses RefObject semantics.
  const [shadowRoot, setShadowRoot] = useState<ShadowRoot | null>(null)

  // Callback when Shadow DOM is ready - stores both the ref + state.
  const handleShadowRootReady = useCallback((sr: ShadowRoot) => {
    shadowRootRef.current = sr
    setShadowRoot(sr)
  }, [])

  // Translate anchors from each renderer into one viewport-relative geometry
  // contract for the wide-screen floating comment rail. DOMRects already
  // include document zoom, so this remains correct for the CSS-scaled HTML
  // viewer as well as structured/PDF content.
  useEffect(() => {
    if (activePanel !== 'comments') return
    const scrollContainer = scrollContainerRef.current
    if (!scrollContainer) return

    let animationFrame = 0
    const escaped = (value: string) =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(value)
        : value.replace(/["\\]/g, '\\$&')

    const measureAnchors = () => {
      animationFrame = 0
      const containerRect = scrollContainer.getBoundingClientRect()
      const next: Record<string, number | null> = {}
      const rootComments = allComments.filter((comment) => !comment.parent_id)

      for (const comment of rootComments) {
        const commentId = escaped(comment.id)
        let anchor: Element | null = null

        if (document.type === 'pdf') {
          anchor = scrollContainer.querySelector(
            `[data-pdf-comment-id="${commentId}"]`,
          )
        } else if (document.type === 'audio' || document.type === 'video') {
          anchor = scrollContainer.querySelector(
            `[data-media-comment-id="${commentId}"]`,
          )
        } else if (isStructured) {
          anchor = scrollContainer.querySelector(
            `[data-structured-anchor="${commentId}"]`,
          )
        } else {
          const root = shadowRootRef.current ?? shadowRoot
          anchor = root?.querySelector(
            `mark.comment-highlight[data-comment-id="${commentId}"]`,
          ) ?? null
          if (!anchor && comment.region_key && root) {
            anchor = root.querySelector(
              `[data-editable-region="${escaped(comment.region_key)}"]`,
            )
          }
        }

        const clientRect = anchor?.getClientRects()[0] ?? anchor?.getBoundingClientRect()
        next[comment.id] = clientRect
          ? clientRect.top - containerRect.top
          : null
      }

      setCommentAnchorTops((previous) => {
        const previousKeys = Object.keys(previous)
        const nextKeys = Object.keys(next)
        if (
          previousKeys.length === nextKeys.length &&
          nextKeys.every((key) => previous[key] === next[key])
        ) {
          return previous
        }
        return next
      })
    }

    const scheduleMeasure = () => {
      if (animationFrame) cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(measureAnchors)
    }

    scrollContainer.addEventListener('scroll', scheduleMeasure, { passive: true })
    window.addEventListener('resize', scheduleMeasure)
    const resizeObserver = new ResizeObserver(scheduleMeasure)
    resizeObserver.observe(scrollContainer)
    const mutationTarget: Node = shadowRootRef.current ?? shadowRoot ?? scrollContainer
    const mutationObserver = new MutationObserver(scheduleMeasure)
    mutationObserver.observe(mutationTarget, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
    scheduleMeasure()

    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame)
      scrollContainer.removeEventListener('scroll', scheduleMeasure)
      window.removeEventListener('resize', scheduleMeasure)
      resizeObserver.disconnect()
      mutationObserver.disconnect()
    }
  }, [
    activePanel,
    allComments,
    commentRefreshKey,
    contentZoom,
    document.type,
    isStructured,
    leftPaneOpen,
    shadowRoot,
  ])

  useEffect(() => {
    blankAutofocusDoneRef.current = false
  }, [document.id])

  // Auto-focus the first editable region when the editor opens.
  // For blank docs: cursor at end (ready to type). For imported docs:
  // cursor at beginning (ready to read/edit). Shared/review/view mode: skip.
  useEffect(() => {
    if (!isEditing) return
    if (isShared || isReviewing) return
    if (blankAutofocusDoneRef.current) return
    const root = shadowRootRef.current ?? shadowRoot
    if (!root) return

    const firstEditable = root.querySelector('[data-editable-region]') as HTMLElement | null
    if (!firstEditable) return

    const regionKey = firstEditable.getAttribute('data-editable-region')
    blankAutofocusDoneRef.current = true
    if (regionKey) setActiveRegion(regionKey)
    firstEditable.focus({ preventScroll: true })

    const range = window.document.createRange()
    range.selectNodeContents(firstEditable)
    // Blank docs: cursor at end. Imported docs: cursor at start.
    range.collapse(document.is_blank ? false : true)
    const sel =
      (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    if (sel) {
      sel.removeAllRanges()
      sel.addRange(range)
    }
  }, [document.id, document.is_blank, isEditing, isShared, isReviewing, shadowRoot])

  // Guards the one-shot "open the comments panel if the doc already has
  // open threads" behavior below. Once flipped, later refreshes (realtime
  // sync, local mutations) can't re-pop the panel after the user closes it.
  const didAutoOpenCommentsRef = useRef(false)

  const fetchCommentData = useCallback(async () => {
    const comments = await getDocumentComments(document.id)
    setAllComments(comments)
    setCommentsLoaded(true)

    // First load only: if the doc already has open (unresolved) comment
    // threads, surface the comments panel so the reader sees them without
    // having to hunt for the toolbar button. `comments` is the root-comment
    // list (replies are nested under `replies`), so an unresolved root ===
    // an open thread. Only opens when no other panel is already active.
    //
    // We deliberately do NOT auto-open Docsmith chat when there are no
    // comments — the document should open clean, and the user opens the
    // chat panel themselves when they want it.
    //
    // Desktop only — on mobile (< sm / 640px) the comments panel is a
    // full-screen overlay (`w-full absolute inset-0`), so auto-opening
    // it would hide the document entirely. Mobile users open it manually.
    if (!didAutoOpenCommentsRef.current) {
      didAutoOpenCommentsRef.current = true
      const isDesktop =
        typeof window !== 'undefined' &&
        window.matchMedia('(min-width: 640px)').matches
      if (isDesktop && !isShared) {
        const hasUnresolved = comments.some(c => !c.resolved)
        if (hasUnresolved) {
          setActivePanel(current => {
            if (current !== 'none') return current  // URL param or user already picked
            return 'comments'
          })
        }
      }
    }

    // Compute region badges from the same data — no second server action needed.
    const regionKeys = new Set(
      comments.filter(c => !c.parent_id).map(c => c.region_key).filter(Boolean)
    )
    setRegionsWithComments(regionKeys)

    // Extract highlights from root comments that have selected text
    // and are not yet resolved — resolved comments should not show highlights.
    const highlights = comments
      .filter(c => c.selected_text && !c.parent_id && !c.resolved)
      .map(c => ({
        regionKey: c.region_key,
        selectedText: c.selected_text!,
        commentId: c.id,
        anchorOffset: c.anchor_offset ?? undefined,
      }))
    setCommentHighlights(highlights)
  }, [document.id])

  // Mirror fetchCommentData into a ref so reloadDoc can call the latest
  // version WITHOUT putting it in its dep list. Putting fetchCommentData
  // (a useCallback that fires three setState calls) directly in
  // reloadDoc's deps had a stable identity normally, but downstream
  // callbacks holding reloadDoc as a dep would re-create on every state
  // change, which surfaced as React error #185 (max update depth) when
  // certain UI paths (profile menu, version history) interacted with
  // the same callbacks.
  const fetchCommentDataRef = useRef(fetchCommentData)
  useEffect(() => {
    fetchCommentDataRef.current = fetchCommentData
  }, [fetchCommentData])

  useEffect(() => {
    fetchCommentData()
  }, [fetchCommentData])

  // Standalone highlights: load on mount + keep a ref for post-mutation refresh.
  const fetchHighlights = useCallback(async () => {
    const rows = await getHighlights(document.id)
    setHighlights(rows)
    setHighlightsLoaded(true)
  }, [document.id])

  useEffect(() => {
    fetchHighlights()
  }, [fetchHighlights])

  // Real-time comment sync via Supabase Realtime postgres_changes.
  //
  // Server-mediated push (the way Google Docs / Notion / Linear actually
  // do this): client mutates → DB → Postgres WAL → Supabase Realtime
  // server fans out to every WebSocket subscriber with a matching filter.
  // The originator's own mutation comes back too, but `fetchCommentData`
  // is idempotent so the second fetch just reconciles — no loop possible.
  //
  // Replaces the prior Liveblocks-broadcast attempt which was peer-to-peer
  // and had a self-echo / listener-accumulation failure mode that crashed
  // the browser tab. See plans/fluffy-questing-peach.md for the rationale.
  //
  // One-time Supabase setup required: enable Realtime on document_comments
  // (Database → Replication in the dashboard, or
  // `ALTER PUBLICATION supabase_realtime ADD TABLE public.document_comments;`).
  useEffect(() => {
    const supabase = createSupabaseBrowserClient()
    const channel = supabase
      .channel(`document_comments:${document.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'document_comments',
          filter: `document_id=eq.${document.id}`,
        },
        () => {
          fetchCommentData()
          // Tell the panel to re-fetch too. Originator's own change
          // already optimistically updated everything, so this is a
          // no-op for them; for other browsers it pulls the new comment.
          setCommentRefreshKey((k) => k + 1)
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [document.id, fetchCommentData])

  // Comment refresh after any local mutation. Just re-fetch local state
  // and update highlights / panel.
  //
  // The previous version ALSO broadcast COMMENTS_CHANGED via Liveblocks
  // and listened for it to trigger a re-fetch — intended for cross-session
  // sync. Liveblocks docs say broadcasts don't echo to the sender, but in
  // practice we observed runaway behavior consistent with a self-echo
  // (fetch → broadcast → listener → fetch → …) leading to tab-process
  // crashes when the comments panel was opened. Removed both ends of the
  // loop. Cross-session comment sync is a paper cut at single-user scale;
  // bring it back with explicit dedupe (last-broadcast timestamp guard)
  // when there are real collaborators to test against.
  const refreshCommentsEverywhere = useCallback(async () => {
    await fetchCommentData()
  }, [fetchCommentData])

  // NOTE: structural region mutations (duplicate / insert paragraph below /
  // delete) were removed. They went through too many failure modes —
  // server action latency on big docs, cheerio round-trip side effects,
  // Liveblocks reconnect-and-replay cycles, page reloads that caused state
  // divergence — and any single failure left the editor in a stuck "bad
  // state" that propagated to comments, navigation, and rendering.
  //
  // The server actions still exist in lib/actions/documents.ts and the
  // right-click menu / shortcut keys are wired to receive callbacks if we
  // re-enable them. Don't reintroduce until we've moved structural state
  // out of `documents.html_content` round-tripping (e.g., into the
  // Liveblocks LiveMap as the source of truth, or with a per-region row
  // ordering column so we don't have to rewrite the shell at all).

  // Warn anonymous users before leaving with unsaved changes
  useEffect(() => {
    if (!user && hasEdited) {
      const handleBeforeUnload = (e: BeforeUnloadEvent) => {
        e.preventDefault()
        e.returnValue = ''
        return ''
      }
      window.addEventListener('beforeunload', handleBeforeUnload)
      return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [user, hasEdited])

  // Handle navigation for anonymous users
  const handleNavigation = useCallback((href: string) => {
    if (!user && hasEdited) {
      setPendingNavigation(href)
      setShowUnsavedWarning(true)
    } else {
      router.push(href)
    }
  }, [user, hasEdited, router])

  const confirmNavigation = useCallback(() => {
    if (pendingNavigation) {
      router.push(pendingNavigation)
    }
    setShowUnsavedWarning(false)
    setPendingNavigation(null)
  }, [pendingNavigation, router])

  // Cursor tracking — only active inside a Liveblocks Room (collaborative mode).
  // Can't conditionally call hooks, so the tracking lives in its own component.
  // When not collaborative, this is a no-op.

  // Anonymous docs are saved with `owner_id = null`. When the user signs in
  // from one of the prompts below, we send them back to this URL so the doc
  // page can call `claimDocument` and transfer ownership before they navigate
  // away. Without `?claim=true` the doc stays orphaned and disappears from
  // their dashboard.
  const claimRedirectPath = `/documents/${document.id}?claim=true`

  // Who can delete this page from the editor / presentation overlay:
  // the owner, or — for an anonymous (owner_id null) doc, typically
  // created via the agent API — anyone holding its share token/code.
  // Admins are also allowed, but isAdmin can't run client-side; the
  // server action still authorizes them, they just don't see the
  // button on a doc they neither own nor hold a token for.
  const isOwner = !!user && document.owner_id === user.id
  const canDelete = isOwner || document.owner_id == null

  // Record a view of this document (signed-in viewers only; the action
  // enforces access and no-ops otherwise). Once per doc open. Bumps the
  // stats refresh key so the owner's chip reflects the new view.
  useEffect(() => {
    if (!user) return
    void recordDocumentView(document.id)
      .then(() => setViewStatsRefresh((n) => n + 1))
      .catch(() => {})
  }, [document.id, user])

  // A coarse signal that the doc's structure changed wholesale (tab
  // switch, version restore, AI block insert) — fed to the outline so it
  // re-extracts even if its MutationObserver missed the rebuild.
  const contentSignature = `${document.id}:${document.regions.length}:${document.html_content.length}`
  // The secret the client presents to deleteDocumentAuthorized for an
  // anonymous doc. Ignored server-side for owner/admin deletes.
  const deleteToken =
    document.share_token ?? document.share_code ?? undefined

  // Memoize the regionsMap so its identity is stable across re-renders
  // when document.regions hasn't changed. Without this we recreate the
  // object on every render, which means ShadowDomViewer's `regions` prop
  // is a new reference every time → the comment-highlights effect (deps:
  // [commentHighlights, regions, html]) re-runs on every parent render,
  // walking the entire region tree and rebuilding <mark> wrappers. That
  // accumulates into the multi-second unresponsiveness on large docs.
  const regionsMap = useMemo(
    () =>
      document.regions.reduce((acc, region) => {
        acc[region.region_key] = region.content
        return acc
      }, {} as Record<string, string>),
    [document.regions],
  )

  // Handle remote changes from other collaborators
  // Apply a content update from Liveblocks storage. THREE early-outs
  // because every NEW state object identity feeds back into the
  // regionsMap useMemo → useCollaborativeRegions effect → onRemoteChange
  // cycle (React error #185).
  //
  //   1. Region not found locally → nothing to update, return prev.
  //      (Common after optimistic apply: Liveblocks storage still has
  //      stale region keys our local state has already replaced.)
  //   2. Content already matches → no-op.
  //   3. Otherwise build the new state once and return it. .map()
  //      produces a new array identity ONLY for this case, which is
  //      the only one that should trigger a re-render.
  const handleRemoteChange = useCallback((regionKey: string, content: string) => {
    setDocument((prev) => {
      const existing = prev.regions.find((r) => r.region_key === regionKey)
      if (!existing) return prev
      if (existing.content === content) return prev
      return {
        ...prev,
        regions: prev.regions.map((r) =>
          r.region_key === regionKey ? { ...r, content } : r,
        ),
      }
    })
  }, [])

  // Refetch the document and adopt it WITHOUT discarding local work.
  //
  // Every queued or failed local edit has to survive a refetch: a user can
  // type, click elsewhere, and have a refresh land before the debounce is
  // acknowledged. Replacing those rows with the fetched values is what makes
  // whole sentences appear to disappear. The realtime path always did this
  // merge; the structural-failure paths did a bare setDocument(fresh) and did
  // not, which is precisely where text was being lost.
  const refetchPreservingLocalEdits = useCallback(async () => {
    const fresh = await getDocument(document.id)
    if (!fresh) return
    setDocument(() => {
      const pending = regionSaveControllerRef.current?.getPending() ?? {}
      return {
        ...fresh,
        regions: fresh.regions.map((region) =>
          Object.prototype.hasOwnProperty.call(pending, region.region_key)
            ? { ...region, content: pending[region.region_key] }
            : region,
        ),
      }
    })
  }, [document.id])

  const remoteStructureRequestRef = useRef(0)
  const handleRemoteStructureChange = useCallback(async () => {
    const requestId = ++remoteStructureRequestRef.current
    try {
      const fresh = await getDocument(document.id)
      if (!fresh || requestId !== remoteStructureRequestRef.current) return

      setDocument((prev) => {
        // Preserve every queued/failed local edit, not only the focused one.
        // A user can type, click elsewhere, and receive a structural refresh
        // before the debounce is acknowledged; replacing those rows with the
        // fetched values makes whole sentences appear to disappear.
        const pending = regionSaveControllerRef.current?.getPending() ?? {}
        return {
          ...fresh,
          regions: fresh.regions.map((region) => {
            return Object.prototype.hasOwnProperty.call(
              pending,
              region.region_key,
            )
              ? { ...region, content: pending[region.region_key] }
              : region
          }),
        }
      })
    } catch (error) {
      console.error('[document-viewer] remote structure refresh failed:', error)
    }
  }, [document.id])

  // Adopt the server's canonical shell after a structural commit — but only
  // when it genuinely differs from what we already render.
  //
  // The two sides serialize the shell differently and can never agree
  // byte-for-byte: the server uses cheerio, whose $.html() always re-emits
  // <!DOCTYPE html>, while the client's optimistic edits use DOMParser and
  // serialize via documentElement.outerHTML, which structurally cannot emit a
  // doctype. Assigning the reply straight into state therefore looked like a
  // change on EVERY structural edit of EVERY doctype-bearing document, which
  // changed the `html` prop and tore down and rebuilt the entire shadow tree —
  // destroying every contenteditable element, the native undo stack, and all
  // wired listeners, for a document that was already correct. That is the
  // "content jumps down, snaps back, settles" flicker.
  //
  // Comparing through one serializer keeps real structural corrections (which
  // must still win) and drops the incidental ones.
  const applyServerShell = useCallback((newHtml: string) => {
    setDocument((prev) => {
      if (shellHtmlEquivalent(prev.html_content, newHtml)) return prev
      return { ...prev, html_content: normalizeShellHtml(newHtml) }
    })
  }, [])

  const saveLegacyRegion = useCallback(
    async (regionKey: string, content: string) => {
      await updateRegion(document.id, regionKey, content)
    },
    [document.id],
  )

  // Use collaborative sync for real-time editing. Imported/agent HTML keeps
  // the same renderer, shell, region keys, and comment anchors; eligible
  // plain-text regions may additionally use the additive Yjs transport.
  const {
    broadcastChange,
    noteLocalStructuralChange,
    saveRegion: saveCollaborativeRegion,
  } = useCollaborativeRegions({
    documentId: document.id,
    regions: regionsMap,
    shellHtml: document.html_content,
    onRemoteChange: handleRemoteChange,
    onRemoteStructureChange: handleRemoteStructureChange,
    regionSyncEngine: document.region_sync_engine,
    saveRegion: saveLegacyRegion,
  })

  const handleRegionFocus = useCallback((regionKey: string | null) => {
    setActiveRegion(regionKey)
    if (regionKey && shadowRootRef.current) {
      const el = shadowRootRef.current.querySelector(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      ) as HTMLElement | null
      setActiveBounds(el ? el.getBoundingClientRect() : null)
    } else {
      setActiveBounds(null)
    }
  }, [])

  // Keep activeBounds fresh on scroll so BlockControls stays glued.
  useEffect(() => {
    if (!activeRegion) return
    const refresh = () => {
      const root = shadowRootRef.current
      if (!root) return
      const el = root.querySelector(
        `[data-editable-region="${CSS.escape(activeRegion)}"]`,
      ) as HTMLElement | null
      if (el) setActiveBounds(el.getBoundingClientRect())
    }
    window.addEventListener('scroll', refresh, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', refresh, { capture: true } as EventListenerOptions)
  }, [activeRegion])

  const handleContextMenu = useCallback((e: {
    x: number
    y: number
    regionKey: string
    selectedText: string
    anchorOffset?: number
    structuredRange?: { from: number; to: number }
    isHtmlBlock?: boolean
    tableContext?: TableContext
    onTableCommand?: (command: TableCommand, value?: string) => boolean
  }) => {
    setContextMenu(e)
  }, [])

  // Highlight the current selection — attributed to the signed-in user so
  // teammates can see who marked the passage.
  const handleCreateHighlight = useCallback(
    async (
      regionKey: string,
      selectedText: string,
      anchorOffset?: number,
      structuredRange?: { from: number; to: number },
    ) => {
      const res = await createHighlight(
        document.id,
        regionKey,
        selectedText,
        anchorOffset,
        structuredRange,
      )
      if (!res.ok) {
        toast.error(`Couldn't highlight: ${res.error}`)
        return
      }
      setHighlights((prev) => [...prev, res.highlight])
    },
    [document.id],
  )

  const handleRemoveHighlight = useCallback(
    async (highlightId: string) => {
      // Optimistic — drop it locally, then persist.
      setHighlights((prev) => prev.filter((h) => h.id !== highlightId))
      const ok = await deleteHighlight(document.id, highlightId)
      if (!ok) {
        toast.error("Couldn't remove highlight.")
        fetchHighlights() // reconcile on failure
      }
    },
    [document.id, fetchHighlights],
  )

  const handleCommentSubmit = useCallback(async (content: string) => {
    if (!commentDialog) return

    const result = await createComment(
      document.id,
      commentDialog.regionKey,
      content,
      undefined,
      commentDialog.selectedText,
      commentDialog.anchorOffset,
      commentDialog.structuredRange,
    )

    if (!result.ok) {
      toast.error(`Couldn't add comment: ${result.error}`)
      return
    }

    if (result.comment.selected_text) {
      setCommentHighlights((prev) => [
        ...prev,
        {
          regionKey: result.comment.region_key,
          selectedText: result.comment.selected_text!,
          commentId: result.comment.id,
          anchorOffset: result.comment.anchor_offset ?? commentDialog.anchorOffset,
        },
      ])
    }
    setRegionsWithComments((prev) => {
      if (prev.has(result.comment.region_key)) return prev
      const next = new Set(prev)
      next.add(result.comment.region_key)
      return next
    })

    setCommentRefreshKey((k) => k + 1)
    setCommentDialog(null)
    setActivePanel('comments')
    refreshCommentsEverywhere()
  }, [commentDialog, document.id, refreshCommentsEverywhere])

  const structuredAnnotations = useMemo<StructuredAnnotation[]>(() => {
    if (!isStructured) return []
    const commentAnnotations = allComments
      .filter(
        (comment) =>
          !comment.parent_id &&
          !comment.resolved &&
          Boolean(comment.selected_text),
      )
      .map((comment) => ({
        id: comment.id,
        nodeId: comment.structured_node_id || comment.region_key,
        selectedText: comment.selected_text!,
        kind: 'comment' as const,
      }))
    const standaloneAnnotations = highlights.map((highlight) => ({
      id: highlight.id,
      nodeId: highlight.structured_node_id || highlight.region_key,
      selectedText: highlight.selected_text,
      kind: 'highlight' as const,
    }))
    return [...commentAnnotations, ...standaloneAnnotations]
  }, [allComments, highlights, isStructured])

  const handleStructuredAnnotationStatus = useCallback(
    (detachedById: Record<string, boolean>) => {
      setAllComments((comments) => {
        let changed = false
        const update = (comment: Comment): Comment => {
          const replies = comment.replies?.map(update)
          const detached = detachedById[comment.id]
          const previous = comment.structured_anchor?.detached
          if (typeof detached === 'boolean' && detached !== previous) {
            changed = true
            return {
              ...comment,
              structured_anchor: {
                ...(comment.structured_anchor || {}),
                nodeId: comment.structured_node_id || comment.region_key,
                selectedText: comment.selected_text,
                detached,
              },
              replies,
            }
          }
          if (replies && replies !== comment.replies) {
            return { ...comment, replies }
          }
          return comment
        }
        const next = comments.map(update)
        return changed ? next : comments
      })
    },
    [],
  )

  // Capture a version snapshot for the current editing session. No-ops
  // unless there are edits pending since the last capture. Failures are
  // silent (auto-capture is best-effort — manual save stays the guarantee);
  // for anonymous docs / logged-out editors the server action denies access
  // and this simply records nothing.
  const captureAutoVersion = useCallback(() => {
    if (autoVersionTimerRef.current) {
      clearTimeout(autoVersionTimerRef.current)
      autoVersionTimerRef.current = null
    }
    if (!dirtySinceVersionRef.current) return
    dirtySinceVersionRef.current = false
    void createVersion(document.id)
      .then((version) => {
        if (version) {
          setVersionHistoryRefreshKey((key) => key + 1)
        }
      })
      .catch((e) =>
        console.error('[document-viewer] auto-version capture failed:', e),
      )
  }, [document.id])

  const scheduleAutoVersion = useCallback(() => {
    dirtySinceVersionRef.current = true
    if (autoVersionTimerRef.current) {
      clearTimeout(autoVersionTimerRef.current)
    }
    autoVersionTimerRef.current = setTimeout(
      captureAutoVersion,
      AUTO_VERSION_IDLE_MS,
    )
  }, [captureAutoVersion])

  const handleRegionChange = useCallback((regionKey: string, newContent: string, forceEditing = false) => {
    // Disable editing for shared/read-only documents
    if (isShared || (!isEditing && !forceEditing)) return
    if (forceEditing && !isEditing) setIsEditing(true)

    setHasEdited(true)
    // Mark the doc dirty for auto-versioning and (re)start the idle timer
    // so a version is snapshotted once editing pauses.
    scheduleAutoVersion()
    setDocument((prev) => ({
      ...prev,
      regions: prev.regions.map((r) =>
        r.region_key === regionKey ? { ...r, content: newContent } : r
      ),
    }))

    // Broadcast the change to other collaborators
    broadcastChange(regionKey, newContent)
  }, [isShared, isEditing, broadcastChange, scheduleAutoVersion])

  const handleDraftRecovery = useCallback(
    ({ recovered, conflicted }: { recovered: number; conflicted: number }) => {
      if (recovered === 0) return
      if (conflicted > 0) {
        toast.warning(
          `Recovered ${recovered} local draft${recovered === 1 ? '' : 's'}. ${conflicted} also changed elsewhere; your local text is preserved while changes resync.`,
        )
        return
      }
      toast.success(
        `Recovered ${recovered} unsaved draft${recovered === 1 ? '' : 's'} from this device.`,
      )
    },
    [],
  )

  const refreshDocumentAfterEdit = useCallback(async (expected?: {
    html?: string
    regions?: Record<string, string>
  }): Promise<boolean> => {
    const requestId = ++documentRefreshRequestRef.current
    try {
      const response = await fetch(
        `/api/documents/${encodeURIComponent(document.id)}/refresh`,
        {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        },
      )
      const payload = (await response.json().catch(() => ({}))) as {
        document?: DocumentWithRegions
        error?: string
      }
      if (!response.ok || !payload.document) {
        throw new Error(payload.error || 'The document could not be refreshed.')
      }
      // A later edit owns the visible snapshot. Ignoring an older response
      // prevents two quick Docsmith edits from painting out of order.
      if (requestId !== documentRefreshRequestRef.current) return true
      setDocument(payload.document)
      const expectedEntries = Object.entries(expected?.regions ?? {})
      const snapshotMatchesOptimistic =
        Boolean(expected) &&
        (expected?.html === undefined ||
          payload.document.html_content === expected.html) &&
        expectedEntries.every(([regionKey, content]) => {
          return payload.document?.regions.some(
            (region) =>
              region.region_key === regionKey && region.content === content,
          )
        })
      // The optimistic rebuild already painted matching content. Rebuild a
      // second time only when the server normalized it differently.
      if (!snapshotMatchesOptimistic) {
        // Remounting the viewer throws the scroll container back to the top,
        // so accepting an edit halfway down a long document dumps the reader
        // at the title. Restore their place once the new tree has painted.
        const container = scrollContainerRef.current
        const scrollTop = container?.scrollTop ?? 0
        const scrollLeft = container?.scrollLeft ?? 0
        setDocumentRefreshKey((key) => key + 1)
        if (container && (scrollTop > 0 || scrollLeft > 0)) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              container.scrollTop = scrollTop
              container.scrollLeft = scrollLeft
            })
          })
        }
      }
      return true
    } catch (error) {
      if (requestId !== documentRefreshRequestRef.current) return false
      console.error('[document-viewer] Docsmith refresh failed:', error)
      toast.warning(
        'The edit was saved, but the document preview could not refresh.',
      )
      return false
    }
  }, [document.id])

  // Same content-replace as handleRegionChange, but for discrete,
  // non-typed region edits (Docsmith inline edit, Refine apply, the
  // Cmd+Enter todo toggle) instead of character-by-character typing.
  // These land as one whole-region content swap the user didn't type —
  // native browser undo has nothing to revert — so record an explicit
  // undo entry first. Deliberately NOT folded into handleRegionChange
  // itself: that fires on every keystroke, and pushing undo there would
  // make Cmd+Z granular to the character and blow through the stack's
  // 30-entry cap almost instantly.
  const applyDiscreteRegionEdit = useCallback((
    regionKey: string,
    newContent: string,
    previousContent?: string,
  ) => {
    pushUndo(
      previousContent === undefined
        ? undefined
        : { regionKey, content: previousContent },
    )
    handleRegionChange(regionKey, newContent, true)
  }, [pushUndo, handleRegionChange])

  const applyDocsmithRegionEdit = useCallback((
    regionKey: string,
    newContent: string,
    previousContent?: string,
  ) => {
    applyDiscreteRegionEdit(regionKey, newContent, previousContent)
    setVersionHistoryRefreshKey((key) => key + 1)
    // Bypass the viewer's ordinary caret-protection once for this accepted
    // agent edit. The parent and Realtime voice session stay mounted.
    setDocumentRefreshKey((key) => key + 1)
    return refreshDocumentAfterEdit({
      regions: { [regionKey]: newContent },
    })
  }, [applyDiscreteRegionEdit, refreshDocumentAfterEdit])

  const handleTableCommandChange = useCallback(
    (regionKey: string, change: TableCommandChange) => {
      // Table commands mutate the live Shadow DOM directly. Capture the exact
      // pre-command HTML (including any not-yet-debounced cell typing) and
      // immediately mirror the result into React state so undo and redo both
      // receive the correct snapshots.
      pushUndo({ regionKey, content: change.beforeHtml })
      handleRegionChange(regionKey, change.afterHtml, true)
    },
    [pushUndo, handleRegionChange],
  )

  const applyInsertedBlocks = useCallback(
    ({
      previousHtml,
      previousRegions = [],
      newHtml,
      newRegions,
    }: {
      previousHtml: string
      previousRegions?: Array<{ region_key: string; content: string }>
      newHtml: string
      newRegions: Array<{ region_key: string; content: string }>
    }) => {
      // Apply the new shell + regions optimistically so the document updates
      // instantly for both typed chat and the Realtime voice collaborator.
      const currentDocument = documentRef.current
      const newKeys = new Set(
        newRegions.map((region) => region.region_key),
      )
      const previousRegionContents = new Map(
        previousRegions.map((region) => [
          region.region_key,
          region.content,
        ]),
      )
      const pending = regionSaveControllerRef.current?.getPending() ?? {}
      const snapshotRegions = buildRegionSnapshot(
        currentDocument.regions,
        pending,
        Object.fromEntries(previousRegionContents),
      )
        .filter(
          (region) =>
            !newKeys.has(region.region_key) ||
            previousRegionContents.has(region.region_key),
        )
      const snapshotKeys = new Set(
        snapshotRegions.map((region) => region.region_key),
      )
      for (const region of previousRegions) {
        if (!snapshotKeys.has(region.region_key)) {
          snapshotRegions.push(region)
        }
      }
      undoStackRef.current.push({
        htmlContent: previousHtml,
        regions: snapshotRegions,
        focusRegionKey: activeRegionRef.current ?? undefined,
      })
      redoStackRef.current = []
      if (undoStackRef.current.length > 30) undoStackRef.current.shift()
      lastStructuralOpRef.current = Date.now()
      resetCharacterUndoTracking()
      // A whole-block Docsmith replacement can reuse the anchor region key.
      // Discard any queued/local crash draft for those authoritative rows
      // before rebuilding, otherwise stale text can repaint over the accepted
      // AI edit and later retry back into the database.
      regionSaveControllerRef.current?.discard(
        newRegions.map((region) => region.region_key),
      )
      setDocument((prev) => {
        const kept = prev.regions.filter(
          (region) => !newKeys.has(region.region_key),
        )
        const inserted = newRegions.map((region) => ({
          id: `optimistic-${region.region_key}`,
          document_id: prev.id,
          region_key: region.region_key,
          content: region.content,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }))
        return {
          ...prev,
          html_content: newHtml,
          regions: [...kept, ...inserted],
        }
      })
      setDocumentRefreshKey((key) => key + 1)
      scheduleAutoVersion()
      setVersionHistoryRefreshKey((key) => key + 1)
      return refreshDocumentAfterEdit({
        html: newHtml,
        regions: Object.fromEntries(
          newRegions.map((region) => [region.region_key, region.content]),
        ),
      })
    },
    [refreshDocumentAfterEdit, resetCharacterUndoTracking, scheduleAutoVersion],
  )

  const applyReplacedDocument = useCallback(
    async ({
      newHtml,
      newRegions,
    }: {
      newHtml: string
      newRegions: Array<{ region_key: string; content: string }>
    }) => {
      pushUndo()
      regionSaveControllerRef.current?.discard(
        document.regions.map((region) => region.region_key),
      )
      setDocument((previous) => ({
        ...previous,
        html_content: newHtml,
        regions: newRegions.map((region) => ({
          id: `docsmith-transform-${region.region_key}`,
          document_id: previous.id,
          region_key: region.region_key,
          content: region.content,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })),
      }))
      setActiveRegion(null)
      setCurrentSelection(null)
      setDocumentRefreshKey((key) => key + 1)
      setVersionHistoryRefreshKey((key) => key + 1)
      scheduleAutoVersion()
      await refreshDocumentAfterEdit({
        html: newHtml,
        regions: Object.fromEntries(
          newRegions.map((region) => [region.region_key, region.content]),
        ),
      })
    },
    [
      document.regions,
      pushUndo,
      refreshDocumentAfterEdit,
      scheduleAutoVersion,
    ],
  )

  const applyStructuredDocsmithProposal = useCallback(
    async (proposal: {
      commands: StructuredCommand[]
      targetChecks: StructuredTargetCheck[]
      acceptedCommandIndexes?: number[]
    }) => {
      const editor = structuredEditorRef.current
      if (!editor || !document.structured_projection) {
        return {
          applied: false,
          appliedCommandIndexes: [],
          conflicts: [{ message: 'The editor is not ready.' }],
          theme: document.structured_projection?.theme ?? DEFAULT_STRUCTURED_THEME,
        }
      }
      const result = await editor.applyProposal(proposal)
      if (result.applied) {
        scheduleAutoVersion()
        setVersionHistoryRefreshKey((key) => key + 1)
        await refreshDocumentAfterEdit()
      }
      return result
    },
    [
      document.structured_projection,
      refreshDocumentAfterEdit,
      scheduleAutoVersion,
    ],
  )

  const resolveStructuredDocsmithCursorTarget = useCallback(
    (nodeId: string | null, range?: { from: number; to: number }) =>
      structuredEditorRef.current?.resolveAgentCursorTarget(nodeId, range) ??
      null,
    [],
  )

  // updateRegion no longer touches documents.updated_at or the RSC
  // cache on every keystroke (P1.4). Catch up periodically + on
  // blur/unload so dashboard recency and the /site/<slug> cache stay
  // approximately current. Only fires when the user actually edited.
  useEffect(() => {
    if (isShared || !isEditing) return
    let lastTouchAt = 0
    const TOUCH_INTERVAL_MS = 30_000
    const maybeTouch = () => {
      if (!hasEdited) return
      const now = Date.now()
      if (now - lastTouchAt < TOUCH_INTERVAL_MS) return
      lastTouchAt = now
      void touchDocumentTimestamp(document.id).catch((e) =>
        console.error('[document-viewer] touchDocumentTimestamp failed:', e),
      )
    }
    const interval = setInterval(maybeTouch, TOUCH_INTERVAL_MS)
    const onVisibilityChange = () => {
      if (window.document.visibilityState === 'hidden') maybeTouch()
    }
    const onPageHide = () => maybeTouch()
    window.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      clearInterval(interval)
      window.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      // Final touch on unmount if there are pending edits.
      maybeTouch()
    }
  }, [document.id, hasEdited, isShared, isEditing])

  // Auto-version on session boundaries: when the tab is hidden, the page is
  // being unloaded, or the editor unmounts, flush any pending edits into a
  // version snapshot so a session that ends before the idle timer fires is
  // still captured. The idle timer itself lives in handleRegionChange.
  useEffect(() => {
    if (isShared || !isEditing) return
    const onVisibilityChange = () => {
      if (window.document.visibilityState === 'hidden') captureAutoVersion()
    }
    const onPageHide = () => captureAutoVersion()
    window.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      captureAutoVersion()
    }
  }, [isShared, isEditing, captureAutoVersion])

  const handlePresent = useCallback(() => {
    setPresentHtml(buildPresentUrl(document.id, document.share_token))
    // Match the frame to the device — Mobile on a phone, Desktop otherwise.
    setPresentMode(prefersMobilePresent() ? 'mobile' : 'desktop')
    setShowPresentDialog(true)
  }, [document.id, document.share_token])

  // Permanently deletes the doc, then navigates away. Authorized for
  // the owner, an admin, or the holder of an anonymous doc's share
  // token/code — the server action re-verifies, so a stale `canDelete`
  // can never delete a doc the caller isn't entitled to.
  const handleConfirmDelete = useCallback(async () => {
    setIsDeletingDocument(true)
    try {
      const result = await deleteDocumentAuthorized(document.id, deleteToken)
      if (result.ok) {
        toast.success('Page deleted')
        // Owners go back to their dashboard; a token-holder guest has
        // no dashboard, so send them home.
        router.push(isOwner ? '/documents' : '/')
        return
      }
      toast.error(result.error || 'Failed to delete page')
    } catch (error) {
      console.error('[v0] Delete document error:', error)
      toast.error('Failed to delete page')
    }
    setIsDeletingDocument(false)
    setShowDeleteDialog(false)
  }, [document.id, deleteToken, isOwner, router])

  // ── Exit flow: save a shared doc to "Shared with me" ──────────────
  // A non-owner who exits the doc is asked whether to keep it. Save
  // records it via recordSharedDocument so it shows on their dashboard
  // under "Shared with me".
  const handleExitSave = useCallback(async () => {
    setIsSavingShared(true)
    try {
      const method: 'link' | 'code' =
        typeof window !== 'undefined' &&
        window.location.pathname.startsWith('/s/')
          ? 'code'
          : 'link'
      await recordSharedDocument(document.id, method)
      toast.success('Saved to your library.')
    } catch (e) {
      console.error('[v0] save shared doc failed:', e)
      toast.error("Couldn't save — it may not appear in Shared with me.")
    }
    router.push('/documents')
  }, [document.id, router])

  const handleExitSignIn = useCallback(() => {
    // Return the viewer here after auth so exiting again offers the
    // signed-in Save / Discard choice.
    const returnTo =
      typeof window !== 'undefined'
        ? window.location.pathname + window.location.search
        : `/d/${document.id}`
    router.push('/auth/login?redirect=' + encodeURIComponent(returnTo))
  }, [document.id, router])

  const handleSaveAsPdf = useCallback(() => {
    // Browsers don't expose a direct "save as PDF" API — the print dialog
    // is the only path. Open the present route with ?print=1 (which injects
    // print-color-adjust:exact CSS so backgrounds + gradients render and
    // auto-fires window.print()), and the user picks "Save as PDF" in the
    // dialog. That destination is the default on Mac/Chrome.
    const params = new URLSearchParams({ print: '1' })
    if (typeof window !== 'undefined') {
      const token = new URLSearchParams(window.location.search).get('token')
      if (token) params.set('token', token)
    }
    window.open(`/p/${document.id}?${params.toString()}`, '_blank', 'noopener,noreferrer')
  }, [document.id])

  const handleExportHtml = async () => {
    const html = await getRenderedHtml(document.id)
    if (!html) {
      toast.error('Could not export this document as HTML.')
      return
    }

    downloadTextFile(html, `${safeExportName(document.title)}.html`, 'text/html;charset=utf-8')
  }

  const handleExportMarkdown = async () => {
    if (isStructured) {
      const markdown = await getRenderedStructuredMarkdown(document.id)
      if (!markdown) {
        toast.error('Could not export this document as Markdown.')
        return
      }
      downloadTextFile(
        markdown,
        `${safeExportName(document.title)}.md`,
        'text/markdown;charset=utf-8',
      )
      return
    }
    const html = await getRenderedHtml(document.id)
    if (!html) {
      toast.error('Could not export this document as Markdown.')
      return
    }

    const markdown = htmlToMarkdown(html, document.title)
    downloadTextFile(
      markdown,
      `${safeExportName(document.title)}.md`,
      'text/markdown;charset=utf-8',
    )
  }

  // "Quick" PDF — print the current on-screen layout as-is via the browser
  // print dialog. Instant, no server round-trip, no LLM. After the print
  // dialog closes, offer the user a prettier re-typeset option.
  const handleExportPdf = () => {
    handleSaveAsPdf()
    // Show the "want a prettier version?" offer after a brief delay
    // so the print dialog has time to open first.
    setTimeout(() => setShowPrintEditionOffer(true), 1500)
  }

  // "Print edition" PDF — re-author the document into a typeset print
  // edition (cover, deliberate pagination, ink-on-paper type) server-side,
  // render it with headless Chromium. Takes up to a couple of minutes
  // (LLM pass + Chromium render), so — mirroring handleExportForGoogleDocs
  // above — the dialog opens IMMEDIATELY and shows a blocking loading
  // state until the result (or an error) comes back, instead of a toast
  // that can time out or get dismissed while the request is still
  // running. The run-id ref discards a stale response if the user
  // cancels/retries before it lands.
  const handleExportPrintEditionPdf = () => {
    const runId = ++printEditionRunIdRef.current
    setPrintEditionResult(null)
    setPrintEditionError(null)
    setPrintEditionDialogOpen(true)
    void (async () => {
      try {
        const result = await buildPrintEditionPdf(document.id, document.title)
        if (runId !== printEditionRunIdRef.current) return
        if ('error' in result) {
          setPrintEditionError(result.error)
          return
        }
        setPrintEditionResult(result)
      } catch (e) {
        if (runId !== printEditionRunIdRef.current) return
        console.error('[print-edition-pdf] failed:', e)
        setPrintEditionError('Could not generate the print edition. Please try again.')
      }
    })()
  }

  // Called from the dialog's Download button — decode base64 → Blob →
  // trigger the browser download as a direct result of the click, not
  // an automatic download the moment generation finishes (which is
  // easy to miss if you looked away during a multi-minute wait).
  const handlePrintEditionDownload = () => {
    if (!printEditionResult) return
    const byteChars = atob(printEditionResult.base64)
    const bytes = new Uint8Array(byteChars.length)
    for (let i = 0; i < byteChars.length; i++) {
      bytes[i] = byteChars.charCodeAt(i)
    }
    const blob = new Blob([bytes], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const a = window.document.createElement('a')
    a.href = url
    a.download = printEditionResult.filename
    window.document.body.appendChild(a)
    a.click()
    window.document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Cancel an in-flight run, dismiss a result, or dismiss an error.
  // Bumps the run-id so a delayed response can't pop the dialog back
  // open or overwrite a fresh retry's result.
  const handlePrintEditionCancel = () => {
    printEditionRunIdRef.current += 1
    setPrintEditionResult(null)
    setPrintEditionError(null)
    setPrintEditionDialogOpen(false)
  }

  // Open the dialog FIRST (so the user has explicit context for the
  // ~1 min wait — they're staring at a modal, not wondering whether
  // anything is happening), THEN kick off the LLM. Result lands
  // back in `gdocsExport` and the dialog swaps from loading to
  // preview + buttons. The run-id ref lets us discard results from
  // cancelled runs (user closes the dialog before the LLM returns).
  const handleExportForGoogleDocs = (forceRegenerate = false) => {
    // Use cached result if available (same document, not forced)
    if (!forceRegenerate && gdocsCacheRef.current?.docId === document.id) {
      setGdocsExport(gdocsCacheRef.current.result)
      setGdocsDialogOpen(true)
      return
    }
    const runId = ++gdocsRunIdRef.current
    setGdocsExport(null)
    setGdocsDialogOpen(true)
    void (async () => {
      try {
        const result = await buildHtmlForGoogleDocsPaste(document.id)
        // User cancelled / restarted — drop this result on the floor.
        if (runId !== gdocsRunIdRef.current) return
        if (!result) {
          toast.error(
            'Could not generate Google Docs HTML. Check that OPENAI_API_KEY is configured and try again.',
          )
          setGdocsDialogOpen(false)
          return
        }
        if ('error' in result) {
          toast.error(result.error)
          setGdocsDialogOpen(false)
          return
        }
        // Cache the result for this document
        gdocsCacheRef.current = { docId: document.id, result }
        setGdocsExport(result)
      } catch (e) {
        if (runId !== gdocsRunIdRef.current) return
        console.error('[copy-for-gdocs] failed:', e)
        toast.error('Generation failed — please try again.')
        setGdocsDialogOpen(false)
      }
    })()
  }

  // Called from the dialog's Copy button. Clipboard write happens
  // inside this user-gesture handler, so browsers consistently
  // accept it without a permission prompt.
  const handleGdocsCopy = async () => {
    if (!gdocsExport) return
    if (typeof navigator === 'undefined' || !navigator.clipboard?.write) {
      toast.error('Your browser doesn\'t support clipboard copy. Use Download instead.')
      return
    }
    const ClipboardItemCtor =
      (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem
    if (!ClipboardItemCtor) {
      toast.error('Your browser doesn\'t support rich clipboard copy. Use Download instead.')
      return
    }
    try {
      const item = new ClipboardItemCtor({
        'text/html': new Blob([gdocsExport.html], { type: 'text/html' }),
        'text/plain': new Blob([gdocsExport.plain], { type: 'text/plain' }),
      })
      await navigator.clipboard.write([item])
      toast.success('Copied! Open a Google Doc and paste (Cmd/Ctrl+V).', { duration: 6000 })
    } catch (e) {
      console.error('[copy-for-gdocs] clipboard write failed:', e)
      toast.error(
        e instanceof Error && e.name === 'NotAllowedError'
          ? 'Clipboard access denied. Try again or use Download.'
          : 'Copy failed — try Download instead.',
      )
    }
  }

  // Called from the dialog's Download button. Triggers a browser
  // download for the .html file so the user can drag it into Google
  // Drive (which auto-converts on import) or open in a browser tab
  // and copy from there. No clipboard side-effects.
  const handleGdocsDownload = () => {
    if (!gdocsExport) return
    downloadTextFile(
      gdocsExport.html,
      `${safeExportName(document.title)}-for-google-docs.html`,
      'text/html;charset=utf-8',
    )
    toast.success('Downloaded. Drag the file into Google Drive to import.', {
      duration: 6000,
    })
  }

  // Cancel an in-flight or completed export. Bumps the run-id so any
  // pending LLM response is discarded (won't pop a stale dialog).
  const handleGdocsCancel = () => {
    gdocsRunIdRef.current += 1
    setGdocsExport(null)
    setGdocsDialogOpen(false)
  }

  const downloadTextFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = window.document.createElement('a')
    a.href = url
    a.download = filename
    window.document.body.appendChild(a)
    a.click()
    window.document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleRedetectRegions = async () => {
    if (isRedetecting || readOnly) return
    
    try {
      setIsRedetecting(true)
      const result = await redetectRegions(document.id)
      console.log("[v0] Re-detected regions:", result)
      // Hard reload — the doc structure (regions / shell HTML) has changed
      // and the local React state can't reconcile it cleanly.
      window.location.reload()
    } catch (error) {
      console.error("[v0] Re-detect regions failed:", error)
      setIsRedetecting(false)
    }
  }

  const handleBeautifyDocument = useCallback(async (
    template: BeautifyTemplateId,
    instructions: string,
    provider: BeautifyProviderId,
    precomputedHtml: string,
  ) => {
    if (readOnly) return
    if (!user) {
      setShowBeautifyDialog(false)
      setShowSignInPrompt(true)
      return
    }

    try {
      setIsBeautifying(true)
      const result = await beautifyDocument(document.id, template, instructions, provider, precomputedHtml)
      if (!result.ok) {
        toast.error(result.error)
        return
      }

      // Beautify already saves a version-history rollback server-side,
      // but also record a Cmd+Z entry — the version panel is a much
      // heavier recovery path than a quick undo.
      pushUndo()
      setDocument(result.document)
      setHasEdited(false)
      setShowBeautifyDialog(false)
      setActivePanel('versions')
      toast.success(
        result.rollbackVersionNumber
          ? `Document beautified. Rollback saved as Version ${result.rollbackVersionNumber}.`
          : result.rollbackDocumentId
            ? 'Document beautified. Version History was unavailable, so a private rollback copy was added to your library.'
            : 'Document beautified. A rollback version was saved.',
      )
    } catch (error) {
      console.error('[document-viewer] Beautify failed:', error)
      toast.error(error instanceof Error ? error.message : 'Could not beautify document')
    } finally {
      setIsBeautifying(false)
    }
  }, [document.id, readOnly, user, pushUndo])

  const togglePanel = (panel: PanelType) => {
    setActivePanel((current) => {
      // Clear active comment when closing the comments panel
      if (current === 'comments' && panel === 'comments') {
        setActiveCommentId(null)
      }
      return current === panel ? 'none' : panel
    })
  }

  // Inline rename. Optimistic local update so the title in the header
  // changes immediately; server action persists in the background. If
  // it fails, EditableTitle reverts the input value (its own catch),
  // and we toast — but we also need to roll back the optimistic local
  // doc so the header doesn't keep showing the failed name.
  const handleRenameDoc = useCallback(
    async (next: string) => {
      const previous = document.title
      setDocument((prev) => ({ ...prev, title: next }))
      try {
        await updateDocumentTitle(document.id, next)
      } catch (err) {
        setDocument((prev) => ({ ...prev, title: previous }))
        toast.error("Couldn't rename document")
        throw err
      }
    },
    [document.id, document.title],
  )

  const handleVersionRestore = () => {
    // Same reasoning as the structural mutations — restoring a version
    // changes both regions and shell, so hard reload is the only path
    // that won't leave the editor in a divergent state.
    if (typeof window !== 'undefined') window.location.reload()
  }

  // ── Block-controls action handlers ────────────────────────────────────
  //
  // All structural mutations follow the same pattern: optimistic-update
  // local document state from the action's RegionMutationResult.newHtml,
  // toast on failure, do nothing else on success (the new shell already
  // contains the new placeholders; existing region content carries over).
  //
  // We do a hard reload after delete / move / convert to make sure the
  // shadow-DOM viewer rebuilds — the previous attempt at in-place
  // updates here was the source of the "stuck bad state" bugs noted at
  // line 73-82. PR3 will design a smarter selection-aware refresh.

  // After a structural mutation, refetch the doc + regions from the
  // server and apply the result to local state directly.
  //
  // Why not router.refresh()? Local `document` state is only seeded
  // once from initialDocument (per the explicit decision documented
  // at line 73-82) — re-running the server component does NOT update
  // local state, so the new shell HTML never reaches ShadowDomViewer.
  // Result: slash-menu picks "did nothing" until the user manually
  // hit reload. router.refresh would still be needed for OTHER server
  // state (RSC caches), but for the doc itself we control state here.
  //
  // Why not window.location.reload()? Full nav drops Liveblocks,
  // scroll position, focus, and flashes white. The targeted refetch
  // below preserves all of that.
  //
  // Past optimistic-update bugs at line 73-82 were caused by
  // unconditional initialDocument syncing while the user was still
  // typing. Here we only refetch on explicit caller demand
  // (after a structural action), not on every prop change.
  // Optional: caller can pass a regionKey to focus once the refetched
  // doc renders. Used after + / slash-menu inserts so the user lands
  // straight in the new block ready to type — without it, the new
  // region looks identical to surrounding empty placeholders and the
  // mutation appears to do nothing.
  //
  // Focus has to wait two beats: setDocument schedules a React re-
  // render, ShadowDomViewer's main effect rebuilds the shadow tree,
  // THEN we can query the new element. RAF + setTimeout staircase
  // covers both ticks across browsers.
  // Optimistic, refetch-free apply. Most structural mutations now hand
  // us back the new shell HTML (RegionMutationResult.newHtml) plus the
  // new region's key + initial content. We can update local state from
  // those values directly — no second network roundtrip, no perceptible
  // pause between Enter and the new block appearing.
  //
  // Falls back to a full refetch when the caller doesn't have an inline
  // result (e.g. version restore, comment realtime). Pass `optimistic`
  // with the action's result to skip the fetch.
  const reloadDoc = useCallback(
    async (
      focusRegionKey?: string,
      optimistic?: {
        newHtml: string
        newRegions?: Array<{ region_key: string; content: string }>
        removedRegionKeys?: string[]
      },
      // Where to land the caret in the focused region. Defaults to 'end'
      // (correct for inserts / new empty blocks). A mid-sentence split wants
      // 'start' so the caret sits before the tail text, not after it.
      focusCaret: 'start' | 'end' | number = 'end',
      // skipUndoPush: used ONLY by handleStructuralUndo/handleStructuralRedo
      // themselves, which apply a popped snapshot via this same optimistic
      // path — pushing there would re-record the state undo/redo is moving
      // AWAY from, corrupting the stack. Every other caller gets an
      // automatic undo entry; individual mutation handlers must NOT call
      // pushUndo() themselves anymore (that would double-push).
      opts?: { skipUndoPush?: boolean; undoEntry?: UndoEntry },
    ) => {
      try {
        // Stash focus FIRST so the deferred-focus effect has it ready
        // by the time React commits the new html_content. Reset on
        // every call (even when focusRegionKey is undefined) so a
        // stale ref from a prior failed lookup doesn't accidentally
        // re-fire on a later unrelated state change.
        pendingFocusRef.current = focusRegionKey
          ? { key: focusRegionKey, caret: focusCaret }
          : null

        if (optimistic) {
          // Stamp every key this mutation touches BEFORE the server write goes
          // out, so the INSERT/DELETE WAL events it produces are recognised as
          // our own echo instead of triggering a self-inflicted full-document
          // refetch. This is the single choke point for structural mutations,
          // so every caller gets the suppression for free.
          noteLocalStructuralChange([
            ...(optimistic.newRegions ?? []).map((r) => r.region_key),
            ...(optimistic.removedRegionKeys ?? []),
          ])

          // Apply the action's returned shell + region patches directly.
          // The viewer treats html_content + regions as its source of
          // truth; updating both together keeps them consistent without
          // hitting the server again.
          setDocument((prev) => {
            // Record the pre-mutation snapshot for Cmd+Z. This is the
            // SINGLE choke point for structural-undo bookkeeping — every
            // caller that hands reloadDoc an optimistic patch (block
            // split/delete/convert/move/insert, image ops, AI applies,
            // refine, transcription) gets undo coverage for free, instead
            // of each one having to remember to call pushUndo() itself
            // (which is exactly how most of them ended up NOT undo-safe).
            if (!opts?.skipUndoPush) {
              undoStackRef.current.push(
                opts?.undoEntry ?? {
                  htmlContent: prev.html_content,
                  regions: getRegionSnapshot(prev.regions),
                  focusRegionKey: activeRegionRef.current ?? undefined,
                },
              )
              redoStackRef.current = []
              if (undoStackRef.current.length > 30) undoStackRef.current.shift()
              resetCharacterUndoTracking()
            }
            const removed = new Set(optimistic.removedRegionKeys ?? [])
            const newKeys = new Set(
              (optimistic.newRegions ?? []).map((r) => r.region_key),
            )
            const kept = prev.regions.filter(
              (r) => !removed.has(r.region_key) && !newKeys.has(r.region_key),
            )
            // Synthesize EditableRegion shape for new rows. Only
            // region_key + content are read by the viewer; the other
            // fields get filled in next time the doc is fetched fresh.
            const inserted = (optimistic.newRegions ?? []).map((r) => ({
              id: `optimistic-${r.region_key}`,
              document_id: prev.id,
              region_key: r.region_key,
              content: r.content,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }))
            return {
              ...prev,
              html_content: optimistic.newHtml,
              regions: [...kept, ...inserted],
            }
          })
        } else {
          const fresh = await getDocument(document.id)
          if (fresh) setDocument(fresh)
        }

        // Comment refresh — moved OUT of the focus path. Used to be
        // awaited here, blocking the new block's focus by 100-300ms
        // for a Supabase round-trip the user doesn't perceive (badges
        // and marks update a moment later). Now we schedule it during
        // browser idle time so focus + caret land first.
        const refreshComments = () => {
          fetchCommentDataRef
            .current()
            .then(() => {
              setCommentRefreshKey((k) => k + 1)
              if (typeof window !== 'undefined') {
                ;(window as unknown as Record<string, unknown>).__html_docs_last_comment_refresh =
                  Date.now()
              }
            })
            .catch((e) =>
              console.error('[document-viewer] comment refresh after reload failed:', e),
            )
        }
        const w = typeof window !== 'undefined' ? (window as Window & {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
        }) : null
        if (w?.requestIdleCallback) {
          w.requestIdleCallback(refreshComments, { timeout: 500 })
        } else {
          setTimeout(refreshComments, 100)
        }
      } catch (err) {
        console.error('[document-viewer] refetch failed:', err)
        router.refresh()
      }
    },
    // fetchCommentData accessed via fetchCommentDataRef so it doesn't
    // affect reloadDoc's identity (and therefore doesn't churn every
    // downstream useCallback that depends on reloadDoc).
    [
      document.id,
      getRegionSnapshot,
      noteLocalStructuralChange,
      resetCharacterUndoTracking,
      router,
    ],
  )

  // Deferred focus — runs after document.html_content updates AND
  // ShadowDomViewer's child effect rebuilds the shadow tree. Replaces
  // the old setTimeout(30ms) × 8 retry loop, which spent up to 240ms
  // in dead time even on the happy path because React's commit cycle
  // wasn't synchronous with the focus attempt.
  //
  // Why useEffect (not useLayoutEffect): the shadow rebuild is a
  // side-effect of ShadowDomViewer's own useEffect (not a layout
  // effect), so by the time the parent's useEffect fires the new
  // region element is in place. useLayoutEffect would fire BEFORE
  // child useEffects in React 18, missing the rebuild.
  useEffect(() => {
    const pending = pendingFocusRef.current
    if (!pending) return
    const focusKey = pending.key
    const root = shadowRootRef.current
    if (!root) return
    const el = root.querySelector(
      `[data-editable-region="${CSS.escape(focusKey)}"]`,
    ) as HTMLElement | null
    if (!el) return // rebuild hasn't happened yet — try again next html update
    pendingFocusRef.current = null
    perf.mark('enter', 'focus-found')
    setActiveRegion(focusKey)
    el.focus()
    // Place caret at end of region. Todo blocks: target the inner
    // <span> so the cursor lands AFTER the (contenteditable=false)
    // checkbox, not before it.
    //
    // window.document — the bare `document` identifier in this
    // component is shadowed by the local useState (`const [document,
    // setDocument] = useState(...)`), so calling .createRange() on it
    // would hit DocumentWithRegions, not the browser DOM. The same
    // bug existed in the prior tryFocus loop but was hidden by
    // requestAnimationFrame's silent error swallowing — the new
    // useEffect bubbles the throw straight to React.
    const win = window
    const range = win.document.createRange()
    const editable =
      el.tagName === 'DIV' && el.classList.contains('todo')
        ? (el.querySelector('span') ?? el)
        : el
    range.selectNodeContents(editable)
    if (typeof pending.caret === 'number') {
      // Merge-on-Backspace needs the caret at the exact join, even when
      // the previous block contains nested inline markup. Walk visible text
      // nodes instead of treating serialized HTML length as a DOM offset.
      const walker = win.document.createTreeWalker(
        editable,
        NodeFilter.SHOW_TEXT,
      )
      let remaining = Math.max(0, pending.caret)
      let textNode = walker.nextNode()
      while (textNode) {
        const length = textNode.textContent?.length ?? 0
        if (remaining <= length) {
          range.setStart(textNode, remaining)
          range.collapse(true)
          break
        }
        remaining -= length
        textNode = walker.nextNode()
      }
      if (!textNode) range.collapse(false)
    } else {
      // collapse(true) → caret at START (split tail); false → END.
      range.collapse(pending.caret === 'start')
    }
    const sel =
      (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    if (sel) {
      sel.removeAllRanges()
      sel.addRange(range)
    }
    // Instant (not smooth) — a structural edit should land the caret
    // without an animated scroll lurch. Smooth scrolling here made every
    // Enter feel like the page was sliding around under the cursor.
    el.scrollIntoView({ block: 'nearest', behavior: 'auto' })
    perf.end('enter', 'focus-applied')
    // Only depend on html_content — regions changes on every keystroke
    // and we don't want this effect re-running on every character. All
    // structural mutations that need focus pass `optimistic.newHtml`
    // through reloadDoc, so html_content is the canonical signal that
    // the shell has been rebuilt.
  }, [document.html_content])

  const handleAddBlockBelow = useCallback(
    async (regionKey: string) => {
      // Do not expose an editable optimistic block before its database row
      // exists. Typing and then clicking Done could race the background
      // structural insert: the local-only block looked real, but a failed or
      // delayed insert made it disappear on the next rebuild. The atomic
      // server mutation is the visibility boundary for a new block.
      const newKey = `region-${(crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 8)}`
      const result = await insertEmptyRegion(
        document.id,
        regionKey,
        'p',
        newKey,
      )
      if (!result.ok) {
        toast.error(`Couldn't add block: ${result.error}`)
        return
      }
      reloadDoc(result.newRegionKey, {
        newHtml: result.newHtml,
        newRegions: result.newRegionKey
          ? [{ region_key: result.newRegionKey, content: result.newRegionContent ?? '' }]
          : [],
      })
    },
    [document.id, reloadDoc],
  )

  // ── Structural undo/redo handlers ─────────────────────────────────
  const handleStructuralUndo = useCallback((): boolean => {
    // If character-level edits (typing, paste) have occurred since the
    // last structural op, let the browser's native undo handle Cmd+Z.
    // The browser's undo stack knows exactly what to restore for those
    // edits; popping the structural stack here would revert to a stale
    // snapshot and undo far more than the user expects.
    if (charEditsSinceStructuralRef.current) {
      return false
    }
    const entry = undoStackRef.current.pop()
    if (!entry) return false
    const expectedCurrentHtml = document.html_content

    // Push current state to redo before restoring
    redoStackRef.current.push({
      htmlContent: document.html_content,
      regions: getRegionSnapshot(document.regions),
      focusRegionKey: activeRegion ?? undefined,
    })
    regionSaveControllerRef.current?.discard([
      ...new Set([
        ...document.regions.map((region) => region.region_key),
        ...entry.regions.map((region) => region.region_key),
      ]),
    ])
    lastStructuralOpRef.current = Date.now()
    resetCharacterUndoTracking()

    // Optimistically restore local state. skipUndoPush: this IS the undo
    // stack's own pop — recording it again would push the state we're
    // undoing AWAY FROM right back onto the stack.
    reloadDoc(entry.focusRegionKey, {
      newHtml: entry.htmlContent,
      newRegions: entry.regions,
    }, 'end', { skipUndoPush: true })
    setDocumentRefreshKey((key) => key + 1)

    // Background server sync. The caller's current shell is the compare-and-
    // swap precondition; loading the latest shell inside the action would
    // otherwise let a stale client overwrite a collaborator's block change.
    const requestId = ++structuralRestoreRequestRef.current
    void restoreDocumentSnapshot(
      document.id,
      expectedCurrentHtml,
      entry.htmlContent,
      entry.regions,
    )
      .then(async (result) => {
        if (result.ok || requestId !== structuralRestoreRequestRef.current) {
          return
        }
        redoStackRef.current.pop()
        undoStackRef.current.push(entry)
        toast.error(`Undo couldn't be saved: ${result.error}`)
        const fresh = await getDocument(document.id)
        if (fresh) setDocument(fresh)
      })
      .catch(async (error) => {
        if (requestId !== structuralRestoreRequestRef.current) return
        console.error('[document-viewer] structural undo server sync failed:', error)
        redoStackRef.current.pop()
        undoStackRef.current.push(entry)
        toast.error('Undo sync failed — refreshing')
        const fresh = await getDocument(document.id)
        if (fresh) setDocument(fresh)
      })

    return true
  }, [
    activeRegion,
    document,
    getRegionSnapshot,
    reloadDoc,
    resetCharacterUndoTracking,
  ])

  const handleStructuralRedo = useCallback((): boolean => {
    const entry = redoStackRef.current.pop()
    if (!entry) return false
    const expectedCurrentHtml = document.html_content

    // Push current state to undo before restoring
    undoStackRef.current.push({
      htmlContent: document.html_content,
      regions: getRegionSnapshot(document.regions),
      focusRegionKey: activeRegion ?? undefined,
    })
    regionSaveControllerRef.current?.discard([
      ...new Set([
        ...document.regions.map((region) => region.region_key),
        ...entry.regions.map((region) => region.region_key),
      ]),
    ])
    lastStructuralOpRef.current = Date.now()
    resetCharacterUndoTracking()

    // skipUndoPush: this is the redo stack's own pop, already re-recorded
    // onto undoStackRef above — reloadDoc must not push a second time.
    reloadDoc(entry.focusRegionKey, {
      newHtml: entry.htmlContent,
      newRegions: entry.regions,
    }, 'end', { skipUndoPush: true })
    setDocumentRefreshKey((key) => key + 1)

    const requestId = ++structuralRestoreRequestRef.current
    void restoreDocumentSnapshot(
      document.id,
      expectedCurrentHtml,
      entry.htmlContent,
      entry.regions,
    )
      .then(async (result) => {
        if (result.ok || requestId !== structuralRestoreRequestRef.current) {
          return
        }
        undoStackRef.current.pop()
        redoStackRef.current.push(entry)
        toast.error(`Redo couldn't be saved: ${result.error}`)
        const fresh = await getDocument(document.id)
        if (fresh) setDocument(fresh)
      })
      .catch(async (error) => {
        if (requestId !== structuralRestoreRequestRef.current) return
        console.error('[document-viewer] structural redo server sync failed:', error)
        undoStackRef.current.pop()
        redoStackRef.current.push(entry)
        toast.error('Redo sync failed — refreshing')
        const fresh = await getDocument(document.id)
        if (fresh) setDocument(fresh)
      })

    return true
  }, [
    activeRegion,
    document,
    getRegionSnapshot,
    reloadDoc,
    resetCharacterUndoTracking,
  ])

  const handleMenuOpen = useCallback(
    (regionKey: string) => {
      // Resolve the bounds from the live element first. BlockControls can
      // remain visible from the focused block after hover state clears, and
      // structural edits replace Shadow DOM nodes wholesale. In either case
      // hoveredBounds may be null or belong to a different region even though
      // the user clicked a valid block's menu button.
      const regionElement = shadowRootRef.current?.querySelector(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      ) as HTMLElement | null
      const bounds =
        regionElement?.getBoundingClientRect() ??
        (hoveredRegion === regionKey ? hoveredBounds : null) ??
        (activeRegion === regionKey ? activeBounds : null)
      if (!bounds) {
        // The block was removed between pointer-down and click. There is no
        // menu to open, but this expected deletion race is not an error.
        setBlockMenu(null)
        return
      }
      // The 32px width covers the +/⋮ pair; menu opens to the right
      // edge of the ⋮ button (which is the rightmost of the two).
      setBlockMenu({
        regionKey,
        isHtmlBlock: regionElement?.getAttribute('data-html-block') === 'true',
        anchorRect: {
          top: bounds.top + bounds.height / 2 - 12,
          left: bounds.left + bounds.width + 8,
          width: 24,
          height: 24,
        },
      })
    },
    [activeBounds, activeRegion, hoveredBounds, hoveredRegion],
  )

  const openHtmlBlockEditor = useCallback(
    (regionKey: string) => {
      setBlockMenu(null)
      setHtmlBlockDialog({
        mode: 'edit',
        regionKey,
        initialHtml: regionsMap[regionKey] ?? '',
      })
    },
    [regionsMap],
  )

  const handleHtmlBlockSubmit = useCallback(
    async (blockContent: string) => {
      const pending = htmlBlockDialog
      if (!pending) return

      if (pending.mode === 'edit') {
        const result = await updateHtmlBlock(
          document.id,
          pending.regionKey,
          blockContent,
        )
        if (!result.ok) throw new Error(result.error)
        applyDiscreteRegionEdit(
          pending.regionKey,
          result.newRegionContent ?? blockContent,
        )
        setHtmlBlockDialog(null)
        return
      }

      let result: RegionMutationResult
      await regionSaveControllerRef.current?.flush()
      regionSaveControllerRef.current?.discard([pending.regionKey])
      if (pending.regionIsBlank) {
        // Match every other insert-only slash block: replace the blank
        // paragraph with the atomic block, then focus a fresh paragraph
        // below it.
        await updateRegion(document.id, pending.regionKey, '', { flush: true })
        result = await convertRegionType(
          document.id,
          pending.regionKey,
          'html',
          undefined,
          blockContent,
        )
      } else {
        result = await commitSlashInsertAfter(
          document.id,
          pending.regionKey,
          pending.regionInnerHtml,
          'html',
          undefined,
          blockContent,
        )
      }

      if (!result.ok) throw new Error(result.error)
      const htmlRegionKey = result.mediaRegionKey
      if (!htmlRegionKey) {
        throw new Error('The HTML block was saved without a region key.')
      }

      const focusKey = result.newRegionKey ?? htmlRegionKey
      const newRegions: Array<{ region_key: string; content: string }> = []
      if (!pending.regionIsBlank) {
        newRegions.push({
          region_key: pending.regionKey,
          content: pending.regionInnerHtml,
        })
      }
      newRegions.push({
        region_key: htmlRegionKey,
        content: result.mediaRegionContent ?? blockContent,
      })
      if (result.newRegionKey && result.newRegionKey !== htmlRegionKey) {
        newRegions.push({
          region_key: result.newRegionKey,
          content: result.newRegionContent ?? '',
        })
      }

      reloadDoc(focusKey, {
        newHtml: result.newHtml,
        newRegions,
      })
      setHtmlBlockDialog(null)
    },
    [
      applyDiscreteRegionEdit,
      document.id,
      htmlBlockDialog,
      reloadDoc,
    ],
  )

  // Background image upload: takes the data-URL <img> we wrote
  // optimistically and swaps the src with the real Supabase Storage
  // public URL once the upload completes. Updates both local state
  // (so the next render uses the new URL) and the editable_regions
  // row (so reloads persist the public URL instead of the bloated
  // data URL).
  //
  // Pre-loads the public URL via `new Image()` before swapping so the
  // browser already has it cached when we replace innerHTML — avoids
  // a brief blink between the data URL element being torn down and
  // the new <img src=…> finishing its fetch.
  //
  // Declared HERE (above handleTurnInto/handleSlashInsert/etc.) so
  // those callbacks can safely reference it in their dep arrays. JS
  // const TDZ would otherwise crash at component-render time:
  // useCallback's dep array reads the const value, which doesn't
  // exist yet if declared later. Symptom on prod: "Cannot access 'tp'
  // before initialization".
  const uploadImageInBackground = useCallback(
    (regionKey: string, file: File) => {
      uploadDocImage(document.id, file)
        .then((result) => {
          if (!result.ok) {
            console.error('[document-viewer] image upload failed:', result.error)
            toast.error(`Image upload failed: ${result.error}`)
            return
          }
          const publicUrl = result.url
          // Pre-load to warm cache; only swap after a successful load. If the
          // public URL is temporarily unavailable, the valid data URL remains
          // visible instead of being replaced by a broken image.
          const preload = new Image()
          const swap = () => {
            // Patch the live DOM as well as React state. A focused/resizing
            // region is deliberately skipped by the remote-region patcher;
            // without this direct src swap it can keep the old data URL and a
            // later resize save writes that stale value back to the database.
            const liveRegion = shadowRootRef.current?.querySelector<HTMLElement>(
              `[data-editable-region="${CSS.escape(regionKey)}"]`,
            )
            const liveImage = liveRegion?.querySelector<HTMLImageElement>('img')
            if (liveImage) liveImage.src = publicUrl

            // Preserve any resize dimensions already applied in the DOM, but
            // never persist the editor-only selection class.
            const persistedImage = liveImage?.cloneNode(true) as HTMLImageElement | undefined
            persistedImage?.classList.remove('hdocs-img-selected')
            if (persistedImage && !persistedImage.getAttribute('class')) {
              persistedImage.removeAttribute('class')
            }
            const newContent = persistedImage?.outerHTML ?? `<img src="${publicUrl}" alt="" />`
            setDocument((prev) => ({
              ...prev,
              regions: prev.regions.map((r) =>
                r.region_key === regionKey ? { ...r, content: newContent } : r,
              ),
            }))
            // Persist with flush so the heavy data URL doesn't sit in
            // the row (next reload would re-fetch it as a giant
            // base64 blob otherwise).
            void updateRegion(document.id, regionKey, newContent, { flush: true }).catch((e) => {
              console.error('[document-viewer] public image URL persist failed:', e)
              toast.error('Image uploaded, but its document link could not be saved')
            })
          }
          preload.addEventListener('load', swap, { once: true })
          preload.addEventListener('error', () => {
            console.error('[document-viewer] uploaded image URL failed to load:', publicUrl)
            toast.error('Image uploaded, but its public URL could not be loaded')
          }, { once: true })
          preload.src = publicUrl
        })
        .catch((e) => {
          console.error('[document-viewer] image upload threw:', e)
          toast.error('Image upload failed — please try again')
        })
    },
    [document.id],
  )

  const handleTurnInto = useCallback(
    async (type: BlockType) => {
      if (!blockMenu) return
      const { regionKey } = blockMenu
      setBlockMenu(null)
      // undo entry recorded by reloadDoc below

      // Determine which regions to convert. If the user had a multi-block
      // selection when they opened the block menu, convert ALL selected
      // regions — not just the hovered one.
      const selectedKeys = currentSelection?.regionKeys
      const regionKeys =
        selectedKeys && selectedKeys.length > 1
          ? selectedKeys
          : [regionKey]
      await regionSaveControllerRef.current?.flush()

      // For multi-block conversions, skip image/embed prompts (those are
      // single-block-only operations).
      if (regionKeys.length > 1 && (type.id === 'image' || type.id === 'embed')) {
        // Fall through to single-region conversion
        const result = await convertRegionType(document.id, regionKey, type.id)
        if (!result.ok) {
          toast.error(`Couldn't convert: ${result.error}`)
          return
        }
        const focusKey = result.newRegionKey ?? regionKey
        const newRegions: Array<{ region_key: string; content: string }> = []
        if (result.newRegionKey && result.newRegionKey !== regionKey) {
          newRegions.push({ region_key: regionKey, content: '' })
          newRegions.push({
            region_key: result.newRegionKey,
            content: result.newRegionContent ?? '',
          })
        } else {
          newRegions.push({
            region_key: regionKey,
            content: result.newRegionContent ?? '',
          })
        }
        reloadDoc(focusKey, { newHtml: result.newHtml, newRegions })
        return
      }

      let mediaUrl: string | undefined
      let pendingImageFile: File | null = null
      if (type.id === 'image') {
        // Open the OS file picker. Returns null if cancelled — bail
        // without converting so the user's current block is unchanged.
        const file = await pickImageFile()
        if (!file) return
        const validationError = validateImageForUpload(file)
        if (validationError) {
          toast.error(validationError)
          return
        }
        // Optimistic data URL so the image renders in <50ms. Background
        // upload swaps the src to the Supabase public URL when done.
        mediaUrl = await fileToDataUrl(file)
        pendingImageFile = file
      } else if (type.id === 'embed') {
        const entered = window.prompt('Paste URL to embed (page, video, etc.)')
        if (!entered || !entered.trim()) return
        mediaUrl = entered.trim()
      }

      // ── Multi-block conversion: convert each selected region ──────
      if (regionKeys.length > 1) {
        // Convert all regions server-side sequentially. Each call
        // updates the shell HTML, so we chain them and reload once
        // at the end. We can't use the optimistic path because the
        // HTML changes under each successive conversion.
        let lastResult: RegionMutationResult | null = null
        let allNewRegions: Array<{ region_key: string; content: string }> = []
        for (const rk of regionKeys) {
          const result = await convertRegionType(document.id, rk, type.id)
          if (!result.ok) {
            console.error(`[document-viewer] multi-block turn-into failed for ${rk}:`, result.error)
            continue
          }
          lastResult = result
          allNewRegions.push({
            region_key: rk,
            content: result.newRegionContent ?? '',
          })
        }
        if (lastResult?.ok) {
          // Reload with the final HTML (which has all conversions applied)
          reloadDoc(regionKey, {
            newHtml: lastResult.newHtml,
            newRegions: allNewRegions,
          })
        } else {
          // All conversions failed — refresh from server
          const fresh = await getDocument(document.id)
          if (fresh) setDocument(fresh)
          toast.error("Couldn't convert blocks")
        }
        return
      }

      // ── Single-block conversion (original path) ───────────────────
      // Try optimistic shell rewrite first. Same helper as the slash
      // menu uses; falls back to server for insertOnly types and
      // complex list-unwrap cases.
      const optimistic = optimisticConvertShell(
        document.html_content,
        regionKey,
        type,
      )
      if (optimistic) {
        reloadDoc(regionKey, {
          newHtml: optimistic.newHtml,
          newRegions: [{ region_key: regionKey, content: optimistic.newRowContent }],
        })
        void (async () => {
          try {
            const result = await convertRegionType(
              document.id,
              regionKey,
              type.id,
              mediaUrl,
            )
            if (!result.ok) {
              console.error('[document-viewer] background turn-into failed:', result.error)
              toast.error(`Couldn't save: ${result.error}`)
              const fresh = await getDocument(document.id)
              if (fresh) setDocument(fresh)
            } else {
              applyServerShell(result.newHtml)
            }
          } catch (e) {
            console.error('[document-viewer] background turn-into threw:', e)
            const fresh = await getDocument(document.id)
            if (fresh) setDocument(fresh)
          }
        })()
        return
      }
      const result = await convertRegionType(document.id, regionKey, type.id, mediaUrl)
      if (!result.ok) {
        toast.error(`Couldn't convert: ${result.error}`)
        return
      }
      // For non-insertOnly conversions the server returns the original
      // regionKey. For insertOnly (divider/image/embed) the server
      // appends a trailing paragraph and returns ITS key. Wire both
      // into newRegions so neither one renders as literal {{...}}.
      const focusKey = result.newRegionKey ?? regionKey
      const newRegions: Array<{ region_key: string; content: string }> = []
      if (result.newRegionKey && result.newRegionKey !== regionKey) {
        // insertOnly — original is divider/image/embed (empty), trail
        // is the new paragraph (focus target).
        newRegions.push({ region_key: regionKey, content: '' })
        newRegions.push({
          region_key: result.newRegionKey,
          content: result.newRegionContent ?? '',
        })
      } else {
        newRegions.push({
          region_key: regionKey,
          content: result.newRegionContent ?? '',
        })
      }
      reloadDoc(focusKey, {
        newHtml: result.newHtml,
        newRegions,
      })
      // Image: now that the figure block exists with the data URL as
      // src (mediaUrl), upload to Supabase Storage and swap the src to
      // the public URL. Runs in the background so the user doesn't
      // wait for the upload before seeing the image.
      if (pendingImageFile) {
        uploadImageInBackground(regionKey, pendingImageFile)
      }
    },
    [applyServerShell, blockMenu, currentSelection, document.id, reloadDoc, uploadImageInBackground],
  )

  // Region-preserving block-type change for the TOOLBAR ("Normal text /
  // Heading 1/2/3"). The toolbar used to call execCommand('formatBlock'),
  // which replaces the <p data-editable-region contenteditable> with a bare
  // <h1> that drops BOTH the region attribute and contenteditable — the block
  // then can't hold a caret and typing silently does nothing. Route it through
  // the same optimistic shell rewrite the block menu uses so the region key +
  // editability survive and the caret lands back in the converted block.
  const handleSetBlockType = useCallback(
    (regionKey: string, blockTypeId: BlockTypeId) => {
      if (!regionKey) return
      const type = BLOCK_TYPES.find((t) => t.id === blockTypeId)
      if (!type) return

      // The toolbar dropdown is a Radix menu that traps focus while open and,
      // on close, returns focus to its trigger button — which fights the
      // pendingFocus caret placement, leaving the caret OUT of the document
      // ("pick Heading, then typing does nothing"). Re-assert focus into the
      // converted region a couple of ticks later, after the menu has fully
      // closed and the shadow tree has rebuilt. onCloseAutoFocus on the menu
      // stops the button steal; this makes the caret reliably land in the block.
      const refocusRegionAtEndSoon = (key: string) => {
        const attempt = () => {
          const root = shadowRootRef.current
          const el = root?.querySelector(
            `[data-editable-region="${CSS.escape(key)}"]`,
          ) as HTMLElement | null
          if (!el) return
          el.focus({ preventScroll: true })
          try {
            const range = window.document.createRange()
            range.selectNodeContents(el)
            range.collapse(false) // caret at END so typing continues the text
            const sel =
              (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
              window.getSelection()
            if (sel) {
              sel.removeAllRanges()
              sel.addRange(range)
            }
          } catch {
            /* selection can throw during a transient rebuild; the retry covers it */
          }
        }
        setTimeout(attempt, 90)
        setTimeout(attempt, 220)
      }

      const optimistic = optimisticConvertShell(document.html_content, regionKey, type)
      if (optimistic) {
        // For a plain tag swap (p ↔ h1/h2/h3, quote, callout) the TEXT must
        // carry over — optimisticConvertShell returns '' for these (it has no
        // access to the row content), so preserve the existing region content
        // here. Types with their own initialContent (todo/code) keep it.
        const liveRegion = shadowRootRef.current?.querySelector<HTMLElement>(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        )
        const preserved =
          type.initialContent ??
          liveRegion?.innerHTML ??
          regionsMap[regionKey] ??
          optimistic.newRowContent
        reloadDoc(regionKey, {
          newHtml: optimistic.newHtml,
          newRegions: [{ region_key: regionKey, content: preserved }],
        })
        refocusRegionAtEndSoon(regionKey)
        void (async () => {
          try {
            await regionSaveControllerRef.current?.flush()
            const result = await convertRegionType(document.id, regionKey, type.id)
            if (!result.ok) {
              const fresh = await getDocument(document.id)
              if (fresh) setDocument(fresh)
            } else {
              applyServerShell(result.newHtml)
            }
          } catch (e) {
            console.error('[document-viewer] toolbar block-type convert failed:', e)
          }
        })()
        return
      }

      // No optimistic path (rare) — go straight to the server and reload.
      void (async () => {
        await regionSaveControllerRef.current?.flush()
        const result = await convertRegionType(document.id, regionKey, type.id)
        if (result.ok) {
          reloadDoc(result.newRegionKey ?? regionKey, {
            newHtml: result.newHtml,
            newRegions: [
              { region_key: result.newRegionKey ?? regionKey, content: result.newRegionContent ?? '' },
            ],
          })
          refocusRegionAtEndSoon(result.newRegionKey ?? regionKey)
        } else {
          toast.error(`Couldn't change block type: ${result.error}`)
        }
      })()
    },
    [applyServerShell, document.html_content, document.id, regionsMap, reloadDoc],
  )

  // Persist block-level styles (align, indent) on a region's shell wrapper.
  const handleSetRegionStyle = useCallback(
    (regionKey: string, patch: Record<string, string | null>) => {
      if (!regionKey) return
      void (async () => {
        const res = await setRegionStyle(document.id, regionKey, patch)
        if (!res.ok) {
          toast.error(`Couldn't apply: ${res.error}`)
          return
        }
        reloadDoc(regionKey, {
          newHtml: res.newHtml,
          newRegions: [{ region_key: regionKey, content: regionsMap[regionKey] ?? '' }],
        })
      })()
    },
    [document.id, regionsMap, reloadDoc],
  )

  const handleDuplicateBlock = useCallback(async () => {
    if (!blockMenu) return
    const { regionKey } = blockMenu
    setBlockMenu(null)
    await regionSaveControllerRef.current?.flush()
    const result = await duplicateRegion(document.id, regionKey)
    if (!result.ok) {
      toast.error(`Couldn't duplicate: ${result.error}`)
      return
    }
    reloadDoc(result.newRegionKey, {
      newHtml: result.newHtml,
      newRegions: result.newRegionKey
        ? [{ region_key: result.newRegionKey, content: result.newRegionContent ?? '' }]
        : [],
    })
  }, [blockMenu, document.id, reloadDoc])

  // Background image upload: takes the data-URL <img> we wrote
  // optimistically and swaps the src with the real Supabase Storage
  // public URL once the upload completes. Updates both local state
  // (so the next render uses the new URL) and the editable_regions
  // row (so reloads persist the public URL instead of the bloated
  // data URL).
  //
  // Image drop handler: same flow as paste, but for one-or-more
  // dropped image files. Inserts each in order after the anchor
  // region. Each upload runs independently in the background.
  const handleDropImages = useCallback(
    (anchorRegionKey: string, files: File[]) => {
      void (async () => {
        let insertAfterKey = anchorRegionKey
        for (const file of files) {
          const validationError = validateImageForUpload(file)
          if (validationError) {
            toast.error(`${file.name || 'image'}: ${validationError}`)
            continue
          }
          const dataUrl = await fileToDataUrl(file)
          const result = await insertBlockAfter(
            document.id,
            insertAfterKey,
            'image',
            dataUrl,
          )
          if (!result.ok) {
            toast.error(`Couldn't insert image: ${result.error}`)
            continue
          }
          reloadDoc(result.newRegionKey, {
            newHtml: result.newHtml,
            // insertBlockAfter creates TWO rows for an image: the figure
            // itself and a trailing paragraph used as the focus target.
            // Seed both rows locally. Omitting the figure leaves its shell
            // placeholder without content, so the image stays blank until a
            // full refresh fetches the missing row from the database.
            newRegions: [
              ...(result.mediaRegionKey
                ? [{
                    region_key: result.mediaRegionKey,
                    content: result.mediaRegionContent ?? `<img src="${dataUrl}" alt="" />`,
                  }]
                : []),
              ...(result.newRegionKey
                ? [{
                    region_key: result.newRegionKey,
                    content: result.newRegionContent ?? '',
                  }]
                : []),
            ],
          })
          if (result.mediaRegionKey) {
            uploadImageInBackground(result.mediaRegionKey, file)
            // Subsequent drops anchor on the trailing paragraph so they
            // stack in drop order rather than reverse.
            insertAfterKey = result.newRegionKey ?? result.mediaRegionKey
          }
        }
      })()
    },
    [document.id, reloadDoc, uploadImageInBackground],
  )

  // Image paste handler: when the user pastes an image (e.g. after
  // a screenshot), insert a new figure block right after the region
  // they were in. Same flow as slash-menu image — display data URL
  // optimistically, upload in background, swap to public URL.
  //
  // Returns true so the shadow-dom-viewer paste listener calls
  // preventDefault — otherwise the browser's default paste would
  // also embed the image as a base64 data URL inside the current
  // region's contenteditable, doubling up.
  const handlePasteImage = useCallback(
    (anchorRegionKey: string, file: File): boolean => {
      const validationError = validateImageForUpload(file)
      if (validationError) {
        toast.error(validationError)
        return true // still consume the event
      }
      void (async () => {
        const dataUrl = await fileToDataUrl(file)
        // insertBlockAfter inserts a new figure right after the current
        // region. mediaUrl=dataUrl bakes the data URL into the row so
        // the user sees the image immediately. Background upload then
        // swaps to the Supabase public URL.
        const result = await insertBlockAfter(
          document.id,
          anchorRegionKey,
          'image',
          dataUrl,
        )
        if (!result.ok) {
          toast.error(`Couldn't insert image: ${result.error}`)
          return
        }
        // Apply optimistic state: original region untouched, figure +
        // trail paragraph added. Focus the trail.
        reloadDoc(result.newRegionKey, {
          newHtml: result.newHtml,
          // The image and its trailing focus paragraph are separate regions.
          // Include the image row in the optimistic patch so Cmd/Ctrl+V
          // renders it as soon as the insert action returns, without a page
          // refresh to hydrate the missing content.
          newRegions: [
            ...(result.mediaRegionKey
              ? [{
                  region_key: result.mediaRegionKey,
                  content: result.mediaRegionContent ?? `<img src="${dataUrl}" alt="" />`,
                }]
              : []),
            ...(result.newRegionKey
              ? [{
                  region_key: result.newRegionKey,
                  content: result.newRegionContent ?? '',
                }]
              : []),
          ],
        })
        // Fire background upload targeting the figure (mediaRegionKey).
        if (result.mediaRegionKey) {
          uploadImageInBackground(result.mediaRegionKey, file)
        }
      })()
      return true
    },
    [document.id, reloadDoc, uploadImageInBackground],
  )

  // patch local state immediately, then fire deleteRegion in the
  // background. Avoids the ~300-500ms server round-trip showing up as
  // a stutter between the user pressing Backspace / Delete and the
  // block actually disappearing. On server failure: toast + refetch
  // to repair divergence.
  const optimisticDelete = useCallback(
    (regionKey: string, focusPrev: boolean) => {
      // Look up previous region's key BEFORE we mutate anything, so we
      // can drop the cursor there post-delete. Skip non-navigable
      // regions (HR/IFRAME) — landing the cursor on a divider makes
      // it visually disappear.
      let prevKey: string | undefined
      const root = shadowRootRef.current
      if (root && focusPrev) {
        const all = Array.from(
          root.querySelectorAll('[data-editable-region]'),
        ) as HTMLElement[]
        const target = root.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        ) as HTMLElement | null
        if (target) {
          const idx = all.indexOf(target)
          // Walk backward to find the nearest editable (text) region.
          for (let i = idx - 1; i >= 0; i--) {
            const candidate = all[i]
            if (candidate.tagName !== 'HR' && candidate.tagName !== 'IFRAME') {
              prevKey = candidate.getAttribute('data-editable-region') ?? undefined
              break
            }
          }
        }
      }

      // Rewrite html_content client-side to remove the region's element.
      // DOMParser is available in the browser; this code only ever runs
      // client-side (component is "use client").
      const currentHtml = document.html_content
      const undoEntry = captureUndoEntry(currentHtml)
      let newHtml = currentHtml
      try {
        const parser = new window.DOMParser()
        const parsed = parser.parseFromString(currentHtml, 'text/html')
        const el = parsed.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        )
        if (el) {
          const parent = el.parentElement
          el.remove()
          // If we just emptied the parent ul/ol, drop it too — otherwise
          // an empty list leaves stray vertical spacing.
          if (
            parent &&
            (parent.tagName === 'UL' || parent.tagName === 'OL') &&
            parent.children.length === 0
          ) {
            parent.remove()
          }
          newHtml = parsed.documentElement.outerHTML.replaceAll(
            `{{${regionKey}}}`,
            '',
          )
        }
      } catch (e) {
        console.warn('[document-viewer] optimistic delete shell rewrite failed:', e)
        // Fall back to optimistic regions removal only — the dangling
        // {{placeholder}} would briefly show as text but the server
        // response below repairs it.
      }

      regionSaveControllerRef.current?.discard([regionKey])
      reloadDoc(prevKey, {
        newHtml,
        removedRegionKeys: [regionKey],
      }, 'end', { undoEntry })

      // Fire the server delete in the background. Don't await — the
      // user already sees the block gone. On failure, toast and refetch.
      void (async () => {
        await regionSaveControllerRef.current?.flush()
        regionSaveControllerRef.current?.discard([regionKey])
        return deleteRegion(document.id, regionKey)
      })()
        .then((result) => {
          if (!result.ok) {
            toast.error(`Couldn't delete block: ${result.error}`)
            void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
          } else {
            applyServerShell(result.newHtml)
          }
        })
        .catch((e) => {
          console.error('[document-viewer] background delete failed:', e)
          toast.error('Block delete failed — refreshing')
          void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
        })
    },
    [applyServerShell, captureUndoEntry, document.html_content, document.id, refetchPreservingLocalEdits, reloadDoc],
  )

  const handleDeleteBlock = useCallback(() => {
    if (!blockMenu) return
    const { regionKey } = blockMenu
    setBlockMenu(null)
    // undo entry recorded by reloadDoc inside optimisticDelete
    optimisticDelete(regionKey, false)
  }, [blockMenu, optimisticDelete])

  // Multi-block delete: removes fully selected regions, truncates
  // partially selected regions, then reloads the document.
  const handleMultiBlockDelete = useCallback(
    (ops: {
      deleteRegionKeys: string[]
      truncateRegions: Array<{ regionKey: string; newContent: string }>
      focusRegionKey?: string
    }) => {
      // undo entry recorded by reloadDoc below
      const { deleteRegionKeys, truncateRegions, focusRegionKey } = ops
      // Rewrite html_content client-side via DOMParser — same pattern
      // as optimisticDelete but for multiple regions at once.
      const currentHtml = document.html_content
      const undoEntry = captureUndoEntry(currentHtml)
      let newHtml = currentHtml
      try {
        const parser = new window.DOMParser()
        const parsed = parser.parseFromString(currentHtml, 'text/html')
        for (const key of deleteRegionKeys) {
          const el = parsed.querySelector(
            `[data-editable-region="${CSS.escape(key)}"]`,
          )
          if (el) {
            const parent = el.parentElement
            el.remove()
            // Drop empty ul/ol wrappers
            if (
              parent &&
              (parent.tagName === 'UL' || parent.tagName === 'OL') &&
              parent.children.length === 0
            ) {
              parent.remove()
            }
          }
        }
        newHtml = parsed.documentElement.outerHTML
      } catch (e) {
        console.warn('[document-viewer] multi-block delete shell rewrite failed:', e)
      }

      // Build optimistic region patches
      const newRegions = truncateRegions.map((t) => ({
        region_key: t.regionKey,
        content: t.newContent,
      }))

      const affectedRegionKeys = [
        ...new Set([
          ...deleteRegionKeys,
          ...truncateRegions.map(({ regionKey }) => regionKey),
        ]),
      ]
      regionSaveControllerRef.current?.discard(affectedRegionKeys)
      reloadDoc(
        focusRegionKey,
        {
          newHtml,
          newRegions,
          removedRegionKeys: deleteRegionKeys,
        },
        'end',
        { undoEntry },
      )

      // Persist the entire selection edit in one shell/rows transaction.
      // Separate deleteRegion calls compete on the same shell CAS, leaving
      // all but one block undeleted even though the optimistic UI hid them.
      void (async () => {
        await regionSaveControllerRef.current?.flush()
        return commitMultiRegionDelete(
          document.id,
          deleteRegionKeys,
          truncateRegions,
        )
      })()
        .then((result) => {
          if (!result.ok) {
            toast.error(`Couldn't delete selection: ${result.error}`)
            void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
            return
          }
          applyServerShell(result.newHtml)
        })
        .catch((error) => {
          console.error('[document-viewer] multi-block delete failed:', error)
          toast.error('Selection delete failed — refreshing')
          void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
        })
    },
    [applyServerShell, captureUndoEntry, document.html_content, document.id, refetchPreservingLocalEdits, reloadDoc],
  )

  // Rewrite the shell client-side so a reorder lands instantly; the server
  // action then persists and we reconcile with its authoritative shell.
  // Returns null (skip optimism, fall back to the server result) if the move
  // isn't a clean within-section sibling move.
  const optimisticMoveShell = useCallback(
    (
      currentHtml: string,
      sourceKey: string,
      targetKey: string,
      position: 'before' | 'after',
    ): string | null => {
      try {
        const parser = new window.DOMParser()
        const parsed = parser.parseFromString(currentHtml, 'text/html')
        const src = parsed.querySelector(
          `[data-editable-region="${CSS.escape(sourceKey)}"]`,
        )
        const tgt = parsed.querySelector(
          `[data-editable-region="${CSS.escape(targetKey)}"]`,
        )
        if (!src || !tgt || !tgt.parentElement) return null
        // Within-section only — match the server guard.
        if (src.parentElement !== tgt.parentElement) return null
        if (position === 'before') {
          tgt.parentElement.insertBefore(src, tgt)
        } else {
          tgt.parentElement.insertBefore(src, tgt.nextSibling)
        }
        return parsed.documentElement.outerHTML
      } catch (e) {
        console.warn('[document-viewer] optimisticMoveShell failed:', e)
        return null
      }
    },
    [],
  )

  // Single commit path for every reorder (drag + up/down arrows + menu).
  const commitMove = useCallback(
    async (
      sourceKey: string,
      targetKey: string,
      position: 'before' | 'after',
    ) => {
      if (sourceKey === targetKey) return
      const before = document.html_content
      // Only the first reloadDoc call below (the optimistic apply) is the
      // actual user action and gets an undo entry. The rollback-on-failure
      // and reconcile-with-server calls settle/correct THAT SAME move —
      // recording those too would split one drag into up to three undo
      // steps, so they pass skipUndoPush.
      const optimisticHtml = optimisticMoveShell(before, sourceKey, targetKey, position)
      if (optimisticHtml) {
        reloadDoc(undefined, { newHtml: optimisticHtml })
      } else {
        // Cross-section moves (different parents) fall straight through to
        // the server call with no optimistic apply — the reconcile call
        // below is skipUndoPush, so record the entry here instead.
        pushUndo()
      }

      const result = await moveRegionToSibling(document.id, sourceKey, targetKey, position)
      if (!result.ok) {
        toast.error(`Couldn't move block: ${result.error}`)
        // Roll back the optimistic shell to where we started.
        if (optimisticHtml) reloadDoc(undefined, { newHtml: before }, 'end', { skipUndoPush: true })
        return
      }
      // Reconcile with the server's authoritative shell (no-op visually when
      // it matches the optimistic one).
      reloadDoc(undefined, { newHtml: result.newHtml }, 'end', { skipUndoPush: true })
    },
    [document.id, document.html_content, reloadDoc, optimisticMoveShell, pushUndo],
  )

  // Move a block one slot up/down among its section siblings. Used by the
  // arrow buttons and the block menu.
  const moveByDirection = useCallback(
    (regionKey: string, direction: 'up' | 'down') => {
      const root = shadowRootRef.current
      if (!root) return
      const sib = regionSibling(root, regionKey, direction)
      if (!sib) {
        toast.error(`Already at the ${direction === 'up' ? 'top' : 'bottom'} of this section`)
        return
      }
      const targetKey = sib.getAttribute('data-editable-region')
      if (!targetKey) return
      commitMove(regionKey, targetKey, direction === 'up' ? 'before' : 'after')
    },
    [commitMove],
  )

  const handleMoveBlockUp = useCallback(() => {
    if (!blockMenu) return
    const { regionKey } = blockMenu
    setBlockMenu(null)
    moveByDirection(regionKey, 'up')
  }, [blockMenu, moveByDirection])

  const handleMoveBlockDown = useCallback(() => {
    if (!blockMenu) return
    const { regionKey } = blockMenu
    setBlockMenu(null)
    moveByDirection(regionKey, 'down')
  }, [blockMenu, moveByDirection])

  // Drag-to-reorder within a section. A plain click on the grip (no drag)
  // falls through to the block menu so the handle keeps both affordances.
  const { startGrip } = useBlockDrag({
    shadowRootRef,
    enabled: !readOnly,
    onMove: commitMove,
    onClick: handleMenuOpen,
  })

  // ── Live presence (Supabase mode): cursors + who's-online avatars ──────
  // Stable anonymous identity for signed-out viewers (public/shared docs).
  const anonIdRef = useRef(`anon-${Math.random().toString(36).slice(2, 9)}`)

  // Gravatar fallback for signed-in viewers without an OAuth profile photo.
  // The URL needs an async email hash, so it lands in state a beat after
  // mount; the presence hook re-announces when it does.
  const [gravatarUrl, setGravatarUrl] = useState<string | null>(null)
  useEffect(() => {
    const email = user?.email
    if (!email) {
      setGravatarUrl(null)
      return
    }
    let cancelled = false
    gravatarUrlFor(email).then((url) => {
      if (!cancelled) setGravatarUrl(url)
    })
    return () => {
      cancelled = true
    }
  }, [user?.email])

  const selfIdentity = useMemo(() => {
    if (user) {
      const meta = user.user_metadata as Record<string, unknown> | undefined
      const name =
        (meta?.display_name as string | undefined) ||
        (meta?.full_name as string | undefined) ||
        (meta?.name as string | undefined) ||
        user.email?.split('@')[0] ||
        'You'
      const avatarUrl =
        (meta?.avatar_url as string | undefined) ||
        (meta?.picture as string | undefined) ||
        gravatarUrl
      return {
        userId: user.id,
        name,
        color: colorFor(user.id),
        avatarUrl: avatarUrl ?? null,
      }
    }
    const anonId = anonIdRef.current
    return {
      userId: anonId,
      name: `Guest ${anonId.slice(-4)}`,
      color: colorFor(anonId),
      avatarUrl: null,
    }
  }, [user, gravatarUrl])

  // Presence runs only on the Supabase backend (Liveblocks has its own
  // presence) and only for document editors — the PDF viewer is a separate
  // surface with its own coordinate space. Structured documents use the same
  // Supabase presence channel as region documents; their Yjs content sync is
  // separate from this ephemeral roster/cursor layer.
  // Wait for auth to settle before joining presence. Otherwise, during the
  // async session hydration window (auth-context starts user=null,
  // loading=true), an authenticated owner announces a throwaway "Guest
  // <random>" identity into the channel — which then lingers as a phantom peer
  // because the roster is filtered by userId and the pre-auth anon id never
  // matches the resolved user id. See selfIdentity's anon fallback above.
  const presenceEnabled =
    COLLAB_BACKEND === 'supabase' &&
    !isNativeFile &&
    !authLoading
  const {
    online: presenceOnline,
    cursorsRef: presenceCursorsRef,
    sendCursor: presenceSendCursor,
    sendAgentCursor: presenceSendAgentCursor,
    selfId: presenceSelfId,
  } = useSupabasePresence({
    documentId: document.id,
    self: selfIdentity,
    enabled: presenceEnabled,
  })

  // One Docsmith collaborator cursor for the whole document. Voice mode and
  // typed chat both drive it through this controller, so they contend for a
  // single pointer instead of drawing one each.
  const docsmithCursor = useDocsmithCursor({
    // The cursor is Docsmith's presence in the document, so it only exists
    // while Docsmith does: chat panel open, or a live voice session (which
    // keeps running with the dock collapsed).
    active: activePanel === 'chat' || voiceRunning,
    editorEngine: isStructured ? 'structured' : 'regions',
    shadowRoot,
    scrollRef: scrollContainerRef,
    resolveStructuredTarget: isStructured
      ? resolveStructuredDocsmithCursorTarget
      : undefined,
    presenceEnabled,
    presenceSelfId,
    broadcastAgentCursor: presenceSendAgentCursor,
  })

  // Whether the currently-surfaced block can move up/down (i.e. has a
  // section sibling in that direction) — gates the arrow buttons.
  const activeControlKey = hoveredRegion || activeRegion
  const { canMoveUp, canMoveDown } = useMemo(() => {
    const root = shadowRootRef.current
    if (!root || !activeControlKey) {
      return { canMoveUp: false, canMoveDown: false }
    }
    return {
      canMoveUp: !!regionSibling(root, activeControlKey, 'up'),
      canMoveDown: !!regionSibling(root, activeControlKey, 'down'),
    }
  }, [activeControlKey, document.html_content])

  // Slash-command menu insert handler. Wired into the trigger hook in
  // ShadowDomViewer. The hook has already removed the "/query" segment
  // from the region's DOM (using a Range so inline formatting is
  // preserved) and hands us the cleaned innerHTML + a blank flag.
  //
  // Behaviour:
  //   • Blank line → convert the current region to the picked type.
  //     We persist empty content first so any leftover residue (e.g. a
  //     stray <br> from contenteditable's default Enter behavior) is
  //     wiped before the type swap.
  //   • Non-blank → save the cleaned innerHTML into the current region
  //     so the user's typing survives, then insertBlockAfter for the
  //     picked type below.
  const handleSlashInsert = useCallback(
    async (
      regionKey: string,
      type: BlockType,
      ctx: { regionInnerHtml: string; regionIsBlank: boolean },
    ) => {
      if (type.id === 'html') {
        setHtmlBlockDialog({
          mode: 'insert',
          regionKey,
          regionInnerHtml: ctx.regionInnerHtml,
          regionIsBlank: ctx.regionIsBlank,
        })
        return
      }

      // Image: open the OS file picker, generate a data URL for the
      // optimistic render, then upload to Supabase Storage in the
      // background and swap the src to the public URL.
      // Embed: still uses window.prompt (v1; URL-input modal is a
      // smaller follow-up).
      let mediaUrl: string | undefined
      let pendingImageFile: File | null = null
      if (type.id === 'image') {
        const file = await pickImageFile()
        if (!file) return
        const validationError = validateImageForUpload(file)
        if (validationError) {
          toast.error(validationError)
          return
        }
        mediaUrl = await fileToDataUrl(file)
        pendingImageFile = file
      } else if (type.id === 'embed') {
        const entered = window.prompt('Paste URL to embed (page, video, etc.)')
        if (!entered || !entered.trim()) return
        mediaUrl = entered.trim()
      }

      await regionSaveControllerRef.current?.flush()
      regionSaveControllerRef.current?.discard([regionKey])
      perf.start('slash')
      if (ctx.regionIsBlank) {
        // Try optimistic conversion first (handles the common cases:
        // p ↔ heading/quote/callout/todo/code, p ↔ bullet/numbered).
        // Punts on insertOnly types (divider/image/embed) and complex
        // list-unwrap cases — those still pay the server roundtrip.
        const optimistic = optimisticConvertShell(
          document.html_content,
          regionKey,
          type,
        )
        if (optimistic) {
          reloadDoc(regionKey, {
            newHtml: optimistic.newHtml,
            newRegions: [{ region_key: regionKey, content: optimistic.newRowContent }],
          })
          perf.mark('slash', 'optimistic-applied')
          // Fire updateRegion('') + convertRegionType in the background
          // so the DB matches local state. Persist runs serially (the
          // wipe must complete before convert reads sourceContent) but
          // the user already sees the converted block.
          void (async () => {
            try {
              await updateRegion(document.id, regionKey, '')
              const result = await convertRegionType(
                document.id,
                regionKey,
                type.id,
                mediaUrl,
              )
              if (!result.ok) {
                console.error('[document-viewer] background convert failed:', result.error)
                toast.error(`Couldn't save: ${result.error}`)
                const fresh = await getDocument(document.id)
                if (fresh) setDocument(fresh)
              } else {
                applyServerShell(result.newHtml)
              }
            } catch (e) {
              console.error('[document-viewer] background convert threw:', e)
              const fresh = await getDocument(document.id)
              if (fresh) setDocument(fresh)
            }
          })()
          return
        }
        // Fallback: synchronous server convert. Same as the prior code
        // path. Used for insertOnly types and complex list-unwrap cases
        // the optimistic helper punts on.
        await updateRegion(document.id, regionKey, '')
        const result = await convertRegionType(document.id, regionKey, type.id, mediaUrl)
        perf.mark('slash', 'convert-end')
        if (!result.ok) {
          toast.error(`Couldn't insert: ${result.error}`)
          return
        }
        // For insertOnly types (divider/image/embed) the server appends
        // a trailing empty paragraph and returns ITS key as
        // newRegionKey. We need to include BOTH keys in newRegions —
        // the converted region (now an HR/figure/iframe; content is
        // mostly cosmetic for these but we still seed it) AND the
        // trailing paragraph — otherwise the trailing paragraph's
        // {{placeholder}} renders as literal text. Focus the trail
        // since that's where the user wants to type next.
        const focusKey = result.newRegionKey ?? regionKey
        const newRegions: Array<{ region_key: string; content: string }> = []
        // Original region: for insertOnly types that have initialContent
        // (e.g. table with its thead/tbody), use that content so the
        // optimistic render shows the block structure immediately.
        // For insertOnly without initialContent (divider, embed), empty.
        newRegions.push({
          region_key: regionKey,
          content: type.initialContent ?? '',
        })
        if (result.newRegionKey && result.newRegionKey !== regionKey) {
          newRegions.push({
            region_key: result.newRegionKey,
            content: result.newRegionContent ?? '',
          })
        } else {
          // Same key — use newRegionContent for the original region.
          newRegions[0].content = result.newRegionContent ?? ''
        }
        reloadDoc(focusKey, {
          newHtml: result.newHtml,
          newRegions,
        })
      } else {
        // Non-blank — single combined server call: persist current
        // pre-slash content AND insert the new block in one round-trip.
        // Old code did updateRegion + insertBlockAfter serially (~2x
        // network + 2x Cheerio cost).
        const result = await commitSlashInsertAfter(
          document.id,
          regionKey,
          ctx.regionInnerHtml,
          type.id,
          mediaUrl,
        )
        perf.mark('slash', 'insert-end')
        if (!result.ok) {
          toast.error(`Couldn't insert: ${result.error}`)
          return
        }
        reloadDoc(result.newRegionKey, {
          newHtml: result.newHtml,
          newRegions: [
            { region_key: regionKey, content: ctx.regionInnerHtml },
            // For insertOnly types with initialContent (table), include
            // the media region so the optimistic render has the content.
            ...(result.mediaRegionKey && type.initialContent
              ? [{ region_key: result.mediaRegionKey, content: type.initialContent }]
              : []),
            ...(result.newRegionKey
              ? [{ region_key: result.newRegionKey, content: result.newRegionContent ?? '' }]
              : []),
          ],
        })
        // Image insert: kick off the background upload targeting the
        // figure block (mediaRegionKey, NOT the focus trail).
        if (pendingImageFile && result.mediaRegionKey) {
          uploadImageInBackground(result.mediaRegionKey, pendingImageFile)
        }
      }
      // BLANK case: the converted region IS the figure (regionKey
      // unchanged). Upload directly to it.
      if (pendingImageFile && ctx.regionIsBlank) {
        uploadImageInBackground(regionKey, pendingImageFile)
      }
    },
    [applyServerShell, document.id, reloadDoc, uploadImageInBackground],
  )

  // Slash-command trigger. Opens a popover when the user types "/" at
  // the start of (or in an empty) editable region in the shadow root.
  // Disabled in shared/read-only mode and when in reviewing mode.
  const slashEnabled = !isStructured && !readOnly
  const { slashState, closeMenu: closeSlashMenu, handleSelect: handleSlashSelect } =
    useSlashTrigger({
      shadowRoot,
      enabled: slashEnabled,
      onInsert: handleSlashInsert,
    })

  // Smart Enter for list items: pressing Enter inside an <li> calls
  // splitRegion server-side, persisting the head into the current
  // region and creating a new sibling <li> with the tail. After the
  // refetch, focus jumps to the new region.
  //
  // Other tags (p, h1-h3) intentionally still use browser-default
  // Enter for now — split-on-enter for paragraphs has more failure
  // modes (caret position across nested formatting, etc.) and is
  // queued for a focused PR3 pass. List items are the most jarring
  // case because Notion users instinctively expect Enter to extend
  // a list, so they're shipped first.
  const handleEnterSplit = useCallback(
    async (
      regionKey: string,
      parts: { headHtml: string; tailHtml: string },
    ) => {
      // Data-loss defense: read the region's CURRENT content before
      // calling splitRegion. If parts.headHtml + parts.tailHtml together
      // are missing significant chunks of the original, abort the split
      // and fall through to browser-default Enter — losing user text is
      // strictly worse than an awkward split.
      const before = document.regions.find((r) => r.region_key === regionKey)
      const originalContent = before?.content ?? ''
      const validation = validateRegionSplit(originalContent, parts)
      // Allow up to a few chars of slack (caret in whitespace, etc).
      // If the split-text is dramatically shorter than the original,
      // something went wrong and we'd lose data. Bail.
      if (!validation.ok && validation.reason === 'would-lose-text') {
        console.error(
          '[document-viewer] aborting split — would lose text. original:',
          validation.originalLength,
          'chars; split sum:',
          validation.splitLength,
          'chars',
        )
        toast.error('Block split would lose text — try again')
        return
      }

      // If extraction lost both halves, stop rather than wiping the block.
      // An empty head with a populated tail is valid and means the caret is
      // at the beginning of the block.
      if (!validation.ok && validation.reason === 'empty-extraction') {
        console.error(
          '[document-viewer] aborting split — extraction was empty for a non-empty block:',
          validation.originalLength,
          'chars',
        )
        toast.error('Block split failed — try placing cursor differently')
        return
      }

      // undo entry recorded by reloadDoc below
      perf.start('enter')
      // Optimistic split. We compute the new region's key client-side
      // (UUID is wide enough that collisions are vanishingly unlikely),
      // patch local html_content + regions immediately, focus the new
      // block, THEN ship the persist call to the server in the
      // background. The user sees the new block + caret in <50ms
      // instead of waiting 300-500ms for the server roundtrip.
      const newKey = `region-${(crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 8)}`

      // Compute new html_content client-side using DOMParser. Same
      // pattern as the optimistic delete: parse, mutate, serialize.
      const currentHtml = document.html_content
      const undoEntry = captureUndoEntry(currentHtml)
      let newHtml: string | null = null
      let tailContent = parts.tailHtml
      // Tab changes data-indent on the live element immediately and persists
      // it after a debounce. Read that live value so pressing Enter before
      // the debounce fires still continues at (and atomically saves) the
      // correct level.
      const liveSource = shadowRootRef.current?.querySelector(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      ) as HTMLElement | null
      const liveIndent = Math.max(
        0,
        Math.min(
          3,
          parseInt(liveSource?.getAttribute('data-indent') ?? '0', 10) || 0,
        ),
      )
      try {
        const parser = new window.DOMParser()
        const parsed = parser.parseFromString(currentHtml, 'text/html')
        const target = parsed.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        ) as HTMLElement | null
        if (target) {
          const tag = target.tagName.toLowerCase()
          const { headTag, tailTag } = resolveSplitBlockTags(
            tag,
            parts.headHtml,
            parts.tailHtml,
          )
          const isTodo = tag === 'div' && target.classList.contains('todo')
          let newEl: HTMLElement
          if (isTodo) {
            newEl = parsed.createElement('div')
            newEl.setAttribute('class', 'todo')
            newEl.setAttribute('data-editable-region', newKey)
            newEl.innerHTML = `{{${newKey}}}`
            // Tail content gets a fresh checkbox + span (matches the
            // server-side commitSplitRegion logic).
            const checkboxAndSpan = '<input type="checkbox" contenteditable="false" /><span></span>'
            const tailWrapped = parts.tailHtml
              ? `<span>${parts.tailHtml.replace(/^<span[^>]*>([\s\S]*)<\/span>$/i, '$1')}</span>`
              : ''
            tailContent = (checkboxAndSpan + tailWrapped).replace(
              /<span><\/span><span>/,
              '<span>',
            )
          } else if (headTag !== tag) {
            // Offset-zero heading split: make the blank head a paragraph and
            // clone the source heading so the moved text keeps its semantic
            // level plus any imported class/style attributes.
            newEl = target.cloneNode(false) as HTMLElement
            newEl.setAttribute('data-editable-region', newKey)
            newEl.innerHTML = `{{${newKey}}}`

            const blankHead = parsed.createElement(headTag)
            blankHead.setAttribute('data-editable-region', regionKey)
            target.replaceWith(blankHead)
            blankHead.after(newEl)
          } else {
            newEl = parsed.createElement(tailTag)
            newEl.setAttribute('data-editable-region', newKey)
            newEl.innerHTML = `{{${newKey}}}`
          }
          // A continued list/todo item stays at the same visual nesting
          // level. Previously Tab updated data-indent on the current block,
          // but Enter created a sibling without it, snapping the new item
          // back to the base level.
          if (tag === 'li' || isTodo) {
            if (liveIndent > 0) {
              target.setAttribute('data-indent', String(liveIndent))
              newEl.setAttribute('data-indent', String(liveIndent))
            } else {
              target.removeAttribute('data-indent')
              newEl.removeAttribute('data-indent')
            }
          }
          if (headTag === tag) target.after(newEl)
          newHtml = parsed.documentElement.outerHTML
        }
      } catch (e) {
        console.warn('[document-viewer] optimistic split shell rewrite failed:', e)
      }

      if (newHtml) {
        regionSaveControllerRef.current?.discard([regionKey])
        // Optimistic apply: patch local state + focus new block. The
        // server will catch up in the background.
        reloadDoc(
          newKey,
          {
            newHtml,
            newRegions: [
              { region_key: regionKey, content: parts.headHtml },
              { region_key: newKey, content: tailContent },
            ],
          },
          // Land the caret at the START of the tail block (before the tail
          // text) — Notion behavior for a mid-sentence Enter — not the end.
          'start',
          { undoEntry },
        )
        perf.mark('enter', 'optimistic-applied')

        // Background persist via commitSplitRegion (uses our newKey). The call
        // is serialized per document by '@/lib/actions/structural', so a second
        // Enter pressed inside this round-trip no longer races it — its commit
        // waits and therefore sees this block committed.
        //
        // If it still fails we have to repay the `discard` below: it dropped
        // the source region's queued content AND its localStorage draft on the
        // promise that this commit would persist them. Restoring puts the text
        // back under the queue's retry protection instead of leaving it only in
        // a DOM we are about to rebuild.
        const repairSplitFailure = () => {
          regionSaveControllerRef.current?.restore({
            [regionKey]: parts.headHtml,
            [newKey]: tailContent,
          })
          void refetchPreservingLocalEdits().catch((err) =>
            console.error('[document-viewer] split repair refetch failed:', err),
          )
        }

        void (async () => {
          await regionSaveControllerRef.current?.flush()
          regionSaveControllerRef.current?.discard([regionKey])
          return commitSplitRegion(
            document.id,
            regionKey,
            newKey,
            parts.headHtml,
            parts.tailHtml,
            liveIndent,
          )
        })()
          .then((result) => {
            if (!result.ok) {
              console.error('[document-viewer] commitSplitRegion failed:', result.error)
              toast.error(`Couldn't save split: ${result.error}`)
              repairSplitFailure()
            } else {
              applyServerShell(result.newHtml)
            }
            perf.mark('enter', 'server-confirmed')
          })
          .catch((e) => {
            console.error('[document-viewer] commitSplitRegion threw:', e)
            toast.error('Block split failed — refreshing')
            repairSplitFailure()
          })
        return
      }

      // Fallback (shouldn't happen for blank docs): fall back to the
      // synchronous server-side splitRegion if we couldn't rewrite the
      // shell client-side.
      perf.mark('enter', 'split-call-start')
      const result = await splitRegion(
        document.id,
        regionKey,
        parts.headHtml,
        parts.tailHtml,
        liveIndent,
      )
      perf.mark('enter', 'split-call-end')
      if (!result.ok) {
        toast.error(`Couldn't split block: ${result.error}`)
        perf.cancel('enter')
        return
      }
      reloadDoc(result.newRegionKey, {
        newHtml: result.newHtml,
        newRegions: result.newRegionKey
          ? [
              { region_key: regionKey, content: parts.headHtml },
              { region_key: result.newRegionKey, content: parts.tailHtml },
            ]
          : [{ region_key: regionKey, content: parts.headHtml }],
      })
      perf.mark('enter', 'reload-dispatched')
    },
    [applyServerShell, captureUndoEntry, document.html_content, document.id, document.regions, refetchPreservingLocalEdits, reloadDoc],
  )

  // Backspace on an empty block deletes it AND moves cursor to the
  // end of the previous block. Optimistic — the block disappears
  // instantly and the focus jumps without waiting for the server.
  const handleDeleteEmptyBlock = useCallback(
    (regionKey: string) => {
      // undo entry recorded by reloadDoc inside optimisticDelete
      optimisticDelete(regionKey, true)
    },
    [optimisticDelete],
  )

  const handleMergeWithPrevious = useCallback(
    async (regionKey: string, currentContent: string) => {
      const root = shadowRootRef.current
      if (!root) return
      const all = Array.from(
        root.querySelectorAll<HTMLElement>('[data-editable-region]'),
      )
      const current = root.querySelector<HTMLElement>(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      )
      const index = current ? all.indexOf(current) : -1
      const previous = index > 0 ? all[index - 1] : null
      if (!current || !previous) return
      if (
        ['HR', 'IFRAME', 'FIGURE', 'TABLE'].includes(previous.tagName) ||
        previous.getAttribute('data-html-block') === 'true'
      ) {
        return
      }

      // Drain pending text writes before the atomic delete+merge. Otherwise
      // an older queued save for the previous block could arrive after the
      // merge and overwrite the joined content.
      await regionSaveControllerRef.current?.flush()

      const prevKey = previous.getAttribute('data-editable-region')
      if (!prevKey) return
      regionSaveControllerRef.current?.discard([prevKey, regionKey])
      const prevContent = previous.innerHTML
      const mergedContent = prevContent + currentContent
      const caretOffset = previous.textContent?.length ?? 0
      let newHtml: string | null = null
      try {
        const parsed = new window.DOMParser().parseFromString(
          document.html_content,
          'text/html',
        )
        const target = parsed.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        )
        const parent = target?.parentElement
        target?.remove()
        if (
          parent &&
          ['UL', 'OL'].includes(parent.tagName) &&
          !parent.querySelector('li')
        ) {
          parent.remove()
        }
        newHtml = parsed.documentElement.outerHTML
      } catch (error) {
        console.warn('[document-viewer] optimistic merge failed:', error)
      }
      if (!newHtml) return

      await reloadDoc(
        prevKey,
        {
          newHtml,
          newRegions: [{ region_key: prevKey, content: mergedContent }],
          removedRegionKeys: [regionKey],
        },
        caretOffset,
      )

      const result = await commitMergeRegionWithPrevious(
        document.id,
        regionKey,
        prevKey,
        prevContent,
        currentContent,
      )
      if (!result.ok) {
        toast.error(`Couldn't merge blocks: ${result.error}`)
        const fresh = await getDocument(document.id)
        if (fresh) setDocument(fresh)
        return
      }
      applyServerShell(result.newHtml)
    },
    [applyServerShell, document.html_content, document.id, reloadDoc],
  )

  // Empty-bullet/todo/quote + Enter → convert to paragraph (Notion
  // behavior). Optimistic: rewrite shell client-side via DOMParser
  // (lift <li> out of its <ul>/<ol>; swap div.todo for <p>; swap
  // <blockquote> for <p>) so the visual change happens instantly,
  // then fire convertRegionType in the background. Without this,
  // pressing Enter on an empty bullet sat for ~300-500ms before
  // anything visible changed.
  const handleExitListOnEnter = useCallback(
    (regionKey: string) => {
      // undo entry recorded by reloadDoc below
      const currentHtml = document.html_content
      let newHtml: string | null = null
      try {
        const parser = new window.DOMParser()
        const parsed = parser.parseFromString(currentHtml, 'text/html')
        const target = parsed.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        ) as HTMLElement | null
        if (target) {
          const tag = target.tagName.toLowerCase()
          // Build the new <p> with the same region key + a placeholder
          // (matches the server-side convertRegionType output shape so
          // the next refetch reconciles to the same DOM).
          const newP = parsed.createElement('p')
          newP.setAttribute('data-editable-region', regionKey)
          newP.innerHTML = `{{${regionKey}}}`

          if (tag === 'li') {
            // List item: lift OUT of the surrounding <ul>/<ol>.
            // Mirrors the server-side logic in convertRegionType:
            // items before stay in the original list, the new <p>
            // is placed AFTER the list, items after move into a fresh
            // list of the same type.
            const list = target.closest('ul, ol') as HTMLElement | null
            if (list) {
              const listTag = list.tagName.toLowerCase()
              const followingItems: Element[] = []
              let sib = target.nextElementSibling
              while (sib) {
                followingItems.push(sib)
                sib = sib.nextElementSibling
              }
              target.remove()
              list.after(newP)
              if (followingItems.length > 0) {
                const trailingList = parsed.createElement(listTag)
                followingItems.forEach((it) => trailingList.appendChild(it))
                newP.after(trailingList)
              }
              if (list.children.length === 0) list.remove()
            } else {
              target.replaceWith(newP)
            }
          } else {
            // todo (div.todo) / blockquote — direct swap.
            target.replaceWith(newP)
          }
          newHtml = parsed.documentElement.outerHTML
        }
      } catch (e) {
        console.warn('[document-viewer] optimistic exit shell rewrite failed:', e)
      }

      if (newHtml) {
        regionSaveControllerRef.current?.discard([regionKey])
        reloadDoc(regionKey, {
          newHtml,
          newRegions: [{ region_key: regionKey, content: '' }],
        })
        // Background persist via convertRegionType. On failure: toast
        // + refetch.
        void (async () => {
          await regionSaveControllerRef.current?.flush()
          regionSaveControllerRef.current?.discard([regionKey])
          return convertRegionType(document.id, regionKey, 'text')
        })()
          .then((result) => {
            if (!result.ok) {
              console.error('[document-viewer] exit-list convert failed:', result.error)
              toast.error(`Couldn't exit list: ${result.error}`)
              void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
            } else {
              applyServerShell(result.newHtml)
            }
          })
          .catch((e) => {
            console.error('[document-viewer] exit-list convert threw:', e)
            toast.error('Exit list failed — refreshing')
            void refetchPreservingLocalEdits().catch((err) =>
              console.error('[document-viewer] repair refetch failed:', err),
            )
          })
        return
      }

      // Fallback to synchronous server convert if the client rewrite
      // couldn't happen (shouldn't trigger for blank docs).
      void (async () => {
        await regionSaveControllerRef.current?.flush()
        regionSaveControllerRef.current?.discard([regionKey])
        const result = await convertRegionType(document.id, regionKey, 'text')
        if (!result.ok) {
          toast.error(`Couldn't exit list: ${result.error}`)
          return
        }
        reloadDoc(regionKey, {
          newHtml: result.newHtml,
          newRegions: [{ region_key: regionKey, content: '' }],
        })
      })()
    },
    [applyServerShell, document.html_content, document.id, refetchPreservingLocalEdits, reloadDoc],
  )

  // Tab / Shift+Tab → bump the region's indent level.
  //
  // V1 of this called setRegionIndent on every keystroke, which did a
  // full Cheerio parse + serialize + Supabase write per Tab — ~800ms
  // round-trip. Mashing Tab a few times stacked the latency.
  //
  // V2 (this version) is two-phase:
  //   1) Optimistically update the data-indent attribute directly on
  //      the live DOM so the visual nesting jumps immediately. CSS in
  //      blank-doc-styles.ts already has rules for [data-indent="1|2|3"].
  //   2) Debounce the server persist by 300ms of quiet, sending only
  //      the LATEST direction when the user stops mashing Tab. The
  //      client tracks the absolute target level so a flurry of in/out
  //      collapses to one request.
  const indentDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const indentPendingRef = useRef<Map<string, number>>(new Map())
  const handleIndent = useCallback(
    (regionKey: string, direction: 'in' | 'out') => {
      const root = shadowRootRef.current
      if (!root) return
      const el = root.querySelector(
        `[data-editable-region="${CSS.escape(regionKey)}"]`,
      ) as HTMLElement | null
      if (!el) return
      const current = parseInt(el.getAttribute('data-indent') ?? '0', 10) || 0
      const next = Math.max(0, Math.min(3, current + (direction === 'in' ? 1 : -1)))
      if (next === current) return
      // Record ONE undo entry per burst of Tab presses (not one per
      // keypress) — same coalescing the persist debounce below already
      // does. indent lives only in the live DOM (data-indent), never in
      // document.html_content, specifically to keep Tab fast; this is
      // the one place that state is momentarily out of sync with the
      // DOM, so capture the snapshot BEFORE the optimistic attribute
      // change, while it's still accurate.
      if (indentPendingRef.current.size === 0) pushUndo()
      // 1) Optimistic DOM update so the jump is instant.
      if (next === 0) el.removeAttribute('data-indent')
      else el.setAttribute('data-indent', String(next))
      // 2) Track the latest target level per region for debounced persist.
      indentPendingRef.current.set(regionKey, next)
      if (indentDebounceRef.current) clearTimeout(indentDebounceRef.current)
      indentDebounceRef.current = setTimeout(() => {
        const pending = new Map(indentPendingRef.current)
        indentPendingRef.current.clear()
        pending.forEach(async (targetLevel, key) => {
          const result = await setRegionIndentLevel(
            document.id,
            key,
            targetLevel,
          )
          if (!result.ok) {
            toast.error(`Couldn't indent: ${result.error}`)
            const fresh = await getDocument(document.id)
            if (fresh) setDocument(fresh)
            return
          }
          // Keep the local shell canonical. Structural actions use it for
          // optimistic rewrites and the server uses compare-and-swap, so
          // leaving the old shell here would turn the next action into a
          // false conflict even though the visible DOM looked correct.
          applyServerShell(result.newHtml)
        })
      }, 300)
    },
    [applyServerShell, document.id, pushUndo],
  )

  // Exit a code block on a blank trailing Enter: persist the code minus the
  // blank line, insert an empty paragraph after, and focus it. Mirrors the
  // optimistic insert pattern used by handleEnterSplit.
  const handleExitCodeOnEnter = useCallback(
    (regionKey: string, trimmedContent: string) => {
      // undo entry recorded by reloadDoc below (only reached if newHtml
      // computes successfully — no entry is pushed for a no-op abort)
      const newKey = `region-${(crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 8)}`
      const currentHtml = document.html_content
      const undoEntry = captureUndoEntry(currentHtml)
      let newHtml: string | null = null
      try {
        const parsed = new window.DOMParser().parseFromString(currentHtml, 'text/html')
        const target = parsed.querySelector(
          `[data-editable-region="${CSS.escape(regionKey)}"]`,
        ) as HTMLElement | null
        if (target) {
          const p = parsed.createElement('p')
          p.setAttribute('data-editable-region', newKey)
          p.innerHTML = `{{${newKey}}}`
          target.after(p)
          newHtml = parsed.documentElement.outerHTML
        }
      } catch (e) {
        console.warn('[document-viewer] code-exit optimistic shell failed:', e)
      }
      if (!newHtml) return

      regionSaveControllerRef.current?.discard([regionKey])
      reloadDoc(newKey, {
        newHtml,
        newRegions: [
          { region_key: regionKey, content: trimmedContent },
          { region_key: newKey, content: '' },
        ],
      }, 'end', { undoEntry })

      void (async () => {
        await regionSaveControllerRef.current?.flush()
        regionSaveControllerRef.current?.discard([regionKey])
        const result = await commitExitCodeOnEnter(
          document.id,
          regionKey,
          newKey,
          trimmedContent,
        )
        if (!result.ok) {
          toast.error(`Couldn't exit code block: ${result.error}`)
          const fresh = await getDocument(document.id)
          if (fresh) setDocument(fresh)
        } else {
          applyServerShell(result.newHtml)
        }
      })()
    },
    [applyServerShell, captureUndoEntry, document.html_content, document.id, reloadDoc],
  )

  const handleMarkdownTransform = useCallback(
    (regionKey: string, blockTypeId: BlockTypeId, markerHtml: string) => {
      const blockType = BLOCK_TYPES.find((candidate) => candidate.id === blockTypeId)
      const optimistic = blockType
        ? optimisticConvertShell(document.html_content, regionKey, blockType)
        : null

      // All text-like markdown shortcuts can be represented with the existing
      // region key, so paint the converted block before doing any network work.
      // Previously this path awaited the save queue and then a structural
      // server action, leaving the marker blank for multiple seconds.
      if (optimistic) {
        perf.start('markdown-transform')
        const undoEntry = captureUndoEntry(document.html_content)
        undoEntry.regions = undoEntry.regions.map((row) =>
          row.region_key === regionKey ? { ...row, content: markerHtml } : row,
        )

        // The structural commit below writes the marker-free row atomically.
        // Drop a queued "-" / "1." save now so it cannot arrive afterward
        // and resurrect the shortcut text inside the converted block.
        regionSaveControllerRef.current?.discard([regionKey])
        void reloadDoc(
          regionKey,
          {
            newHtml: optimistic.newHtml,
            newRegions: [
              { region_key: regionKey, content: optimistic.newRowContent },
            ],
          },
          'end',
          { undoEntry },
        )
        perf.mark('markdown-transform', 'optimistic-applied')

        void (async () => {
          // Flush unrelated regions first; the transformed target was removed
          // from the queue above and is committed by this structural action.
          await regionSaveControllerRef.current?.flush()
          regionSaveControllerRef.current?.discard([regionKey])
          return commitMarkdownTransform(document.id, regionKey, blockTypeId)
        })()
          .then((result) => {
            if (!result.ok) {
              toast.error(`Couldn't transform block: ${result.error}`)
              regionSaveControllerRef.current?.restore({
                [regionKey]: markerHtml,
              })
              void refetchPreservingLocalEdits().catch((error) =>
                console.error('[document-viewer] markdown transform repair failed:', error),
              )
              perf.cancel('markdown-transform')
              return
            }
            applyServerShell(result.newHtml)
            perf.end('markdown-transform', 'server-confirmed')
          })
          .catch((error) => {
            console.error('[document-viewer] markdown transform failed:', error)
            toast.error("Couldn't transform block — restoring your text")
            regionSaveControllerRef.current?.restore({ [regionKey]: markerHtml })
            void refetchPreservingLocalEdits().catch((repairError) =>
              console.error('[document-viewer] markdown transform repair failed:', repairError),
            )
            perf.cancel('markdown-transform')
          })
        return
      }

      // Insert-only shortcuts (currently the divider) need a server-generated
      // trailing paragraph key, so keep the existing synchronous fallback.
      void (async () => {
        await regionSaveControllerRef.current?.flush()
        regionSaveControllerRef.current?.discard([regionKey])
        const result = await commitMarkdownTransform(
          document.id,
          regionKey,
          blockTypeId,
        )
        if (!result.ok) {
          toast.error(`Couldn't transform block: ${result.error}`)
          const fresh = await getDocument(document.id)
          if (fresh) setDocument(fresh)
          return
        }
        const rows = new Map<string, string>()
        rows.set(
          regionKey,
          result.mediaRegionKey === regionKey
            ? result.mediaRegionContent ?? ''
            : result.newRegionContent ?? '',
        )
        if (result.newRegionKey && result.newRegionKey !== regionKey) {
          rows.set(result.newRegionKey, result.newRegionContent ?? '')
        }
        await reloadDoc(
          result.newRegionKey ?? regionKey,
          {
            newHtml: result.newHtml,
            newRegions: Array.from(rows, ([region_key, content]) => ({
              region_key,
              content,
            })),
          },
          'end',
        )
      })()
    },
    [
      applyServerShell,
      captureUndoEntry,
      document.html_content,
      document.id,
      refetchPreservingLocalEdits,
      reloadDoc,
    ],
  )

  useBlockKeymap({
    shadowRoot,
    enabled: slashEnabled,
    onSplit: handleEnterSplit,
    onDeleteEmptyBlock: handleDeleteEmptyBlock,
    onMergeWithPrevious: handleMergeWithPrevious,
    onExitListOnEnter: handleExitListOnEnter,
    onIndent: handleIndent,
    onExitCodeOnEnter: handleExitCodeOnEnter,
    onMarkdownTransform: handleMarkdownTransform,
  })

  // ── Document-level keyboard shortcuts ──────────────────────────────
  // Block operations (duplicate, move, delete) and global actions
  // (save, print/present) that match Google Docs / Notion conventions.
  // These fire on `activeRegion` (the focused block), NOT on `blockMenu`.
  useEffect(() => {
    if (!shadowRoot || readOnly) return
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return

      // Cmd+S — save (touch timestamp, prevent browser save dialog)
      if (!e.shiftKey && e.key === 's') {
        e.preventDefault()
        const flush =
          regionSaveControllerRef.current?.flush() ?? Promise.resolve()
        void flush.then(() => touchDocumentTimestamp(document.id))
        return
      }

      // Block-level shortcuts require an active region
      if (!activeRegion) return

      // Cmd+D — duplicate block
      if (!e.shiftKey && e.key === 'd') {
        e.preventDefault()
        void (async () => {
          const result = await duplicateRegion(document.id, activeRegion)
          if (!result.ok) {
            toast.error(`Couldn't duplicate: ${result.error}`)
            return
          }
          reloadDoc(result.newRegionKey, {
            newHtml: result.newHtml,
            newRegions: result.newRegionKey
              ? [{ region_key: result.newRegionKey, content: result.newRegionContent ?? '' }]
              : [],
          })
        })()
        return
      }

      // Cmd+Shift+↑ — move block up
      if (e.shiftKey && e.key === 'ArrowUp') {
        e.preventDefault()
        moveByDirection(activeRegion, 'up')
        return
      }

      // Cmd+Shift+↓ — move block down
      if (e.shiftKey && e.key === 'ArrowDown') {
        e.preventDefault()
        moveByDirection(activeRegion, 'down')
        return
      }

      // Cmd+Shift+Backspace or Cmd+Shift+Delete — delete block
      if (e.shiftKey && (e.key === 'Backspace' || e.key === 'Delete')) {
        e.preventDefault()
        void (async () => {
          const result = await deleteRegion(document.id, activeRegion)
          if (!result.ok) {
            toast.error(`Couldn't delete: ${result.error}`)
            return
          }
          reloadDoc(undefined, { newHtml: result.newHtml })
        })()
        return
      }

      // ── Block type shortcuts (Notion / Google Docs style) ──────
      // Cmd+Shift+0 — convert to plain text
      if (e.shiftKey && (e.key === '0' || e.code === 'Digit0')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'text')
        return
      }
      // Cmd+Shift+1 — convert to heading 1
      if (e.shiftKey && (e.key === '1' || e.code === 'Digit1')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'h1')
        return
      }
      // Cmd+Shift+2 — convert to heading 2
      if (e.shiftKey && (e.key === '2' || e.code === 'Digit2')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'h2')
        return
      }
      // Cmd+Shift+3 — convert to heading 3
      if (e.shiftKey && (e.key === '3' || e.code === 'Digit3')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'h3')
        return
      }
      // Cmd+Shift+7 — numbered list (Google Docs)
      if (e.shiftKey && (e.key === '7' || e.code === 'Digit7')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'numbered')
        return
      }
      // Cmd+Shift+8 — bulleted list (Google Docs)
      if (e.shiftKey && (e.key === '8' || e.code === 'Digit8')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'bullet')
        return
      }
      // Cmd+Shift+9 — checklist / todo (Google Docs)
      if (e.shiftKey && (e.key === '9' || e.code === 'Digit9')) {
        e.preventDefault()
        handleSetBlockType(activeRegion, 'todo')
        return
      }

      // Cmd+Enter — toggle todo checkbox (Notion)
      if (!e.shiftKey && e.key === 'Enter') {
        const el = shadowRoot.querySelector(
          `[data-editable-region="${CSS.escape(activeRegion)}"]`,
        ) as HTMLElement | null
        if (el?.classList.contains('todo')) {
          e.preventDefault()
          const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null
          if (checkbox) {
            checkbox.checked = !checkbox.checked
            checkbox.dispatchEvent(new Event('change', { bubbles: true }))
            const content = el.innerHTML
            // Sync React state + record an undo entry (this used to call
            // updateRegion directly and nothing else, which persisted the
            // toggle but left document.regions never knowing about it,
            // and left Cmd+Z with nothing to undo). Persistence is
            // separate — applyDiscreteRegionEdit only updates local state.
            applyDiscreteRegionEdit(activeRegion, content)
            void updateRegion(document.id, activeRegion, content)
          }
        }
        return
      }
    }

    shadowRoot.addEventListener('keydown', handler as EventListener)
    return () =>
      shadowRoot.removeEventListener('keydown', handler as EventListener)
  }, [
    shadowRoot,
    readOnly,
    document.id,
    activeRegion,
    reloadDoc,
    moveByDirection,
    applyDiscreteRegionEdit,
    handleSetBlockType,
  ])

  const handleNotionPageSettings = async (
    patch: Partial<NotionPageSettings>,
  ) => {
    const result = await updateNotionPageSettings(document.id, patch)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    await reloadDoc(undefined, { newHtml: result.newHtml })
  }

  return (
    <div ref={containerRef} className="flex h-screen flex-col bg-background overflow-hidden">
      {collaborative && !isStructured && (
        <CollaborativeCursors containerRef={containerRef} />
      )}

      {/* Feature tour for new users (OOBE) */}
      {!isShared && !isStructured && !isNativeFile && <FeatureTour shadowRoot={shadowRoot} />}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          hasSelection={contextMenu.selectedText.length > 0}
          onClose={() => setContextMenu(null)}
          onComment={() => {
            setCommentDialog({
              x: contextMenu.x,
              y: contextMenu.y,
              regionKey: contextMenu.regionKey,
              selectedText: contextMenu.selectedText,
              anchorOffset: contextMenu.anchorOffset,
              structuredRange: contextMenu.structuredRange,
            })
            setContextMenu(null)
          }}
          onHighlight={readOnly ? undefined : () => {
            handleCreateHighlight(
              contextMenu.regionKey,
              contextMenu.selectedText,
              contextMenu.anchorOffset,
              contextMenu.structuredRange,
            )
            setContextMenu(null)
          }}
          onRefine={isEditing && !isStructured && !contextMenu.isHtmlBlock ? () => {
            setRefineDialog({
              x: contextMenu.x,
              y: contextMenu.y,
              regionKey: contextMenu.regionKey,
              originalContent: regionsMap[contextMenu.regionKey] || '',
              selectedText: contextMenu.selectedText,
            })
            setContextMenu(null)
          } : undefined}
          tableContext={contextMenu.tableContext}
          onTableCommand={contextMenu.onTableCommand}
          onDeleteTable={
            contextMenu.tableContext && !readOnly
              ? () => optimisticDelete(contextMenu.regionKey, false)
              : undefined
          }
        />
      )}

      {!isStructured && blockMenu && (
        <BlockMenu
          anchorRect={blockMenu.anchorRect}
          onClose={() => setBlockMenu(null)}
          onTurnInto={handleTurnInto}
          onDuplicate={handleDuplicateBlock}
          onDelete={handleDeleteBlock}
          onMoveUp={handleMoveBlockUp}
          onMoveDown={handleMoveBlockDown}
          onSetColor={(patch) => {
            handleSetRegionStyle(blockMenu.regionKey, patch)
            setBlockMenu(null)
          }}
          canTurnInto={!blockMenu.isHtmlBlock}
          onAddBlockBelow={() => {
            handleAddBlockBelow(blockMenu.regionKey)
            setBlockMenu(null)
          }}
          onComment={() => {
            const key = blockMenu.regionKey
            setBlockMenu(null)
            setCommentDialog({
              x: (blockMenu.anchorRect.left ?? 0) + 20,
              y: blockMenu.anchorRect.top ?? 0,
              regionKey: key,
              selectedText: '',
            })
          }}
          onRefine={blockMenu.isHtmlBlock ? undefined : () => {
            const key = blockMenu.regionKey
            setBlockMenu(null)
            setRefineDialog({
              x: (blockMenu.anchorRect.left ?? 0) + 20,
              y: blockMenu.anchorRect.top ?? 0,
              regionKey: key,
              originalContent: regionsMap[key] || '',
              selectedText: '',
            })
          }}
          onEditHtml={
            blockMenu.isHtmlBlock
              ? () => openHtmlBlockEditor(blockMenu.regionKey)
              : undefined
          }
        />
      )}

      {!isStructured && slashState && (
        <SlashCommandMenu
          caretRect={slashState.caretRect}
          query={slashState.query}
          onSelect={handleSlashSelect}
          onClose={closeSlashMenu}
        />
      )}

      {htmlBlockDialog && (
        <HtmlBlockDialog
          mode={htmlBlockDialog.mode}
          initialHtml={
            htmlBlockDialog.mode === 'edit'
              ? htmlBlockDialog.initialHtml
              : ''
          }
          onCancel={() => setHtmlBlockDialog(null)}
          onSubmit={handleHtmlBlockSubmit}
        />
      )}

      {commentDialog && (
        <CommentInputDialog
          selectedText={commentDialog.selectedText}
          position={{ x: commentDialog.x, y: commentDialog.y }}
          onSubmit={handleCommentSubmit}
          onCancel={() => setCommentDialog(null)}
        />
      )}

      {refineDialog && (
        <RefineInputDialog
          selectedText={refineDialog.selectedText}
          position={{ x: refineDialog.x, y: refineDialog.y }}
          onSubmit={(instruction) => {
            setRefinePanelData({
              regionKey: refineDialog.regionKey,
              originalContent: refineDialog.originalContent,
              selectedText: refineDialog.selectedText,
              instruction,
            })
            setRefineDialog(null)
            setActivePanel('refine')
          }}
          onCancel={() => setRefineDialog(null)}
        />
      )}

      {showShareDialog && (
        <ShareDialog
          open
          onOpenChange={setShowShareDialog}
          documentId={document.id}
          documentTitle={document.title}
        />
      )}

      {showHtmlVideoDialog && (
        <HtmlVideoDialog
          open
          onOpenChange={setShowHtmlVideoDialog}
          documentId={document.id}
          documentTitle={document.title}
          afterRegionKey={activeRegion}
        />
      )}

      {/* Google Docs export dialog. Opens IMMEDIATELY on click and
          shows a loading state until the LLM returns (~1 min). Then
          swaps to a preview + Copy/Download buttons. Opening the
          dialog up front gives the user explicit context for the
          wait — they're staring at a modal, not wondering whether
          anything is happening. Closing the dialog cancels the
          run via the run-id ref. */}
      <Dialog
        open={gdocsDialogOpen}
        onOpenChange={(open) => {
          if (!open) handleGdocsCancel()
        }}
      >
        <DialogContent className="max-w-7xl sm:max-w-7xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>
              {gdocsExport ? 'Ready for Google Docs' : 'Re-authoring for Google Docs…'}
            </DialogTitle>
            <DialogDescription>
              {gdocsExport
                ? 'Preview below. Your clipboard is untouched until you click Copy.'
                : 'AI is re-authoring the doc as Google-Docs-friendly HTML. This usually takes about a minute. Keep this dialog open.'}
            </DialogDescription>
          </DialogHeader>
          {gdocsExport ? (
            <div
              className="my-3 rounded-md border bg-background overflow-hidden"
              style={{ borderColor: 'var(--border)' }}
            >
              <div
                className="px-3 py-1.5 text-xs text-muted-foreground border-b"
                style={{ borderColor: 'var(--border)' }}
              >
                Preview
              </div>
              <iframe
                title="Google Docs export preview"
                className="w-full"
                style={{ height: '60vh', minHeight: '400px', background: 'white' }}
                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>html,body{overflow-x:hidden}body{margin:24px 32px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#1a1a1a;max-width:100%;overflow-wrap:anywhere;word-break:break-word}*{max-width:100%;box-sizing:border-box}/* table-layout:fixed forces wide multi-column tables to wrap into the iframe width instead of pushing a horizontal scrollbar */table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left;overflow-wrap:anywhere;word-break:break-word}th{background:#f5f5f5;font-weight:600}img{max-width:100%;height:auto}pre,code{overflow-x:auto;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}/* cap any inline/authored width (cards with fixed sidebars, etc.) so nothing exceeds the preview viewport */[style*="width"]{max-width:100%!important}[width]{max-width:100%!important}</style></head><body>${gdocsExport.html}</body></html>`}
              />
            </div>
          ) : (
            <div
              className="my-3 flex flex-col items-center justify-center gap-3 rounded-md border bg-background"
              style={{ borderColor: 'var(--border)', height: '60vh', minHeight: '400px' }}
            >
              <div className="size-8 animate-spin rounded-full border-2 border-muted border-t-foreground" />
              <p className="text-sm text-muted-foreground">
                Generating… (typically 30-90 seconds)
              </p>
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleGdocsCancel}>
                {gdocsExport ? 'Close' : 'Cancel'}
              </Button>
              {gdocsExport && (
                <Button
                  variant="ghost"
                  onClick={() => handleExportForGoogleDocs(true)}
                  className="gap-2 text-muted-foreground"
                >
                  <RefreshCw className="size-4" />
                  Regenerate
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={handleGdocsDownload}
                disabled={!gdocsExport}
                className="gap-2"
              >
                <Download className="size-4" />
                Download .html
              </Button>
              <Button
                onClick={handleGdocsCopy}
                disabled={!gdocsExport}
                className="gap-2"
              >
                <FileText className="size-4" />
                Copy to clipboard
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Print-edition PDF export dialog — opens immediately on click,
          same reasoning as the Google Docs dialog above: a blocking
          modal makes a multi-minute LLM + Chromium render legible, and
          an explicit Download button (rather than an automatic
          download the instant it's ready) means the file isn't missed
          if the user looked away. Errors stay in the dialog instead of
          a toast that can vanish before it's read. */}
      <Dialog
        open={printEditionDialogOpen}
        onOpenChange={(open) => {
          if (!open) handlePrintEditionCancel()
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {printEditionError
                ? 'Print edition failed'
                : printEditionResult
                  ? 'Print edition ready'
                  : 'Designing your print edition…'}
            </DialogTitle>
            <DialogDescription>
              {printEditionError
                ? printEditionError
                : printEditionResult
                  ? 'Your re-typeset PDF is ready to download.'
                  : 'AI is re-typesetting the doc for print — cover, pagination, ink-on-paper type. This can take a couple of minutes. Keep this dialog open.'}
            </DialogDescription>
          </DialogHeader>
          <div
            className="my-3 flex flex-col items-center justify-center gap-3 rounded-md border bg-background py-10"
            style={{ borderColor: 'var(--border)' }}
          >
            {printEditionError ? (
              <AlertTriangle className="size-8 text-destructive" />
            ) : printEditionResult ? (
              <CheckCircle2 className="size-8 text-emerald-600" />
            ) : (
              <div className="size-8 animate-spin rounded-full border-2 border-muted border-t-foreground" />
            )}
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" onClick={handlePrintEditionCancel}>
              {printEditionResult || printEditionError ? 'Close' : 'Cancel'}
            </Button>
            {printEditionError ? (
              <Button onClick={handleExportPrintEditionPdf} className="gap-2">
                <RefreshCw className="size-4" />
                Try again
              </Button>
            ) : (
              <Button
                onClick={handlePrintEditionDownload}
                disabled={!printEditionResult}
                className="gap-2"
              >
                <Download className="size-4" />
                Download PDF
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* "Want a prettier version?" offer after quick PDF export */}
      <Dialog open={showPrintEditionOffer} onOpenChange={setShowPrintEditionOffer}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Want a prettier version?</DialogTitle>
            <DialogDescription>
              We can re-typeset your document for print — with a cover page, clean pagination, and ink-on-paper typography. This uses AI and costs ~2,000 tokens.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" onClick={() => setShowPrintEditionOffer(false)}>
              No thanks
            </Button>
            <Button
              onClick={() => {
                setShowPrintEditionOffer(false)
                handleExportPrintEditionPdf()
              }}
              className="gap-2"
            >
              <Wand2 className="size-4" />
              Create print edition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!isStructured && showBeautifyDialog && (
        <BeautifyDocumentDialog
          open
          onOpenChange={setShowBeautifyDialog}
          onTransform={handleBeautifyDocument}
          isTransforming={isBeautifying}
          documentId={document.id}
        />
      )}

      {/* Unsaved changes warning for anonymous users */}
      <AlertDialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Document not saved</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;re not signed in, so this document won&apos;t be saved. Create an account to save your work and access it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmNavigation}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Leave anyway
            </AlertDialogAction>
            <AlertDialogAction
              onClick={() => {
                setShowUnsavedWarning(false)
                router.push('/auth/sign-up?redirect=' + encodeURIComponent(claimRedirectPath))
              }}
            >
              Sign up to save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete page confirmation */}
      <AlertDialog
        open={showDeleteDialog}
        onOpenChange={(open) => {
          if (!isDeletingDocument) setShowDeleteDialog(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this page?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <span className="font-medium text-foreground">
                {document.title || 'this page'}
              </span>{' '}
              and all of its comments and version history. This action cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingDocument}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Keep the dialog open while the delete is in flight.
                e.preventDefault()
                handleConfirmDelete()
              }}
              disabled={isDeletingDocument}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeletingDocument ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                'Delete'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Save-to-library prompt — shown when a non-owner exits a doc
          that was shared with them. */}
      <AlertDialog
        open={showExitSaveDialog}
        onOpenChange={(open) => {
          if (!isSavingShared) setShowExitSaveDialog(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {user
                ? 'Save this page to your library?'
                : 'Sign in to save this page'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {user
                ? 'Keep it under “Shared with me” on your dashboard so you can find it again — or discard it.'
                : 'Sign in and this page is kept under “Shared with me” on your dashboard. Otherwise it won’t be saved.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isSavingShared}
              onClick={() => router.push(user ? '/documents' : '/')}
            >
              {user ? 'Discard' : 'Leave'}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Keep the dialog open while the save is in flight.
                e.preventDefault()
                if (user) handleExitSave()
                else handleExitSignIn()
              }}
              disabled={isSavingShared}
            >
              {isSavingShared ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : user ? (
                'Save to library'
              ) : (
                'Sign in to save'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Sign-in prompt for sharing */}
      <AlertDialog open={showSignInPrompt} onOpenChange={setShowSignInPrompt}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign in to share</AlertDialogTitle>
            <AlertDialogDescription>
              Create an account or sign in to share this document with others. Your document will be saved to your account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowSignInPrompt(false)
                router.push('/auth/login?redirect=' + encodeURIComponent(claimRedirectPath))
              }}
            >
              Sign in
            </AlertDialogAction>
            <AlertDialogAction
              onClick={() => {
                setShowSignInPrompt(false)
                router.push('/auth/sign-up?redirect=' + encodeURIComponent(claimRedirectPath))
              }}
            >
              Create account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Fullscreen present overlay — bypasses Radix Dialog sizing
          constraints. z-40 (below the z-50 AlertDialog layer) so the
          delete-confirm dialog opened from the overlay paints on top. */}
      {showPresentDialog && presentHtml && (
        <div className="fixed inset-0 z-40 flex flex-col bg-black/95">
          {/* Toolbar */}
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-black/60 px-4 py-2 backdrop-blur-sm">
            {/* Desktop / Mobile toggle */}
            <div className="flex items-center gap-1 rounded-full bg-white/10 p-1">
              <button
                onClick={() => setPresentMode('desktop')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  presentMode === 'desktop'
                    ? 'bg-white text-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Desktop view"
              >
                <Monitor className="size-3.5" />
                <span className="hidden sm:inline">Desktop</span>
              </button>
              <button
                onClick={() => setPresentMode('mobile')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  presentMode === 'mobile'
                    ? 'bg-white text-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Mobile view"
              >
                <Smartphone className="size-3.5" />
                <span className="hidden sm:inline">Mobile</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              {/* Sign in to save — for guests opening an API-shared
                  link (which auto-opens this overlay). */}
              {!user && (
                <button
                  onClick={handleExitSignIn}
                  className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-black transition-colors hover:bg-white/90"
                  title="Sign in to save this page to your library"
                >
                  Sign in to save
                </button>
              )}
              {/* Delete — owner, admin, or anonymous-page token holder. */}
              {canDelete && (
                <button
                  onClick={() => setShowDeleteDialog(true)}
                  className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-red-500/30 hover:text-white"
                  title="Delete this page"
                >
                  <Trash2 className="size-3.5" />
                  <span className="hidden sm:inline">Delete page</span>
                </button>
              )}
              {/* Leaves presentation and drops the viewer back into the
                  doc — the editor for owners, the read-only view for
                  shared/guest viewers. */}
              <button
                onClick={() => setShowPresentDialog(false)}
                className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                title={isShared ? 'Open the document' : 'Edit the document'}
              >
                <Pencil className="size-3.5" />
                <span className="hidden sm:inline">{isShared ? 'View doc' : 'Edit doc'}</span>
              </button>
              <button
                onClick={() => setShowPresentDialog(false)}
                className="flex size-8 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
                title="Close"
              >
                <XIcon className="size-4" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex flex-1 items-start justify-center overflow-auto">
            {presentMode === 'desktop' ? (
              <iframe
                ref={presentIframeRef}
                src={presentHtml}
                className="h-full w-full border-none"
                title="Document presentation"
              />
            ) : (
              <div className="my-6 overflow-hidden rounded-3xl border-4 border-white/20 shadow-2xl" style={{ width: 390, height: 'calc(100vh - 100px)' }}>
                <iframe
                  ref={presentIframeRef}
                  src={presentHtml}
                  className="h-full w-full border-none"
                  title="Document presentation (mobile)"
                />
              </div>
            )}
          </div>
          {footer}
        </div>
      )}

      {/* Mobile-friendly Header */}
      <header className="bg-background shrink-0 border-b border-border">
        {/* Top bar with title and actions */}
        <div className="flex items-center justify-between px-2 sm:px-4 py-2 gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {/* Back to library. Plain <a href> rather than a button +
                router.push — the browser handles navigation natively, so
                this still works when JS is wedged (which we've seen happen
                under heavy load). Bypasses the unsaved-changes warning for
                anonymous users; that prompt was only on the prior button
                path. If we need to re-add it for anon users we can wrap a
                handler with `e.preventDefault()` later. */}
            <a
              href="/documents"
              onClick={(e) => {
                // A non-owner exiting a shared doc gets the
                // save-to-library / discard prompt first; owners
                // navigate straight to their dashboard.
                if (!isOwner) {
                  e.preventDefault()
                  setShowExitSaveDialog(true)
                }
              }}
              className="flex items-center justify-center shrink-0 size-9 sm:size-10 rounded-full hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
              title="Go to your documents"
              aria-label="Go to your documents"
            >
              <FileText className="size-5 text-accent" />
            </a>

            {/* Navigation pane toggle (tabs + outline) — placed beside the
                home icon, matching where Google Docs puts its document
                outline toggle, rather than buried in the right-side icon
                cluster. Hidden for PDFs. */}
            {!isNativeFile && (
              <button
                onClick={toggleLeftPane}
                className={`hidden sm:flex items-center justify-center shrink-0 size-9 rounded-full transition-colors ${
                  leftPaneOpen
                    ? 'bg-accent-soft text-accent'
                    : 'hover:bg-secondary text-muted-foreground'
                }`}
                title={leftPaneOpen ? 'Hide navigation (tabs & outline)' : 'Show navigation (tabs & outline)'}
                aria-pressed={leftPaneOpen}
              >
                <PanelLeftOpen className="size-4" />
              </button>
            )}

            {/* Title and menu bar */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 sm:gap-2">
                <EditableTitle
                  ref={titleRef}
                  as="h1"
                  value={document.title}
                  onSave={handleRenameDoc}
                  readOnly={readOnly}
                  editOnClick={false}
                  placeholder="Untitled"
                  className="text-base sm:text-lg font-medium text-foreground truncate min-w-0 max-w-[420px]"
                />
                {document.source_format === 'markdown' && (
                  <span
                    className="hidden shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-flex"
                    title="This document is saved as GitHub Flavored Markdown"
                  >
                    .md
                  </span>
                )}
                {!isShared && isEditing && (
                  <button
                    onClick={() => titleRef.current?.startEditing()}
                    className="p-1 hover:bg-secondary rounded transition-colors shrink-0 hidden sm:block"
                    title="Rename"
                    aria-label="Rename document"
                  >
                    <Pencil className="size-4 text-muted-foreground" />
                  </button>
                )}
              </div>
              {!isStructured && isEditing && !isShared && (
                <button
                  type="button"
                  className={`mt-0.5 flex max-w-full items-center gap-1 text-[11px] leading-none ${
                    regionSaveStatus.state === 'error'
                      ? 'text-destructive'
                      : regionSaveStatus.state === 'offline'
                        ? 'text-amber-700'
                        : 'text-muted-foreground'
                  }`}
                  onClick={() => {
                    if (
                      regionSaveStatus.state === 'error' ||
                      regionSaveStatus.state === 'offline'
                    ) {
                      regionSaveControllerRef.current?.retry()
                    }
                  }}
                  disabled={
                    regionSaveStatus.state !== 'error' &&
                    regionSaveStatus.state !== 'offline'
                  }
                  title={regionSaveStatus.message}
                  aria-live="polite"
                >
                  {regionSaveStatus.state === 'saving' ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : regionSaveStatus.state === 'error' ? (
                    <AlertTriangle className="size-3" />
                  ) : regionSaveStatus.state === 'offline' ? (
                    <CloudOff className="size-3" />
                  ) : (
                    <CheckCircle2 className="size-3" />
                  )}
                  <span className="truncate">
                    {regionSaveStatus.state === 'saving'
                      ? `Saving${regionSaveStatus.pendingCount > 1 ? ` ${regionSaveStatus.pendingCount} changes` : ''}…`
                      : regionSaveStatus.state === 'error'
                        ? 'Save delayed — retry'
                        : regionSaveStatus.state === 'offline'
                          ? 'Offline — draft safe'
                          : 'Saved'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Edit button — view-first mode: owned docs open in read
                mode; this button switches to the full editor. */}
            {!isShared && !isEditing && !isNativeFile && (
              <Button
                onClick={() => {
                  setIsEditing(true)
                  // Reset autofocus flag so entering edit mode focuses
                  // the first region, matching the blank-doc flow.
                  blankAutofocusDoneRef.current = false
                }}
                size="sm"
                className="gap-2"
              >
                <Pencil className="size-4" />
                Edit
              </Button>
            )}
            {!isShared && isEditing && !document.is_blank && !isNativeFile && (
              <Button
                variant="outline"
                onClick={() => void handleDoneEditing()}
                disabled={isFinishingEditing}
                size="sm"
                className="gap-2"
              >
                {isFinishingEditing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Eye className="size-4" />
                )}
                {isFinishingEditing ? 'Saving…' : 'Done'}
              </Button>
            )}

            {/* Mobile Tools drawer trigger — visible only below md */}
            <button
              onClick={() => setMobileToolsOpen(true)}
              className="md:hidden p-2 rounded-full hover:bg-secondary text-muted-foreground transition-colors"
              title="Tools"
              aria-label="Tools menu"
            >
              <MoreVertical className="size-4" />
            </button>

            {/* Mobile Tools Drawer */}
            <Drawer open={mobileToolsOpen} onOpenChange={setMobileToolsOpen}>
              <DrawerContent className="max-h-[80vh]">
                <DrawerHeader className="border-b border-border pb-3">
                  <DrawerTitle className="text-base font-semibold text-foreground">Tools</DrawerTitle>
                </DrawerHeader>
                <div className="overflow-y-auto px-4 py-3 flex flex-col gap-1">
                  {/* Rename */}
                  {!isShared && isEditing && (
                    <button
                      className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                      onClick={() => {
                        setMobileToolsOpen(false)
                        setTimeout(() => titleRef.current?.startEditing(), 150)
                      }}
                    >
                      <Pencil className="size-4 text-muted-foreground shrink-0" />
                      <span>Rename</span>
                    </button>
                  )}

                  {/* Present */}
                  {!isNativeFile && <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => handlePresent(), 150)
                    }}
                  >
                    <Presentation className="size-4 text-muted-foreground shrink-0" />
                    <span>Present</span>
                  </button>}

                  {/* Version history */}
                  <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => togglePanel('versions'), 150)
                    }}
                  >
                    <Clock className="size-4 text-muted-foreground shrink-0" />
                    <span>Version history</span>
                  </button>

                  {/* Beautify with AI */}
                  {!isShared && isEditing && (
                    <button
                      className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left disabled:opacity-50 disabled:pointer-events-none"
                      disabled={isBeautifying}
                      onClick={() => {
                        setMobileToolsOpen(false)
                        setTimeout(() => {
                          if (isStructured) {
                            setActivePanel('chat')
                            toast.info(
                              'Ask Docsmith to beautify this document. Its proposal stays structured and undoable.',
                            )
                          } else if (user) setShowBeautifyDialog(true)
                          else setShowSignInPrompt(true)
                        }, 150)
                      }}
                    >
                      <Wand2 className="size-4 text-muted-foreground shrink-0" />
                      <span>{isBeautifying ? 'Beautifying…' : 'Beautify with AI'}</span>
                    </button>
                  )}



                  {/* Export — grouped under one labeled section instead
                      of four flat items, mirroring the desktop Tools >
                      Export submenu. */}
                  {!isNativeFile && <>
                  <div className="h-px bg-border my-1" />
                  <div className="px-3 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">
                    Export
                  </div>

                  <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => handleExportHtml(), 150)
                    }}
                  >
                    <Download className="size-4 text-muted-foreground shrink-0" />
                    <span>HTML</span>
                  </button>

                  <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => handleExportPdf(), 150)
                    }}
                  >
                    <Download className="size-4 text-muted-foreground shrink-0" />
                    <span>PDF</span>
                  </button>

                  <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left"
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => handleExportMarkdown(), 150)
                    }}
                  >
                    <FileText className="size-4 text-muted-foreground shrink-0" />
                    <span>Markdown</span>
                  </button>

                  <button
                    className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-foreground hover:bg-secondary transition-colors text-left disabled:opacity-50 disabled:pointer-events-none"
                    disabled={gdocsDialogOpen}
                    onClick={() => {
                      setMobileToolsOpen(false)
                      setTimeout(() => handleExportForGoogleDocs(), 150)
                    }}
                  >
                    <FileText className="size-4 text-muted-foreground shrink-0" />
                    <span>Google Docs</span>
                  </button>
                  </>}

                  {!isShared && !isNativeFile && (
                    <>
                      <div className="h-px bg-border my-1" />
                      <button
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm text-foreground transition-colors hover:bg-secondary"
                        onClick={() => {
                          setMobileToolsOpen(false)
                          setTimeout(() => {
                            if (user) setPublishOpen(true)
                            else setShowSignInPrompt(true)
                          }, 150)
                        }}
                      >
                        <Globe className="size-4 shrink-0 text-muted-foreground" />
                        <span>Publish</span>
                      </button>
                    </>
                  )}

                  {/* Delete document — mobile only; mirrors Settings > Delete on desktop */}
                  {canDelete && (
                    <>
                      <div className="h-px bg-border my-1" />
                      <button
                        className="flex items-center gap-3 w-full px-3 py-3 rounded-lg text-sm text-destructive hover:bg-destructive/10 transition-colors text-left"
                        onClick={() => {
                          setMobileToolsOpen(false)
                          setTimeout(() => setShowDeleteDialog(true), 150)
                        }}
                      >
                        <Trash2 className="size-4 shrink-0" />
                        <span>Delete document</span>
                      </button>
                    </>
                  )}
                </div>
              </DrawerContent>
            </Drawer>

            {/* Navigation pane toggle — mobile only; the desktop copy
                lives beside the home icon on the left (see above). */}
            {!isNativeFile && (
              <button
                onClick={toggleLeftPane}
                className={`sm:hidden p-2 rounded-full transition-colors ${
                  leftPaneOpen
                    ? 'bg-accent-soft text-accent'
                    : 'hover:bg-secondary text-muted-foreground'
                }`}
                title={leftPaneOpen ? 'Hide navigation (tabs & outline)' : 'Show navigation (tabs & outline)'}
                aria-pressed={leftPaneOpen}
              >
                <PanelLeftOpen className="size-4" />
              </button>
            )}

            {/* Owner-facing per-document view stats */}
            {isOwner && (
              <ViewStats documentId={document.id} refreshKey={viewStatsRefresh} />
            )}

            {/* Collaborators — only rendered when inside a Liveblocks Room */}
            {collaborative && (
            <Popover>
              <PopoverTrigger asChild>
                <button className="flex items-center -space-x-2">
                  <Avatars />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64">
                <CollaboratorsList />
              </PopoverContent>
            </Popover>
            )}

            {/* Who's online (Supabase presence) */}
            {presenceEnabled && (
              <SupabasePresenceAvatars
                online={presenceOnline}
                selfId={presenceSelfId}
              />
            )}

            {/* Comments */}
            {!isNativeFile && <button
              onClick={() => togglePanel('comments')}
              className={`p-2 rounded-full transition-colors ${
                activePanel === 'comments' ? 'bg-accent-soft text-accent' : 'hover:bg-secondary text-muted-foreground'
              }`}
              title="Comments"
              data-tour="toolbar-comment"
            >
              <MessageSquare className="size-4" />
            </button>}

            {/* Docsmith chat — the flagship AI entry point, so keep it
                visually prominent even when inactive (full accent color,
                a soft tinted pill, and a label on wider screens). */}
            <button
              onClick={() => togglePanel('chat')}
              className={`flex items-center gap-1.5 p-2 rounded-full transition-colors ${
                activePanel === 'chat'
                  ? 'bg-accent-soft text-accent'
                  : 'bg-accent/10 text-accent hover:bg-accent/20'
              }`}
              title="Docsmith — AI writing assistant"
              data-tour="toolbar-chat"
            >
              <DocsmithPaperclipMark className="h-7 w-6 -my-1" />
              <span className="hidden md:inline text-xs font-medium pr-0.5">Docsmith</span>
            </button>

            {/* Meeting transcription — DEPRECATED, hidden from UI.
                To re-enable: uncomment this block and the imports above. */}

            {/* The trigger is intentionally hidden. Publishing is opened from
                the visible Publish menu item. */}
            {!isShared && (
              <PublishPopover
                hideTrigger
                open={publishOpen}
                onOpenChange={setPublishOpen}
                documentId={document.id}
                documentTitle={document.title}
                documentContent={document.html_content}
                publishedSlug={publishedSlug}
                publishedAt={publishedAt}
                onPublishedChange={(slug, at) => {
                  setPublishedSlug(slug)
                  setPublishedAt(at)
                }}
              />
            )}

            {/* Present — hidden on mobile; accessible via Tools drawer */}
            {!isNativeFile && <button
              onClick={handlePresent}
              className="hidden md:block p-2 rounded-full transition-colors hover:bg-secondary text-muted-foreground"
              title="Present"
            >
              <Presentation className="size-4" />
            </button>}

            {/* Export — hidden on mobile; accessible via Tools drawer */}
            {!isNativeFile && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="hidden md:block p-2 rounded-full transition-colors hover:bg-secondary text-muted-foreground"
                  title="Export"
                  aria-label="Export"
                >
                  <Download className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem onClick={handleExportHtml} className="gap-2">
                  <Download className="size-4" />
                  <span>HTML</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportPdf} className="gap-2">
                  <Download className="size-4" />
                  <span>PDF</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportMarkdown} className="gap-2">
                  <FileText className="size-4" />
                  <span>Markdown</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExportForGoogleDocs()} disabled={gdocsDialogOpen} className="gap-2">
                  <FileText className="size-4" />
                  <span>Google Docs</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>}

            {/* Settings — Beautify, Version history, Publish, Delete. Everything
                that used to live in the removed "Tools" text-menu and
                doesn't have its own icon. Hidden on mobile; accessible via Tools drawer. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="hidden md:block p-2 rounded-full transition-colors hover:bg-secondary text-muted-foreground"
                  title="Settings"
                  aria-label="Settings"
                >
                  <Settings className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {!isShared &&
                  isEditing &&
                  isNotionStyle && (
                    <>
                      <DropdownMenuLabel>Page style</DropdownMenuLabel>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <FileText className="size-4" />
                          Font
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-44">
                          <DropdownMenuRadioGroup
                            value={notionPageSettings.font}
                            onValueChange={(font) =>
                              void handleNotionPageSettings({
                                font: font as NotionPageFont,
                              })
                            }
                          >
                            <DropdownMenuRadioItem value="default">
                              Default
                            </DropdownMenuRadioItem>
                            <DropdownMenuRadioItem
                              value="serif"
                              className="font-serif"
                            >
                              Serif
                            </DropdownMenuRadioItem>
                            <DropdownMenuRadioItem
                              value="mono"
                              className="font-mono"
                            >
                              Mono
                            </DropdownMenuRadioItem>
                          </DropdownMenuRadioGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuCheckboxItem
                        checked={notionPageSettings.smallText}
                        onCheckedChange={(checked) =>
                          void handleNotionPageSettings({
                            smallText: checked === true,
                          })
                        }
                      >
                        Small text
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuCheckboxItem
                        checked={notionPageSettings.fullWidth}
                        onCheckedChange={(checked) =>
                          void handleNotionPageSettings({
                            fullWidth: checked === true,
                          })
                        }
                      >
                        Full width
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuCheckboxItem
                        checked={notionPageSettings.locked}
                        onCheckedChange={(checked) =>
                          void handleNotionPageSettings({
                            locked: checked === true,
                          })
                        }
                      >
                        <LockKeyhole className="mr-2 size-4" />
                        Lock page
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                {!isShared && isEditing && (
                  <DropdownMenuItem
                    onClick={() => {
                      if (isBeautifying) return
                      if (isStructured) {
                        setActivePanel('chat')
                        toast.info(
                          'Ask Docsmith to beautify this document. Its proposal stays structured and undoable.',
                        )
                      } else if (user) setShowBeautifyDialog(true)
                      else setShowSignInPrompt(true)
                    }}
                    disabled={isBeautifying}
                    className="gap-2"
                  >
                    <Wand2 className="size-4" />
                    <span>{isBeautifying ? 'Beautifying…' : 'Beautify with AI'}</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => togglePanel('versions')} className="gap-2">
                  <Clock className="size-4" />
                  <span>Version history</span>
                </DropdownMenuItem>
                {!isShared && !isNativeFile && (
                  <DropdownMenuItem
                    className="cursor-pointer gap-2"
                    onClick={() => {
                      setTimeout(() => {
                        if (user) setPublishOpen(true)
                        else setShowSignInPrompt(true)
                      }, 100)
                    }}
                  >
                    <Globe className="size-4" />
                    <span>Publish</span>
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setShowDeleteDialog(true)}
                      className="gap-2 text-destructive focus:text-destructive"
                    >
                      <Trash2 className="size-4" />
                      <span>Delete document</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notifications — hidden on mobile to save header space */}
            {!isShared && (
              <span className="hidden md:block">
                <NotificationBell />
              </span>
            )}

            {/* Share button */}
            <button
              onClick={() => {
                if (user) {
                  setShowShareDialog(true)
                } else {
                  setShowSignInPrompt(true)
                }
              }}
              className="p-2 rounded-full bg-accent text-accent-foreground hover:bg-accent-deep transition-colors"
              title="Share"
              data-tour="toolbar-share"
            >
              <Share2 className="size-4" />
            </button>

            {/* Feedback — no visible trigger of its own; opened via the
                "Submit feedback" item inside the user avatar menu below. */}
            <FeedbackButton
              hideTrigger
              open={showFeedback}
              onOpenChange={setShowFeedback}
              documentId={document.id}
            />

            {/* User menu — Submit feedback lives here now instead of its
                own icon; FeedbackButton renders separately with
                hideTrigger (see below), never nested inside THIS
                popover's content — nesting Radix Popovers has previously
                made the outer one's dismiss kill the inner one. */}
            {user ? (
              <Popover open={showUserMenu} onOpenChange={setShowUserMenu}>
                <PopoverTrigger asChild>
                  <button className="flex size-8 rounded-full bg-accent items-center justify-center text-accent-foreground text-sm font-medium hover:ring-2 hover:ring-citron-signal/30 transition-all overflow-hidden">
                    {user.user_metadata?.avatar_url ? (
                      <img
                        src={user.user_metadata.avatar_url}
                        alt=""
                        className="size-8 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      (user.user_metadata?.full_name?.[0] || user.email?.[0] || 'U').toUpperCase()
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-2">
                  <div className="px-2 py-1.5 mb-1">
                    <p className="text-sm font-medium truncate">{user.email}</p>
                  </div>
                  <hr className="my-1 border-border" />
                  <button
                    onClick={() => {
                      setShowUserMenu(false)
                      setShowFeedback(true)
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-foreground hover:bg-secondary rounded transition-colors"
                  >
                    <MessageCircleQuestion className="size-4" />
                    Submit feedback
                  </button>
                  <form action="/auth/sign-out" method="post">
                    <button
                      type="submit"
                      className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10 rounded transition-colors"
                    >
                      <LogOut className="size-4" />
                      Sign out
                    </button>
                  </form>
                </PopoverContent>
              </Popover>
            ) : (
              <a
                href={`/auth/login?redirect=${encodeURIComponent(claimRedirectPath)}`}
                className="flex items-center gap-1 px-3 py-1.5 text-sm text-foreground hover:bg-secondary rounded-full transition-colors"
              >
                Sign in
              </a>
            )}
          </div>
        </div>

        {/* Toolbar - scrollable on mobile, hidden in view mode */}
        {isEditing && !isShared && !isStructured && !isNativeFile && !notionPageLocked && (
          <DocumentToolbar
            onZoomChange={setContentZoom}
            onGenerateVideo={() => setShowHtmlVideoDialog(true)}
            onSetBlockType={handleSetBlockType}
            onSetRegionStyle={handleSetRegionStyle}
            onUndo={() => {
              // Try structural undo first (block split/delete/convert ops).
              // If none pending, dispatch native undo into the active region
              // so character-level edits (typing, paste) are reverted.
              if (!handleStructuralUndo()) {
                const root = shadowRootRef.current
                if (root) {
                  const active = root.activeElement as HTMLElement | null
                  const target = active?.closest?.('[contenteditable]') as HTMLElement | null
                    ?? root.querySelector('[contenteditable]') as HTMLElement | null
                  if (target) {
                    target.focus()
                    window.document.execCommand('undo')
                  }
                }
              }
            }}
            onRedo={() => {
              if (!handleStructuralRedo()) {
                const root = shadowRootRef.current
                if (root) {
                  const active = root.activeElement as HTMLElement | null
                  const target = active?.closest?.('[contenteditable]') as HTMLElement | null
                    ?? root.querySelector('[contenteditable]') as HTMLElement | null
                  if (target) {
                    target.focus()
                    window.document.execCommand('redo')
                  }
                }
              }
            }}
          />
        )}
      </header>

      {/* Guest banner — shown only on shared docs viewed without an account.
          Comments are open to anyone (anon inserts allowed); editing requires
          signing in (and being a collaborator). */}
      {isShared && !user && (
        <div
          className="border-b bg-accent-soft px-3 sm:px-6 py-2.5 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="mx-auto max-w-6xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-foreground min-w-0">
              <Eye className="size-4 text-accent shrink-0" />
              <span className="truncate">
                You&apos;re viewing as a guest. Leave comments anytime — sign in to edit.
              </span>
            </div>
            <a
              href={`/auth/login?redirect=${encodeURIComponent(claimRedirectPath)}`}
              className="px-3 py-1.5 rounded-full bg-accent text-accent-foreground text-sm font-medium hover:bg-accent-deep transition-colors shrink-0"
            >
              Sign in
            </a>
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="relative flex flex-1 overflow-hidden min-h-0">
        {/* Left navigation pane — tabs (top) + outline (bottom), stacked
            so they never overlap. Full-height column on desktop; a
            slide-over on mobile. Not shown for PDF docs (no editable
            headings / tabs). */}
        {leftPaneOpen && !isNativeFile && (
          <aside
            className="z-20 flex w-72 shrink-0 flex-col border-r bg-sidebar absolute inset-y-0 left-0 shadow-xl sm:relative sm:inset-auto sm:shadow-none"
            style={{ borderColor: 'var(--border)' }}
          >
            <LeftPane
              documentId={document.id}
              canEdit={!readOnly}
              shadowRoot={shadowRoot}
              contentSignature={contentSignature}
              onClose={toggleLeftPane}
            />
          </aside>
        )}

        {/* Document preview */}
        <div
          ref={scrollContainerRef}
          className={cn(
            'relative flex-1 overflow-auto min-w-0 bg-muted transition-[padding] duration-200',
            activePanel === 'comments' && 'xl:pr-[392px]',
          )}
        >
          {document.type === 'pdf' ? (
            <PdfViewer
              documentId={document.id}
              onSelectionChange={(sel) => {
                if (sel) {
                  setCurrentSelection({
                    regionKey: sel.regionKey,
                    regionKeys: [sel.regionKey],
                    text: sel.text,
                  })
                } else {
                  setCurrentSelection(null)
                }
              }}
              onContextMenu={handleContextMenu}
              commentHighlights={commentHighlights?.map(h => ({
                regionKey: h.regionKey,
                selectedText: h.selectedText || '',
                commentId: h.commentId,
                anchorOffset: h.anchorOffset,
              })) || []}
              onCommentHighlightClick={(commentId) => {
                setActiveCommentId(commentId)
                setActivePanel('comments')
              }}
              activeHighlightCommentId={activeCommentId}
            />
          ) : document.type === 'audio' || document.type === 'video' ? (
            <MediaViewer
              documentId={document.id}
              type={document.type}
              title={document.title}
              comments={(commentHighlights ?? []).map((highlight) => ({
                commentId: highlight.commentId,
                anchorOffset: highlight.anchorOffset,
                selectedText: highlight.selectedText,
              }))}
              activeCommentId={activeCommentId}
              onAddComment={(anchor) => setCommentDialog({
                x: anchor.x,
                y: anchor.y,
                regionKey: anchor.regionKey,
                selectedText: anchor.selectedText,
                anchorOffset: anchor.anchorOffset,
              })}
              onCommentClick={(commentId) => {
                setActiveCommentId(commentId)
                setActivePanel('comments')
              }}
            />
          ) : isStructured ? (
            document.structured_projection ? (
              <Suspense fallback={<DeferredPanelLoading />}>
                <StructuredDocumentEditor
                  ref={structuredEditorRef}
                  documentId={document.id}
                  title={document.title}
                  projection={document.structured_projection}
                  editable={!readOnly}
                  annotations={structuredAnnotations}
                  annotationsReady={commentsLoaded && highlightsLoaded}
                  onSelectionChange={(selection) => {
                  if (!selection.nodeId && !selection.text) {
                    setCurrentSelection(null)
                    return
                  }
                  const nodeId = selection.nodeId || 'structured-document'
                  setActiveRegion(nodeId)
                  setCurrentSelection({
                    regionKey: nodeId,
                    regionKeys: [nodeId],
                    text: selection.text,
                    from: selection.blockFrom,
                    to: selection.blockTo,
                  })
                  }}
                  onContextMenu={(selection) => {
                  if (!selection.nodeId) return
                  handleContextMenu({
                    x: selection.x,
                    y: selection.y,
                    regionKey: selection.nodeId,
                    selectedText: selection.text,
                    structuredRange: {
                      from: selection.from,
                      to: selection.to,
                    },
                  })
                  }}
                  onAnnotationClick={(annotationId, kind) => {
                  if (kind === 'comment') {
                    setActiveCommentId(annotationId)
                    setActivePanel('comments')
                    return
                  }
                  if (!readOnly) void handleRemoveHighlight(annotationId)
                  }}
                  onAnnotationStatusChange={handleStructuredAnnotationStatus}
                />
              </Suspense>
            ) : (
              <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
                This structured document does not have a recoverable projection.
              </div>
            )
          ) : (
          <div
            className="w-full min-w-0 p-2 sm:p-6"
            style={
              contentZoom !== 1
                ? {
                    transform: `scale(${contentZoom})`,
                    transformOrigin: 'top center',
                    // Zoom-in (>100%): shrink the layout box to 100/zoom% so
                    // it scales back up to exactly fill the pane, AND center
                    // it with auto margins. Without the centering the box
                    // sits left-aligned and scaling about its own center
                    // drifts the whole document toward the left edge of the
                    // viewport (the 125–150% bug). Zoom-out (<100%) keeps the
                    // full-width box and just scales down about top-center,
                    // which already stays centered.
                    ...(contentZoom > 1
                      ? {
                          width: `${100 / contentZoom}%`,
                          marginLeft: 'auto',
                          marginRight: 'auto',
                        }
                      : {}),
                  }
                : undefined
            }
          >
            <ShadowDomViewer
              documentId={document.id}
              html={document.html_content}
              regions={regionsMap}
              refreshKey={documentRefreshKey}
              saveRegion={saveCollaborativeRegion}
              onRegionChange={readOnly ? undefined : handleRegionChange}
              onRegionFocus={handleRegionFocus}
              activeRegion={showRegionOutlines ? activeRegion : null}
              persistentInsertionLabel={
                activePanel === 'chat' || voiceModeOpen
                  ? 'Docsmith inserts after this block'
                  : undefined
              }
              readOnly={readOnly}
              regionsWithComments={regionsWithComments}
              commentHighlights={commentHighlights}
              standaloneHighlights={highlights.map((h) => ({
                id: h.id,
                regionKey: h.region_key,
                selectedText: h.selected_text,
                userName: h.user_name,
              }))}
              onStandaloneHighlightClick={
                readOnly ? undefined : handleRemoveHighlight
              }
              onContextMenu={handleContextMenu}
              onCommentHighlightClick={(commentId) => {
                setActiveCommentId(commentId)
                setActivePanel('comments')
              }}
              onSelectionChange={setCurrentSelection}
              activeHighlightCommentId={activeCommentId}
              onShadowRootReady={handleShadowRootReady}
              isBlank={document.is_blank ?? false}
              onOrphanPlaceholder={handleOrphanPlaceholder}
              onPasteImage={handlePasteImage}
              onDropImages={handleDropImages}
              onMultiBlockDelete={handleMultiBlockDelete}
              onStructuralUndo={handleStructuralUndo}
              onStructuralRedo={handleStructuralRedo}
              onInputActivity={readOnly ? undefined : handleInputActivity}
              willFocusExternally={() => pendingFocusRef.current != null}
              onBeforeImageStructuralChange={readOnly ? undefined : pushUndo}
              onTableCommandChange={
                readOnly ? undefined : handleTableCommandChange
              }
              onHtmlBlockEdit={readOnly ? undefined : openHtmlBlockEditor}
              onSaveStatusChange={setRegionSaveStatus}
              onSaveControllerReady={(controller) => {
                regionSaveControllerRef.current = controller
              }}
              onDraftRecovery={handleDraftRecovery}
            />

            {/* Block controls — only in editing mode */}
            {!readOnly && (
              <BlockControls
                regionKey={hoveredRegion || activeRegion}
                bounds={hoveredRegion ? hoveredBounds : activeBounds}
                isActive={!!(activeRegion && (activeRegion === hoveredRegion || !hoveredRegion))}
                onGripPointerDown={startGrip}
                onMoveUp={(key) => moveByDirection(key, 'up')}
                onMoveDown={(key) => moveByDirection(key, 'down')}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                onMenuOpen={handleMenuOpen}
                onMouseEnter={pinHover}
                onMouseLeave={unpinHover}
              />
            )}
          </div>
          )}

          {/* Live remote cursors (Supabase presence). Mounted inside the
              scroll container so its absolutely-positioned children share the
              document's content coordinate space and scroll with it. */}
          {presenceEnabled && (
            <SupabaseCursorLayer
              online={presenceOnline}
              cursorsRef={presenceCursorsRef}
              scrollRef={scrollContainerRef}
              sendCursor={presenceSendCursor}
              selfId={presenceSelfId}
              enabled={presenceEnabled}
            />
          )}
          {/* Portals itself into whichever container currently holds the
              cursor target, so it works for both editor engines. */}
          <DocsmithCursorLayer controller={docsmithCursor} />
        </div>

        {/* Wide-screen margin comments. Cards live outside the imported
            Shadow DOM so they are not clipped or scaled with document HTML,
            but their vertical positions follow the measured text anchors. */}
        {activePanel === 'comments' && (
          <aside
            aria-label="Floating comments"
            className="pointer-events-none absolute inset-y-3 right-6 z-30 hidden w-[344px] xl:block"
          >
            <CommentPanel
              documentId={document.id}
              documentTitle={document.title}
              activeRegion={activeRegion}
              activeCommentId={activeCommentId}
              initialComments={allComments}
              onClose={() => {
                setActivePanel('none')
                setActiveCommentId(null)
              }}
              onCommentsChange={refreshCommentsEverywhere}
              refreshKey={commentRefreshKey}
              onCommentCardClick={setActiveCommentId}
              variant="floating"
              anchorTops={commentAnchorTops}
            />
          </aside>
        )}

        {(voiceModeOpen || voiceRunning) && <DocsmithVoiceMode
          open={voiceModeOpen}
          onOpenChange={setVoiceModeOpen}
          startRequest={voiceStartRequest}
          documentId={document.id}
          documentTitle={document.title}
          editorEngine={isStructured ? 'structured' : 'regions'}
          isAuthenticated={Boolean(user)}
          canEdit={Boolean(user) && !readOnly}
          contextSources={docsmithContextSources}
          currentSelection={currentSelection}
          activeRegionKey={activeRegion}
          cursor={docsmithCursor}
          onRunningChange={setVoiceRunning}
          getRegionContent={(regionKey) => regionsMap[regionKey]}
          onBeforeDocumentMutation={flushPendingRegionSaves}
          onRegionPatched={applyDocsmithRegionEdit}
          onBlocksInserted={applyInsertedBlocks}
          onDocumentReplaced={applyReplacedDocument}
          onDocumentRefresh={async () => {
            await refreshDocumentAfterEdit()
          }}
          onCommentsAdded={() => {
            void fetchCommentData()
          }}
          onStructuredProposalAccept={
            isStructured ? applyStructuredDocsmithProposal : undefined
          }
        />}

        {/* Comments become an overlay drawer below the wide floating-rail
            breakpoint. The document no longer loses a fixed 420px pane. */}
        {activePanel === 'comments' && (
          <aside
            className="absolute inset-y-0 right-0 z-40 flex w-full min-w-0 flex-col overflow-hidden border-l bg-card shadow-xl sm:w-[420px] xl:hidden"
            style={{ borderColor: 'var(--border)' }}
          >
            <CommentPanel
              documentId={document.id}
              documentTitle={document.title}
              activeRegion={activeRegion}
              activeCommentId={activeCommentId}
              initialComments={allComments}
              onClose={() => {
                setActivePanel('none')
                setActiveCommentId(null)
              }}
              onCommentsChange={refreshCommentsEverywhere}
              refreshKey={commentRefreshKey}
              onCommentCardClick={(commentId) => {
                setActiveCommentId(commentId)
              }}
              variant="drawer"
            />
          </aside>
        )}


        {activePanel === 'versions' && (
          <aside
            className="w-full absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card overflow-hidden sm:w-[var(--panel-w)]"
            style={{ borderColor: 'var(--border)', ['--panel-w' as string]: `${panelWidths.versions}px` }}
          >
            <SidePanelResizer
              width={panelWidths.versions}
              onWidthChange={(w) => setPanelWidth('versions', w)}
            />
            <VersionPanel
              documentId={document.id}
              refreshKey={versionHistoryRefreshKey}
              onClose={() => setActivePanel('none')}
              onRestore={handleVersionRestore}
            />
          </aside>
        )}

        {activePanel === 'chat' && (
          <aside
            className="w-full absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card flex flex-col overflow-hidden min-w-0 sm:w-[var(--panel-w)] sm:max-w-[calc(100vw-4rem)]"
            style={{ borderColor: 'var(--border)', ['--panel-w' as string]: `${panelWidths.chat}px` }}
          >
            <SidePanelResizer
              width={panelWidths.chat}
              onWidthChange={(w) => setPanelWidth('chat', w)}
            />
            <PanelErrorBoundary onClose={() => setActivePanel('none')}>
            <ChatPanel
              documentId={document.id}
              documentTitle={document.title}
              workspaceId={document.workspace_id}
              editorEngine={isStructured ? 'structured' : 'regions'}
              currentSelection={currentSelection}
              activeRegionKey={activeRegion}
              cursor={docsmithCursor}
              onClose={() => setActivePanel('none')}
              onBeforeDocumentMutation={flushPendingRegionSaves}
              onStructuredProposalAccept={
                isStructured ? applyStructuredDocsmithProposal : undefined
              }
              onEditApplied={applyDocsmithRegionEdit}
              onBlocksInserted={applyInsertedBlocks}
              onDocumentReplaced={applyReplacedDocument}
              onDocumentRefresh={async () => {
                await refreshDocumentAfterEdit()
              }}
              onCommentsAdded={() => {
                // Refresh comments and open the comments panel
                fetchCommentData()
                setActivePanel('comments')
              }}
              onStartVoice={() => openDocsmithVoice(true)}
              voiceOpen={voiceModeOpen}
              onContextSourcesChange={setDocsmithContextSources}
            />
            </PanelErrorBoundary>
          </aside>
        )}

        {activePanel === 'appendix' && (
          <aside
            className="w-full absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card flex flex-col overflow-hidden min-w-0 sm:w-[var(--panel-w)] sm:max-w-[calc(100vw-4rem)]"
            style={{ borderColor: 'var(--border)', ['--panel-w' as string]: `${panelWidths.appendix}px` }}
          >
            <SidePanelResizer
              width={panelWidths.appendix}
              onWidthChange={(w) => setPanelWidth('appendix', w)}
            />
            <AppendixPanel
              documentId={document.id}
              canEdit={!readOnly}
              onClose={() => setActivePanel('none')}
            />
          </aside>
        )}

        {activePanel === 'refine' && refinePanelData && (
          <aside
            className="w-full absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card flex flex-col overflow-hidden min-w-0 sm:w-[var(--panel-w)] sm:max-w-[calc(100vw-4rem)]"
            style={{ borderColor: 'var(--border)', ['--panel-w' as string]: `${panelWidths.refine}px` }}
          >
            <SidePanelResizer
              width={panelWidths.refine}
              onWidthChange={(w) => setPanelWidth('refine', w)}
            />
            <RefinePanel
              key={refinePanelData.instruction}
              regionKey={refinePanelData.regionKey}
              originalContent={refinePanelData.originalContent}
              selectedText={refinePanelData.selectedText}
              instruction={refinePanelData.instruction}
              onClose={() => {
                setActivePanel('none')
                setRefinePanelData(null)
              }}
              onAccept={async (regionKey, newContent) => {
                // Check if the refined content has block-level elements
                // that can't live inside a <p> wrapper.
                const hasBlockElements = /<(ul|ol|li|table|div|blockquote|h[1-6]|pre|hr|figure|section|dl|dd|dt|nav|article|aside|details|summary|fieldset|form)\b/i.test(newContent)

                if (hasBlockElements) {
                  // Upgrade the shell wrapper from <p> to <div> so block
                  // children render correctly, then reload the doc.
                  const result = await upgradeRegionToDivWrapper(document.id, regionKey)
                  if (result.ok) {
                    // Apply both the shell upgrade and the new content.
                    pushUndo()
                    setDocument((prev) => ({
                      ...prev,
                      html_content: result.newHtml,
                      regions: prev.regions.map((r) =>
                        r.region_key === regionKey ? { ...r, content: newContent } : r
                      ),
                    }))
                    // Persist the region content separately.
                    void updateRegion(document.id, regionKey, newContent, { flush: true })
                    return
                  }
                }

                // Fallback: no block elements or upgrade failed — plain update.
                applyDiscreteRegionEdit(regionKey, newContent)
              }}
            />
          </aside>
        )}

        {/* Transcription panel — DEPRECATED, hidden from UI. */}
      </div>
      {!(showPresentDialog && presentHtml) && footer}
    </div>
  )
}

/**
 * Wrapper that mounts Liveblocks cursor tracking + rendering.
 * Exists as a separate component so the hooks are never called
 * outside a RoomProvider — React hook rules forbid conditional calls.
 */
function CollaborativeCursors({ containerRef }: { containerRef: React.RefObject<HTMLElement | null> }) {
  useCursorTracking(containerRef)
  return <Cursors />
}

export function DocumentViewer({ document, reviewFooter, isShared = false }: DocumentViewerProps) {
  if (document.editor_engine === 'structured') {
    const projection = document.structured_projection
    if (!projection) {
      return (
        <DocumentViewerContent
          key={document.id}
          document={document}
          isShared={isShared}
          reviewFooter={reviewFooter}
          collaborative={false}
        />
      )
    }

    const editorEnabled =
      process.env.NEXT_PUBLIC_STRUCTURED_EDITOR_ENABLED !== 'false'
    if (!editorEnabled) {
      return (
        <Suspense fallback={<DeferredPanelLoading />}>
          <StructuredProjectionFallback
            projection={projection}
            title={document.title}
            message="Live editing is paused. Showing the latest durable copy."
          />
        </Suspense>
      )
    }

    return (
      <DocumentViewerContent
        key={document.id}
        document={document}
        isShared={isShared}
        reviewFooter={reviewFooter}
        collaborative={false}
      />
    )
  }

  // Supabase backend: no Liveblocks Room. Region sync runs over Supabase
  // Realtime (see useSupabaseRegions, selected by COLLAB_BACKEND). The
  // Liveblocks-only presence UI (live cursors / avatars) is disabled by
  // passing collaborative={false}, so none of the presence hooks — which
  // would throw outside a Room — ever mount.
  if (COLLAB_BACKEND === 'supabase') {
    return (
      <DocumentViewerContent
        key={document.id}
        document={document}
        isShared={isShared}
        reviewFooter={reviewFooter}
        collaborative={false}
      />
    )
  }

  // Liveblocks backend: wrap in a Room so useCollaborativeRegions'
  // Liveblocks storage hooks (and the presence UI) have a provider.
  // Determine whether to show collaboration UI (cursors, avatars).
  const showCollabUI =
    isShared ||
    document.visibility !== 'private' ||
    document.share_can_edit === true

  // Create initial regions map for collaborative storage
  const initialRegions = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

  return (
    <Room
      roomId={`document-${document.id}`}
      initialRegions={initialRegions}
      fallback={<LoadingFallback title={document.title} />}
    >
      <DocumentViewerContent
        key={document.id}
        document={document}
        isShared={isShared}
        reviewFooter={reviewFooter}
        collaborative={showCollabUI}
      />
    </Room>
  )
}

function safeExportName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 120)

  return cleaned || 'Untitled'
}
