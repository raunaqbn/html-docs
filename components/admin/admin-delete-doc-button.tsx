'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { deleteDocumentCompletely } from '@/lib/actions/documents'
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

interface AdminDeleteDocButtonProps {
  documentId: string
  title: string | null
}

/**
 * Admin-only "Delete" action for a row in the All Documents table.
 * Confirms, then permanently purges the document and every row tied to
 * it via `deleteDocumentCompletely`, and refreshes the admin page.
 */
export function AdminDeleteDocButton({
  documentId,
  title,
}: AdminDeleteDocButtonProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setDeleting(true)
    try {
      const result = await deleteDocumentCompletely(documentId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success('Document permanently deleted.')
      setOpen(false)
      router.refresh()
    } catch {
      toast.error('Could not delete the document.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-xs text-destructive hover:underline"
      >
        Delete
      </button>
      <AlertDialog open={open} onOpenChange={(next) => !deleting && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes{' '}
              <span className="font-medium text-foreground">
                {title || 'Untitled'}
              </span>{' '}
              and everything tied to it — editable regions, comments,
              suggestions, version history, collaborators, Docsmith chat,
              and uploaded images. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Keep the dialog open while the purge runs so the
                // spinner is visible; close it ourselves on success.
                e.preventDefault()
                handleDelete()
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                'Delete permanently'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
