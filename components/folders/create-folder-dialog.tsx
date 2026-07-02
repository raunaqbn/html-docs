'use client'

import { useState } from 'react'
import { FolderPlus, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { createFolder } from '@/lib/actions/folders'
import { toast } from 'sonner'

/** New-folder dialog. Creates under `parentFolderId` (null = root). */
export function CreateFolderDialog({
  open,
  onOpenChange,
  parentFolderId = null,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  parentFolderId?: string | null
  onCreated?: () => void
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const title = name.trim()
    if (!title || busy) return
    setBusy(true)
    try {
      const folder = await createFolder(title, parentFolderId)
      if (!folder) {
        toast.error('Could not create folder')
        return
      }
      setName('')
      onOpenChange(false)
      onCreated?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="size-5 text-accent" />
            New folder
          </DialogTitle>
        </DialogHeader>
        <Input
          autoFocus
          placeholder="Folder name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit()
          }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!name.trim() || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : 'Create'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
