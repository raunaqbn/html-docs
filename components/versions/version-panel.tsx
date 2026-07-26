'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { History, RotateCcw, Save, Trash2, X, Pencil, Check, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  getDocumentVersions,
  createVersion,
  restoreVersion,
  deleteVersion,
  renameVersion,
  type DocumentVersion,
} from '@/lib/actions/versions'

interface VersionPanelProps {
  documentId: string
  refreshKey?: number
  onClose: () => void
  onRestore?: () => void
}

export function VersionPanel({
  documentId,
  refreshKey = 0,
  onClose,
  onRestore,
}: VersionPanelProps) {
  const [versions, setVersions] = useState<DocumentVersion[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)
  // The inline "Name current version" input — null when collapsed.
  const [newName, setNewName] = useState<string | null>(null)
  // Which row is being renamed, and its draft text.
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const fetchVersions = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentVersions(documentId)
    setVersions(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    void fetchVersions()
  }, [fetchVersions, refreshKey])

  // Save a version — unnamed when called from "Save Current Version",
  // named when the inline name input is submitted.
  const handleCreateVersion = async (name?: string) => {
    try {
      setIsCreating(true)
      const version = await createVersion(documentId, name)
      if (!version) {
        toast.error("Couldn't save version")
        return
      }
      setNewName(null)
      await fetchVersions()
      toast.success(
        name?.trim()
          ? `Saved "${name.trim()}"`
          : `Saved Version ${version.version_number}`,
      )
    } finally {
      setIsCreating(false)
    }
  }

  const handleRestore = async (versionId: string) => {
    try {
      setIsRestoring(true)
      const ok = await restoreVersion(documentId, versionId)
      if (!ok) {
        toast.error("Couldn't restore version")
        return
      }
      await fetchVersions()
      toast.success('Version restored')
      onRestore?.()
    } finally {
      setIsRestoring(false)
    }
  }

  const handleDelete = async (versionId: string) => {
    const ok = await deleteVersion(documentId, versionId)
    if (!ok) {
      toast.error("Couldn't delete version")
      return
    }
    await fetchVersions()
    toast.success('Version deleted')
  }

  const handleRename = async (versionId: string, name: string) => {
    setRenamingId(null)
    const ok = await renameVersion(documentId, versionId, name)
    if (!ok) {
      toast.error("Couldn't rename version")
      return
    }
    await fetchVersions()
    toast.success(name.trim() ? 'Version renamed' : 'Version name cleared')
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <History className="size-5" />
          <h2 className="font-semibold">Version History</h2>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="space-y-2 border-b p-4">
        <p className="pb-1 text-xs leading-relaxed text-muted-foreground">
          Docsmith saves a restorable recovery point before every AI edit.
        </p>
        <Button
          onClick={() => handleCreateVersion()}
          disabled={isCreating}
          className="w-full"
        >
          <Save className="size-4" />
          {isCreating ? 'Saving...' : 'Save Current Version'}
        </Button>

        {newName === null ? (
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground"
            onClick={() => setNewName('')}
            disabled={isCreating}
          >
            <Tag className="size-4" />
            Name current version
          </Button>
        ) : (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (newName.trim()) handleCreateVersion(newName)
            }}
          >
            <Input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setNewName(null)
              }}
              placeholder="Version name"
              className="h-8 text-sm"
              disabled={isCreating}
            />
            <Button
              type="submit"
              size="icon-sm"
              disabled={isCreating || !newName.trim()}
            >
              <Check className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setNewName(null)}
              disabled={isCreating}
            >
              <X className="size-4" />
            </Button>
          </form>
        )}
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-2 p-4">
          {isLoading ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              Loading versions...
            </p>
          ) : versions.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              No versions saved yet. Save your first version to start tracking changes.
            </p>
          ) : (
            versions.map((version, index) => (
              <div
                key={version.id}
                className="group rounded-lg border bg-card p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  {renamingId === version.id ? (
                    <form
                      className="flex flex-1 items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        handleRename(version.id, renameDraft)
                      }}
                    >
                      <Input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setRenamingId(null)
                        }}
                        placeholder="Version name (empty to clear)"
                        className="h-8 text-sm"
                      />
                      <Button type="submit" size="icon-sm">
                        <Check className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setRenamingId(null)}
                      >
                        <X className="size-4" />
                      </Button>
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0">
                        {version.name ? (
                          <p className="text-sm font-semibold truncate">
                            {version.name}
                            {index === 0 && (
                              <span className="ml-2 text-xs font-normal text-muted-foreground">
                                (Newest saved)
                              </span>
                            )}
                          </p>
                        ) : (
                          <p className="text-sm font-medium">
                            Version {version.version_number}
                            {index === 0 && (
                              <span className="ml-2 text-xs font-normal text-muted-foreground">
                                (Newest saved)
                              </span>
                            )}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(version.created_at), {
                            addSuffix: true,
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Rename version"
                          onClick={() => {
                            setRenamingId(version.id)
                            setRenameDraft(version.name ?? '')
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon-sm" title="Restore version">
                              <RotateCcw className="size-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Restore Version?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will restore the document to{' '}
                                {version.name
                                  ? `"${version.name}"`
                                  : `Version ${version.version_number}`}
                                . A recovery copy of the current state will be
                                saved first.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                disabled={isRestoring}
                                onClick={() => handleRestore(version.id)}
                              >
                                {isRestoring ? 'Restoring...' : 'Restore'}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>

                        {index !== 0 && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-destructive"
                                title="Delete version"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete Version?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Are you sure you want to delete{' '}
                                  {version.name
                                    ? `"${version.name}"`
                                    : `Version ${version.version_number}`}
                                  ? This action cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDelete(version.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  <span>By {version.created_by_name}</span>
                  <span className="mx-1.5">·</span>
                  <span>
                    {version.snapshot.editor_engine === 'structured'
                      ? `${version.snapshot.content.content?.length ?? 0} blocks`
                      : `${version.snapshot.regions.length} regions`}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
