'use client'

import { useState, useEffect, useCallback } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { History, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  type DocumentVersion,
} from '@/lib/actions/versions'

interface VersionPanelProps {
  documentId: string
  onClose: () => void
  onRestore?: () => void
}

export function VersionPanel({ documentId, onClose, onRestore }: VersionPanelProps) {
  const [versions, setVersions] = useState<DocumentVersion[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)

  const fetchVersions = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentVersions(documentId)
    setVersions(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    fetchVersions()
  }, [fetchVersions])

  const handleCreateVersion = async () => {
    setIsCreating(true)
    await createVersion(documentId)
    await fetchVersions()
    setIsCreating(false)
  }

  const handleRestore = async (versionId: string) => {
    await restoreVersion(documentId, versionId)
    await fetchVersions()
    onRestore?.()
  }

  const handleDelete = async (versionId: string) => {
    await deleteVersion(documentId, versionId)
    await fetchVersions()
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

      <div className="border-b p-4">
        <Button
          onClick={handleCreateVersion}
          disabled={isCreating}
          className="w-full"
        >
          <Save className="size-4" />
          {isCreating ? 'Saving...' : 'Save Current Version'}
        </Button>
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
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium">
                      Version {version.version_number}
                      {index === 0 && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          (Latest)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(version.created_at), {
                        addSuffix: true,
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    {index !== 0 && (
                      <>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon-sm">
                              <RotateCcw className="size-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Restore Version?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will restore the document to Version {version.version_number}.
                                A new version will be created with the current state before restoring.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => handleRestore(version.id)}
                              >
                                Restore
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>

                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete Version?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Are you sure you want to delete Version {version.version_number}?
                                This action cannot be undone.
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
                      </>
                    )}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  <span>By {version.created_by_name}</span>
                  <span className="mx-1.5">·</span>
                  <span>{version.snapshot.regions.length} regions</span>
                </div>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
