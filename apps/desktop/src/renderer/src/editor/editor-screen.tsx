import { useCallback, useEffect, useState } from 'react'
import { ShadowDomViewer } from '@html-docs/editor/viewer/shadow-dom-viewer'
import { BlockControls } from '@html-docs/editor/viewer/block-controls'
import { useBlockHover } from '@html-docs/editor/viewer/use-block-hover'
import { useBlockKeymap } from '@html-docs/editor/blocks/use-block-keymap'
import { useSlashTrigger } from '@html-docs/editor/blocks/use-slash-trigger'
import { SlashCommandMenu } from '@html-docs/editor/blocks/slash-command-menu'
import { BlockMenu } from '@html-docs/editor/blocks/block-menu'
import { HtmlBlockDialog } from '@html-docs/editor/blocks/html-block-dialog'
import type { BlockType } from '@html-docs/editor/blocks/block-types'
import type { DbCommentRow } from '@html-docs/editor/model/comment-shape'
import { History, MessageSquare } from 'lucide-react'
import { useEditorController } from './use-editor-controller'
import { VersionPanel } from './version-panel'
import { CommentPanel } from './comment-panel'

export function EditorScreen({ docId }: { docId: string }) {
  const ctl = useEditorController(docId)
  const { doc, error } = ctl
  const [shadowRootState, setShadowRootState] = useState<ShadowRoot | null>(null)
  const [blockMenu, setBlockMenu] = useState<{
    regionKey: string
    isHtmlBlock: boolean
    anchorRect: { top: number; left: number; width: number; height: number }
  } | null>(null)
  const [htmlBlockDialog, setHtmlBlockDialog] = useState<
    | {
        mode: 'insert'
        regionKey: string
        regionInnerHtml: string
        regionIsBlank: boolean
      }
    | { mode: 'edit'; regionKey: string; initialHtml: string }
    | null
  >(null)
  const [showVersions, setShowVersions] = useState(false)
  const [showComments, setShowComments] = useState(false)
  const [commentRows, setCommentRows] = useState<DbCommentRow[]>([])
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null)
  const [composer, setComposer] = useState<{
    x: number
    y: number
    regionKey: string
    selectedText: string
  } | null>(null)
  const [composerText, setComposerText] = useState('')

  // Initial load + live refresh of comment rows (highlights need them even
  // while the panel is closed).
  useEffect(() => {
    void window.htmldocs.comments.list(docId).then(setCommentRows)
    return window.htmldocs.comments.onChanged((changed) => {
      if (changed === docId) void window.htmldocs.comments.list(docId).then(setCommentRows)
    })
  }, [docId])

  const commentHighlights = commentRows
    .filter((r) => !r.resolved && !r.parent_id && r.selected_text)
    .map((r) => ({
      regionKey: r.region_key ?? '',
      selectedText: r.selected_text!,
      commentId: r.id,
    }))
  const regionsWithComments = new Set(
    commentRows.filter((r) => !r.resolved && r.region_key).map((r) => r.region_key!),
  )

  const onShadowRootReady = useCallback(
    (root: ShadowRoot) => {
      ctl.onShadowRootReady(root)
      setShadowRootState(root)
    },
    [ctl],
  )

  // External / agent edits and renames arrive via the watcher.
  useEffect(() => {
    return window.htmldocs.vault.onDocChanged((e) => {
      if (e.docId === docId) ctl.setDocFromExternal(e.doc)
    })
  }, [docId, ctl])

  const hover = useBlockHover(ctl.shadowRootRef)

  // Smart Enter / Backspace / Tab inside the shadow DOM.
  useBlockKeymap({
    shadowRoot: shadowRootState,
    enabled: !!doc,
    onSplit: (regionKey, { headHtml, tailHtml }) =>
      void ctl.applyOp({ kind: 'split', regionKey, headHtml, tailHtml }, 'start'),
    onDeleteEmptyBlock: (regionKey) => void ctl.applyOp({ kind: 'delete', regionKey }),
    onExitListOnEnter: (regionKey) =>
      void ctl.applyOp({
        kind: 'convertType',
        regionKey,
        blockTypeId: 'text',
        sourceContent: '',
      }),
    onIndent: (regionKey, direction) =>
      void ctl.applyOp({ kind: 'indent', regionKey, direction }),
    onExitCodeOnEnter: (regionKey, trimmedContent) => {
      void (async () => {
        await ctl.saveRegion(regionKey, trimmedContent)
        await ctl.applyOp({ kind: 'insertEmpty', afterRegionKey: regionKey })
      })()
    },
  })

  // Slash commands.
  const { slashState, closeMenu, handleSelect } = useSlashTrigger({
    shadowRoot: shadowRootState,
    enabled: !!doc,
    onInsert: (regionKey, type: BlockType, ctx) => {
      if (type.id === 'html') {
        setHtmlBlockDialog({
          mode: 'insert',
          regionKey,
          regionInnerHtml: ctx.regionInnerHtml,
          regionIsBlank: ctx.regionIsBlank,
        })
        return
      }
      void (async () => {
        if (ctx.regionIsBlank) {
          await ctl.saveRegion(regionKey, '')
          await ctl.applyOp({
            kind: 'convertType',
            regionKey,
            blockTypeId: type.id,
            sourceContent: '',
          })
        } else {
          await ctl.applyOp({
            kind: 'commitSlashInsertAfter',
            regionKey,
            currentContent: ctx.regionInnerHtml,
            blockTypeId: type.id,
          })
        }
      })()
    },
  })

  // Cmd+Z / Cmd+Shift+Z structural undo (light-DOM level; the viewer routes
  // shadow-DOM keystrokes here through onStructuralUndo/Redo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const handled = e.shiftKey ? ctl.redo() : ctl.undo()
        if (handled) e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ctl])

  const openHtmlBlockEditor = useCallback(
    (regionKey: string) => {
      if (!doc) return
      setBlockMenu(null)
      setHtmlBlockDialog({
        mode: 'edit',
        regionKey,
        initialHtml: doc.regions[regionKey] ?? '',
      })
    },
    [doc],
  )

  const submitHtmlBlock = useCallback(
    async (blockContent: string) => {
      if (!doc || !htmlBlockDialog) {
        throw new Error('Document is not ready.')
      }

      let focusKey: string | null
      if (htmlBlockDialog.mode === 'edit') {
        focusKey = await ctl.applyOp({
          kind: 'updateHtmlBlock',
          regionKey: htmlBlockDialog.regionKey,
          blockContent,
        })
      } else if (htmlBlockDialog.regionIsBlank) {
        await ctl.saveRegion(htmlBlockDialog.regionKey, '')
        focusKey = await ctl.applyOp({
          kind: 'convertType',
          regionKey: htmlBlockDialog.regionKey,
          blockTypeId: 'html',
          sourceContent: '',
          blockContent,
        })
      } else {
        focusKey = await ctl.applyOp({
          kind: 'commitSlashInsertAfter',
          regionKey: htmlBlockDialog.regionKey,
          currentContent: htmlBlockDialog.regionInnerHtml,
          blockTypeId: 'html',
          blockContent,
        })
      }

      if (!focusKey) throw new Error('Could not save the HTML block.')
      setHtmlBlockDialog(null)
    },
    [ctl, doc, htmlBlockDialog],
  )

  if (error) {
    return <div className="p-8 text-sm text-red-600">Failed to open document: {error}</div>
  }
  if (!doc) {
    return <div className="p-8 text-sm text-muted-foreground">Opening…</div>
  }

  return (
    <div className="flex h-full flex-col">
      <header className="titlebar-drag flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 pt-2">
        <input
          className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold outline-none"
          defaultValue={doc.title}
          key={`${doc.docId}:${doc.title}`}
          autoFocus={doc.title === 'Untitled'}
          onFocus={(e) => {
            if (e.target.value === 'Untitled') e.target.select()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          onBlur={(e) => {
            const next = e.target.value.trim()
            if (next && next !== doc.title) void window.htmldocs.vault.updateTitle(docId, next)
          }}
        />
        <span className="truncate text-xs text-muted-foreground">{doc.relPath}</span>
        <button
          title="Comments"
          onClick={() => {
            setShowComments((v) => !v)
            setShowVersions(false)
          }}
          className={`relative rounded-md p-1.5 hover:bg-muted ${showComments ? 'bg-muted' : ''}`}
        >
          <MessageSquare size={15} />
          {commentHighlights.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent" />
          )}
        </button>
        <button
          title="Version history"
          onClick={() => {
            setShowVersions((v) => !v)
            setShowComments(false)
          }}
          className={`rounded-md p-1.5 hover:bg-muted ${showVersions ? 'bg-muted' : ''}`}
        >
          <History size={15} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 overflow-y-auto bg-card">
          <ShadowDomViewer
            documentId={doc.docId}
            html={doc.shellHtml}
            regions={doc.regions}
            saveRegion={ctl.saveRegion}
            onShadowRootReady={onShadowRootReady}
            isBlank={doc.isBlank}
            commentHighlights={commentHighlights}
            regionsWithComments={regionsWithComments}
            onCommentHighlightClick={(commentId) => {
              setActiveCommentId(commentId)
              setShowComments(true)
              setShowVersions(false)
            }}
            onContextMenu={({ x, y, regionKey, selectedText }) => {
              if (!selectedText.trim()) return
              setComposer({ x, y, regionKey, selectedText })
              setComposerText('')
            }}
            onPasteImage={(regionKey, file) => {
              void insertImage(docId, regionKey, file, ctl)
              return true
            }}
            onDropImages={(regionKey, files) => {
              for (const file of files) void insertImage(docId, regionKey, file, ctl)
            }}
            onStructuralUndo={() => ctl.undo()}
            onStructuralRedo={() => ctl.redo()}
            onHtmlBlockEdit={openHtmlBlockEditor}
          />

          <BlockControls
            regionKey={hover.hoveredRegion}
            bounds={hover.hoveredBounds}
            isActive={!!hover.hoveredRegion}
            onMouseEnter={hover.pinHover}
            onMouseLeave={hover.unpinHover}
            canMoveUp
            canMoveDown
            onMoveUp={(regionKey) => void ctl.applyOp({ kind: 'move', regionKey, direction: 'up' })}
            onMoveDown={(regionKey) =>
              void ctl.applyOp({ kind: 'move', regionKey, direction: 'down' })
            }
            onMenuOpen={(regionKey) => {
              const bounds = hover.hoveredBounds
              if (!bounds) return
              const regionElement = shadowRootState?.querySelector(
                `[data-editable-region="${CSS.escape(regionKey)}"]`,
              ) as HTMLElement | null
              setBlockMenu({
                regionKey,
                isHtmlBlock:
                  regionElement?.getAttribute('data-html-block') === 'true',
                anchorRect: {
                  top: bounds.top,
                  left: bounds.left + bounds.width,
                  width: 24,
                  height: 24,
                },
              })
            }}
          />

          {blockMenu && (
            <BlockMenu
              anchorRect={blockMenu.anchorRect}
              onClose={() => setBlockMenu(null)}
              canTurnInto={!blockMenu.isHtmlBlock}
              onTurnInto={(type) => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({
                  kind: 'convertType',
                  regionKey,
                  blockTypeId: type.id,
                  sourceContent: doc.regions[regionKey] ?? '',
                })
              }}
              onDuplicate={() => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({
                  kind: 'duplicate',
                  regionKey,
                  sourceContent: doc.regions[regionKey] ?? '',
                })
              }}
              onDelete={() => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({ kind: 'delete', regionKey })
              }}
              onMoveUp={() => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({ kind: 'move', regionKey, direction: 'up' })
              }}
              onMoveDown={() => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({ kind: 'move', regionKey, direction: 'down' })
              }}
              onAddBlockBelow={() => {
                const regionKey = blockMenu.regionKey
                setBlockMenu(null)
                void ctl.applyOp({ kind: 'insertEmpty', afterRegionKey: regionKey })
              }}
              onEditHtml={
                blockMenu.isHtmlBlock
                  ? () => openHtmlBlockEditor(blockMenu.regionKey)
                  : undefined
              }
            />
          )}

          {slashState && (
            <SlashCommandMenu
              caretRect={slashState.caretRect}
              query={slashState.query}
              onSelect={handleSelect}
              onClose={closeMenu}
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
              onSubmit={submitHtmlBlock}
            />
          )}

          {composer && (
            <div
              className="fixed z-50 w-72 rounded-lg border border-border bg-card p-2 shadow-lg"
              style={{
                top: Math.min(composer.y, window.innerHeight - 160),
                left: Math.min(composer.x, window.innerWidth - 300),
              }}
            >
              <div className="mb-1 truncate border-l-2 border-accent/50 pl-1.5 text-[11px] italic text-muted-foreground">
                “{composer.selectedText}”
              </div>
              <textarea
                autoFocus
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setComposer(null)
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault()
                    if (composerText.trim()) void submitComposer()
                  }
                }}
                placeholder="Add a comment…"
                className="h-16 w-full resize-none rounded-md border border-border bg-background p-2 text-xs outline-none"
              />
              <div className="mt-1 flex justify-end gap-2">
                <button
                  className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                  onClick={() => setComposer(null)}
                >
                  Cancel
                </button>
                <button
                  className="rounded bg-accent px-2 py-1 text-xs font-medium text-accent-foreground disabled:opacity-50"
                  disabled={!composerText.trim()}
                  onClick={() => void submitComposer()}
                >
                  Comment
                </button>
              </div>
            </div>
          )}
        </div>

        {showVersions && (
          <VersionPanel docId={docId} onClose={() => setShowVersions(false)} />
        )}
        {showComments && (
          <CommentPanel
            docId={docId}
            activeCommentId={activeCommentId}
            onActivate={setActiveCommentId}
            onClose={() => setShowComments(false)}
            onRowsChanged={setCommentRows}
          />
        )}
      </div>
    </div>
  )

  async function submitComposer() {
    if (!composer) return
    await window.htmldocs.comments.create(docId, {
      regionKey: composer.regionKey,
      content: composerText.trim(),
      selectedText: composer.selectedText,
    })
    setComposer(null)
    setShowComments(true)
  }
}

async function insertImage(
  docId: string,
  regionKey: string,
  file: File,
  ctl: ReturnType<typeof useEditorController>,
) {
  const bytes = await file.arrayBuffer()
  const ext = (file.name.split('.').pop() || file.type.split('/').pop() || 'png').toLowerCase()
  const src = await window.htmldocs.vault.saveImage(docId, bytes, ext)
  await ctl.applyOp({ kind: 'insertBlockAfter', afterRegionKey: regionKey, blockTypeId: 'image', mediaUrl: src })
}
