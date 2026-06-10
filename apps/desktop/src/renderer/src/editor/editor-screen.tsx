import { useCallback, useEffect, useState } from 'react'
import { ShadowDomViewer } from '@html-docs/editor/viewer/shadow-dom-viewer'
import { BlockControls } from '@html-docs/editor/viewer/block-controls'
import { useBlockHover } from '@html-docs/editor/viewer/use-block-hover'
import { useBlockKeymap } from '@html-docs/editor/blocks/use-block-keymap'
import { useSlashTrigger } from '@html-docs/editor/blocks/use-slash-trigger'
import { SlashCommandMenu } from '@html-docs/editor/blocks/slash-command-menu'
import { BlockMenu } from '@html-docs/editor/blocks/block-menu'
import type { BlockType } from '@html-docs/editor/blocks/block-types'
import { History } from 'lucide-react'
import { useEditorController } from './use-editor-controller'
import { VersionPanel } from './version-panel'

export function EditorScreen({ docId }: { docId: string }) {
  const ctl = useEditorController(docId)
  const { doc, error } = ctl
  const [shadowRootState, setShadowRootState] = useState<ShadowRoot | null>(null)
  const [blockMenu, setBlockMenu] = useState<{
    regionKey: string
    anchorRect: { top: number; left: number; width: number; height: number }
  } | null>(null)
  const [showVersions, setShowVersions] = useState(false)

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
          onBlur={(e) => {
            const next = e.target.value.trim()
            if (next && next !== doc.title) void window.htmldocs.vault.updateTitle(docId, next)
          }}
        />
        <span className="truncate text-xs text-muted-foreground">{doc.relPath}</span>
        <button
          title="Version history"
          onClick={() => setShowVersions((v) => !v)}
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
            onPasteImage={(regionKey, file) => {
              void insertImage(docId, regionKey, file, ctl)
              return true
            }}
            onDropImages={(regionKey, files) => {
              for (const file of files) void insertImage(docId, regionKey, file, ctl)
            }}
            onStructuralUndo={() => ctl.undo()}
            onStructuralRedo={() => ctl.redo()}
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
              setBlockMenu({
                regionKey,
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
        </div>

        {showVersions && (
          <VersionPanel docId={docId} onClose={() => setShowVersions(false)} />
        )}
      </div>
    </div>
  )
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
