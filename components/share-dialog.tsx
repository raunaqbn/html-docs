'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAuth } from '@/lib/auth-context'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Copy,
  Check,
  Globe,
  Lock,
  Link2,
  Users,
  Trash2,
  Loader2,
  Mail,
  Pencil,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { getShareBaseUrl, getShortShareUrl, generateShareCode } from '@/lib/share-url'

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentTitle: string
}

interface Collaborator {
  id: string
  email: string
  role: 'viewer' | 'editor'
  user_id: string | null
}

type Visibility = 'private' | 'unlisted' | 'public'

export function ShareDialog({ open, onOpenChange, documentId, documentTitle }: ShareDialogProps) {
  const { user } = useAuth()
  const supabase = createClient()
  
  const [visibility, setVisibility] = useState<Visibility>('private')
  const [shareLink, setShareLink] = useState('')
  // Short, unguessable code backing the clean /s/<code> share link.
  // Stays stable once minted so links already handed out keep working.
  const [shareCode, setShareCode] = useState<string | null>(null)
  const [collaborators, setCollaborators] = useState<Collaborator[]>([])
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState<'viewer' | 'editor'>('viewer')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [inviting, setInviting] = useState(false)
  const [isOwner, setIsOwner] = useState(false)
  // When true, anyone who can VIEW the share link also gets EDIT
  // access. Only meaningful when visibility != 'private'. Toggle
  // hidden for private docs.
  const [shareCanEdit, setShareCanEdit] = useState(false)
  const [savingCanEdit, setSavingCanEdit] = useState(false)

  useEffect(() => {
    if (open && documentId) {
      loadDocumentSettings()
    }
  }, [open, documentId])

  const loadDocumentSettings = async () => {
    setLoading(true)
    
    // Load document visibility
    const { data: doc } = await supabase
      .from('documents')
      .select('visibility, share_token, owner_id, share_can_edit, share_code')
      .eq('id', documentId)
      .single()

    if (doc) {
      setVisibility(doc.visibility as Visibility)
      setIsOwner(doc.owner_id === user?.id)
      setShareCanEdit(!!doc.share_can_edit)

      // Prefer the clean short link (/s/<code>). Mint a code lazily for
      // any non-private doc that predates this feature so the owner
      // always sees the short form.
      let code: string | null = doc.share_code ?? null
      if (doc.visibility !== 'private' && !code) {
        code = generateShareCode()
        await supabase
          .from('documents')
          .update({ share_code: code })
          .eq('id', documentId)
      }
      setShareCode(code)

      if (code) {
        setShareLink(getShortShareUrl(code))
      } else if (doc.share_token) {
        setShareLink(`${getShareBaseUrl()}/d/${documentId}?token=${doc.share_token}`)
      } else {
        setShareLink(`${getShareBaseUrl()}/d/${documentId}`)
      }
    }
    
    // Load collaborators
    const { data: collabs } = await supabase
      .from('document_collaborators')
      .select('id, email, role, user_id')
      .eq('document_id', documentId)
    
    if (collabs) {
      setCollaborators(collabs as Collaborator[])
    }
    
    setLoading(false)
  }

  const handleVisibilityChange = async (newVisibility: Visibility) => {
    setVisibility(newVisibility)

    // Keep generating share_token so the legacy /d/<id>?token=... links
    // (already handed out) keep resolving.
    let shareToken = null
    if (newVisibility === 'unlisted') {
      shareToken = crypto.randomUUID().slice(0, 8)
    }

    // Mint a short code the first time the doc becomes non-private and
    // reuse it forever after — short links already shared stay valid.
    let code = shareCode
    if (newVisibility !== 'private' && !code) {
      code = generateShareCode()
      setShareCode(code)
    }

    const update: {
      visibility: Visibility
      share_token: string | null
      share_code?: string
    } = { visibility: newVisibility, share_token: shareToken }
    if (code && code !== shareCode) {
      update.share_code = code
    }

    await supabase.from('documents').update(update).eq('id', documentId)

    if (newVisibility !== 'private' && code) {
      setShareLink(getShortShareUrl(code))
    } else if (shareToken) {
      setShareLink(`${getShareBaseUrl()}/d/${documentId}?token=${shareToken}`)
    } else {
      setShareLink(`${getShareBaseUrl()}/d/${documentId}`)
    }
  }

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleToggleShareCanEdit = async (next: boolean) => {
    // Optimistic flip — toggle responds instantly even though the
    // server roundtrip takes a beat. On failure, revert + log.
    setShareCanEdit(next)
    setSavingCanEdit(true)
    const { error } = await supabase
      .from('documents')
      .update({ share_can_edit: next, updated_at: new Date().toISOString() })
      .eq('id', documentId)
    setSavingCanEdit(false)
    if (error) {
      console.error('[share-dialog] update share_can_edit failed:', error)
      setShareCanEdit(!next)
    }
  }

  const handleInvite = async () => {
    if (!newEmail.trim()) return
    
    setInviting(true)
    
    // Check if email is already a collaborator
    const existing = collaborators.find(c => c.email === newEmail.trim())
    if (existing) {
      setInviting(false)
      return
    }
    
    // Add collaborator
    const { data, error } = await supabase
      .from('document_collaborators')
      .insert({
        document_id: documentId,
        email: newEmail.trim(),
        role: newRole,
        invited_by: user?.id,
      })
      .select()
      .single()
    
    if (!error && data) {
      setCollaborators([...collaborators, data as Collaborator])
      setNewEmail('')
    }
    
    setInviting(false)
  }

  const handleRemoveCollaborator = async (collaboratorId: string) => {
    await supabase
      .from('document_collaborators')
      .delete()
      .eq('id', collaboratorId)
    
    setCollaborators(collaborators.filter(c => c.id !== collaboratorId))
  }

  const handleRoleChange = async (collaboratorId: string, role: 'viewer' | 'editor') => {
    await supabase
      .from('document_collaborators')
      .update({ role })
      .eq('id', collaboratorId)
    
    setCollaborators(collaborators.map(c => 
      c.id === collaboratorId ? { ...c, role } : c
    ))
  }

  const visibilityOptions = [
    { value: 'private', label: 'Private', icon: Lock, description: 'Only you and collaborators' },
    { value: 'unlisted', label: 'Anyone with link', icon: Link2, description: 'Anyone with the link can view' },
    { value: 'public', label: 'Public', icon: Globe, description: 'Anyone can find and view' },
  ]

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Share &quot;{documentTitle}&quot;
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Visibility */}
          {isOwner && (
            <div className="space-y-3">
              <Label>General access</Label>
              <div className="space-y-2">
                {visibilityOptions.map((option) => (
                  <button
                    key={option.value}
                    onClick={() => handleVisibilityChange(option.value as Visibility)}
                    className={cn(
                      "w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors",
                      visibility === option.value 
                        ? "border-primary bg-primary/5" 
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <div className={cn(
                      "p-2 rounded-full",
                      visibility === option.value ? "bg-primary/10" : "bg-muted"
                    )}>
                      <option.icon className={cn(
                        "h-4 w-4",
                        visibility === option.value ? "text-primary" : "text-muted-foreground"
                      )} />
                    </div>
                    <div className="flex-1">
                      <div className="font-medium text-sm">{option.label}</div>
                      <div className="text-xs text-muted-foreground">{option.description}</div>
                    </div>
                    {visibility === option.value && (
                      <Check className="h-4 w-4 text-primary" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Share link */}
          {visibility !== 'private' && (
            <div className="space-y-2">
              <Label>Share link</Label>
              <div className="flex gap-2">
                <Input
                  value={shareLink}
                  readOnly
                  className="flex-1 text-sm bg-muted"
                />
                <Button
                  variant="outline"
                  onClick={handleCopyLink}
                  className="shrink-0"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-green-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>

              {/* Anyone-with-link can edit. Owner-only control.
                  Only meaningful when visibility != private (already
                  gated by the outer conditional). */}
              {isOwner && (
                <button
                  onClick={() => handleToggleShareCanEdit(!shareCanEdit)}
                  disabled={savingCanEdit}
                  className={cn(
                    'mt-3 w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors',
                    shareCanEdit
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:bg-muted/50',
                    savingCanEdit && 'opacity-60 cursor-wait',
                  )}
                >
                  <div
                    className={cn(
                      'p-2 rounded-full',
                      shareCanEdit ? 'bg-primary/10' : 'bg-muted',
                    )}
                  >
                    <Pencil
                      className={cn(
                        'h-4 w-4',
                        shareCanEdit ? 'text-primary' : 'text-muted-foreground',
                      )}
                    />
                  </div>
                  <div className="flex-1">
                    <div className="font-medium text-sm">
                      Anyone with the link can edit
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {shareCanEdit
                        ? 'Visitors who open the link see the editor, not the read-only viewer.'
                        : 'Visitors see a read-only view. Toggle on to grant edit access.'}
                    </div>
                  </div>
                  {shareCanEdit ? (
                    <Check className="h-4 w-4 text-primary" />
                  ) : null}
                </button>
              )}
            </div>
          )}

          {/* Invite collaborators */}
          {isOwner && (
            <div className="space-y-3">
              <Label>Invite people</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Add email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="pl-9"
                    type="email"
                  />
                </div>
                <Select value={newRole} onValueChange={(v) => setNewRole(v as 'viewer' | 'editor')}>
                  <SelectTrigger className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer">Viewer</SelectItem>
                    <SelectItem value="editor">Editor</SelectItem>
                  </SelectContent>
                </Select>
                <Button onClick={handleInvite} disabled={!newEmail.trim() || inviting}>
                  {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Invite'}
                </Button>
              </div>
            </div>
          )}

          {/* Collaborators list */}
          {collaborators.length > 0 && (
            <div className="space-y-2">
              <Label>People with access</Label>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {collaborators.map((collab) => (
                  <div 
                    key={collab.id}
                    className="flex items-center gap-3 p-2 rounded-lg bg-muted/50"
                  >
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary">
                      {collab.email[0].toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{collab.email}</div>
                    </div>
                    {isOwner ? (
                      <>
                        <Select 
                          value={collab.role} 
                          onValueChange={(v) => handleRoleChange(collab.id, v as 'viewer' | 'editor')}
                        >
                          <SelectTrigger className="w-24 h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="viewer">Viewer</SelectItem>
                            <SelectItem value="editor">Editor</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-red-600"
                          onClick={() => handleRemoveCollaborator(collab.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground capitalize">{collab.role}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Not signed in message */}
          {!user && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
              <strong>Sign in to unlock sharing</strong>
              <p className="mt-1 text-amber-700">
                Create an account to share pages, invite collaborators, and sync across devices.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <a href="/auth/login">Sign in</a>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
