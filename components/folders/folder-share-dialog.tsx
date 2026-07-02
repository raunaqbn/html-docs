'use client'

import { useEffect, useState } from 'react'
import { Users, Lock, Link2, Globe, Check, Copy, Mail, Trash2, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  getFolderCollaborators,
  addFolderCollaborator,
  removeFolderCollaborator,
  updateFolderCollaboratorRole,
  updateFolderVisibility,
} from '@/lib/actions/folders'
import type { FolderCollaborator, FolderRole } from '@/lib/types'

type Visibility = 'private' | 'unlisted' | 'public'
type InviteRole = 'viewer' | 'commenter' | 'editor'

/**
 * Share a folder — mirrors the document share dialog. Access granted here
 * cascades to every document and subfolder inside (enforced server-side in
 * lib/access/folder-access.ts). Sharing is by visibility + email invite;
 * anyone with folder access sees its contents under "Shared with me".
 */
export function FolderShareDialog({
  open,
  onOpenChange,
  folderId,
  folderTitle,
  initialVisibility = 'private',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  folderId: string
  folderTitle: string
  initialVisibility?: Visibility
}) {
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility)
  const [collaborators, setCollaborators] = useState<FolderCollaborator[]>([])
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState<InviteRole>('viewer')
  const [inviting, setInviting] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    setVisibility(initialVisibility)
    getFolderCollaborators(folderId).then(setCollaborators)
  }, [open, folderId, initialVisibility])

  const shareLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/documents?folder=${folderId}`
      : ''

  const visibilityOptions = [
    { value: 'private', label: 'Private', description: 'Only you and people you invite.', icon: Lock },
    { value: 'unlisted', label: 'Anyone with the link', description: 'Signed-in people with the link can open it.', icon: Link2 },
    { value: 'public', label: 'Public', description: 'Anyone signed in can find and open it.', icon: Globe },
  ] as const

  const handleVisibility = async (v: Visibility) => {
    setVisibility(v)
    const ok = await updateFolderVisibility(folderId, v)
    if (!ok) toast.error('Could not change folder visibility')
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleInvite = async () => {
    const email = newEmail.trim()
    if (!email) return
    setInviting(true)
    try {
      const res = await addFolderCollaborator(folderId, email, newRole)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setCollaborators((prev) => [...prev, res.collaborator])
      setNewEmail('')
    } finally {
      setInviting(false)
    }
  }

  const handleRole = async (id: string, role: InviteRole) => {
    setCollaborators((prev) => prev.map((c) => (c.id === id ? { ...c, role } : c)))
    await updateFolderCollaboratorRole(folderId, id, role as FolderRole)
  }

  const handleRemove = async (id: string) => {
    setCollaborators((prev) => prev.filter((c) => c.id !== id))
    await removeFolderCollaborator(folderId, id)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Share &quot;{folderTitle}&quot;
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          <div className="space-y-2">
            <Label>General access</Label>
            {visibilityOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => handleVisibility(option.value)}
                className={cn(
                  'w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors',
                  visibility === option.value
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:bg-muted/50',
                )}
              >
                <div className="p-2 rounded-full bg-muted">
                  <option.icon className="h-4 w-4" />
                </div>
                <div className="flex-1">
                  <div className="font-medium text-sm">{option.label}</div>
                  <div className="text-xs text-muted-foreground">{option.description}</div>
                </div>
                {visibility === option.value && <Check className="h-4 w-4 text-primary" />}
              </button>
            ))}
          </div>

          {visibility !== 'private' && (
            <div className="space-y-2">
              <Label className="text-sm">Folder link</Label>
              <div className="flex gap-2">
                <Input value={shareLink} readOnly className="flex-1 text-sm bg-muted" />
                <Button variant="outline" onClick={handleCopy}>
                  {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Everything in this folder — documents and subfolders — is shared with the same access.
              </p>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm">Invite by email</Label>
            </div>
            <Input placeholder="Enter email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <div className="flex gap-2">
              <Select value={newRole} onValueChange={(v) => setNewRole(v as InviteRole)}>
                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="viewer">Viewer</SelectItem>
                  <SelectItem value="commenter">Commenter</SelectItem>
                  <SelectItem value="editor">Editor</SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={handleInvite} disabled={!newEmail.trim() || inviting}>
                {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Invite'}
              </Button>
            </div>
          </div>

          {collaborators.length > 0 && (
            <div className="space-y-2">
              <Label>People with access</Label>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {collaborators.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 p-2 rounded-lg bg-muted/50">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary">
                      {c.email[0]?.toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{c.email}</div>
                    </div>
                    <Select
                      value={c.role === 'admin' ? 'editor' : c.role}
                      onValueChange={(v) => handleRole(c.id, v as InviteRole)}
                    >
                      <SelectTrigger className="w-24 h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="viewer">Viewer</SelectItem>
                        <SelectItem value="commenter">Commenter</SelectItem>
                        <SelectItem value="editor">Editor</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-red-600"
                      onClick={() => handleRemove(c.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
