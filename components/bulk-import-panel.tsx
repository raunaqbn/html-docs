'use client'

import { FileCode2, Folder, Layers, Loader2, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import type {
  BulkImportFile,
  BulkImportMode,
  BulkImportProgress,
  ReadBulkFilesResult,
} from '@/lib/bulk-import'

/**
 * The multi-file branch of the import dialogs.
 *
 * Shown once a selection holds more than one importable file, in place of the
 * single-file card. The two shapes map onto structures the app already has —
 * tabs (child documents) and folders — so this only has to collect which one
 * and, for folders, the name.
 */

interface BulkImportPanelProps {
  files: BulkImportFile[]
  skipped: ReadBulkFilesResult['skipped']
  mode: BulkImportMode | null
  onModeChange: (mode: BulkImportMode) => void
  folderName: string
  onFolderNameChange: (name: string) => void
  progress: BulkImportProgress | null
  onClear: () => void
  disabled?: boolean
}

export function BulkImportPanel({
  files,
  skipped,
  mode,
  onModeChange,
  folderName,
  onFolderNameChange,
  progress,
  onClear,
  disabled,
}: BulkImportPanelProps) {
  return (
    <div className="space-y-3">
      {/* Selection summary */}
      <div className="flex items-center justify-between rounded-xl bg-muted p-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent/10">
            <FileCode2 className="size-6 text-accent" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium">{files.length} files selected</p>
            <p className="truncate text-xs text-muted-foreground">
              {files.map((file) => file.fileName).join(', ')}
            </p>
          </div>
        </div>
        {!disabled && (
          <button
            onClick={onClear}
            aria-label="Clear selected files"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-background"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        )}
      </div>

      {skipped.length > 0 && (
        <div className="rounded-lg border border-border bg-background px-3 py-2">
          <p className="text-xs font-medium text-foreground">
            {skipped.length === 1 ? '1 file was skipped' : `${skipped.length} files were skipped`}
          </p>
          <ul className="mt-1 space-y-0.5">
            {skipped.map((item) => (
              <li key={item.fileName} className="text-xs text-muted-foreground">
                <span className="text-foreground/70">{item.fileName}</span> — {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Shape chooser */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-medium text-foreground">
          How should these {files.length} files be imported?
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onModeChange('tabs')}
            className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-center transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
              mode === 'tabs'
                ? 'border-accent bg-accent/5 ring-1 ring-citron-signal'
                : 'border-border hover:border-accent/50 hover:bg-muted/50'
            }`}
          >
            <Layers className="size-5 text-accent" />
            <span className="text-xs font-medium">One document, tabbed</span>
            <span className="text-[10px] leading-tight text-muted-foreground">
              Each file becomes a tab of a single document.
            </span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onModeChange('folder')}
            className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-center transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
              mode === 'folder'
                ? 'border-accent bg-accent/5 ring-1 ring-citron-signal'
                : 'border-border hover:border-accent/50 hover:bg-muted/50'
            }`}
          >
            <Folder className="size-5 text-accent" />
            <span className="text-xs font-medium">Separate documents</span>
            <span className="text-[10px] leading-tight text-muted-foreground">
              One document per file, saved into a new folder.
            </span>
          </button>
        </div>
      </div>

      {mode === 'folder' && (
        <div className="space-y-1.5">
          <label htmlFor="bulk-folder-name" className="text-sm font-medium">
            Folder name
          </label>
          <Input
            id="bulk-folder-name"
            placeholder="Name the folder these documents go in"
            value={folderName}
            disabled={disabled}
            onChange={(event) => onFolderNameChange(event.target.value)}
            autoFocus
          />
        </div>
      )}

      {progress && (
        <div
          className="flex items-center gap-3 rounded-xl border bg-background p-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <Loader2 className="size-4 shrink-0 animate-spin text-accent" />
          <div className="min-w-0">
            <p className="text-sm text-foreground">
              Importing {Math.min(progress.completed + 1, progress.total)} of {progress.total}
              {progress.current ? ` — ${progress.current}` : ''}
            </p>
            <p className="text-xs text-muted-foreground">
              Each file is imported on its own, so large documents keep their full size budget.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
