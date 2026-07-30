'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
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
  ShieldCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ShareSocial } from '@/components/share-social'
import { getShareBaseUrl, getShortShareUrl } from '@/lib/share-url'
import {
  getDocumentShareSettings,
  updateDocumentSharing,
  type DocumentShareSettings,
} from '@/lib/actions/document-sharing'
import {
  getCollaborators,
  addCollaborator,
  removeCollaborator as removeCollaboratorAction,
  updateCollaboratorRole as updateCollaboratorRoleAction,
  getKnownPeople,
  type KnownPerson,
} from '@/lib/actions/collaborators'

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentTitle: string
}

interface Collaborator {
  id: string
  email: string
  role: 'viewer' | 'commenter' | 'editor'
  user_id: string | null
}

type Visibility = 'private' | 'unlisted' | 'public'

export function ShareDialog({ open, onOpenChange, documentId, documentTitle }: ShareDialogProps) {
  const { user } = useAuth()
  
  const [visibility, setVisibility] = useState<Visibility>('private')
  const [shareLink, setShareLink] = useState('')
  const [collaborators, setCollaborators] = useState<Collaborator[]>([])
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState<'viewer' | 'commenter' | 'editor'>('viewer')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [canManage, setCanManage] = useState(false)
  // When true, anyone who can VIEW the share link also gets EDIT
  // access. Only meaningful when visibility != 'private'. Toggle
  // hidden for private docs.
  const [shareCanEdit, setShareCanEdit] = useState(false)
  // People the owner has shared with before, for one-click invites.
  const [knownPeople, setKnownPeople] = useState<KnownPerson[]>([])
  const [savingCanEdit, setSavingCanEdit] = useState(false)
  const [workspacePolicy, setWorkspacePolicy] =
    useState<DocumentShareSettings['workspacePolicy']>(null)

  const loadDocumentSettings = useCallback(async () => {
    try {
      const settings = await getDocumentShareSettings(documentId)
      setVisibility(settings.visibility)
      setCanManage(settings.canManage)
      setShareCanEdit(settings.shareCanEdit)
      setWorkspacePolicy(settings.workspacePolicy)
      if (settings.shareCode) {
        setShareLink(getShortShareUrl(settings.shareCode))
      } else if (settings.shareToken) {
        setShareLink(
          `${getShareBaseUrl()}/d/${documentId}?token=${settings.shareToken}`,
        )
      } else {
        setShareLink(`${getShareBaseUrl()}/d/${documentId}`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load sharing')
      setLoading(false)
      return
    }
    
    // Load collaborators via server action (bypasses RLS)
    try {
      const collabs = await getCollaborators(documentId)
      setCollaborators(collabs as Collaborator[])
    } catch (e) {
      console.error('[share-dialog] getCollaborators failed:', e)
    }

    // Sharing-history suggestions (owner only; harmless if it fails).
    getKnownPeople()
      .then(setKnownPeople)
      .catch(() => setKnownPeople([]))
    
    setLoading(false)
  }, [documentId])

  useEffect(() => {
    if (!open || !documentId) return
    const timer = window.setTimeout(() => void loadDocumentSettings(), 0)
    return () => window.clearTimeout(timer)
  }, [open, documentId, loadDocumentSettings])

  const handleVisibilityChange = async (newVisibility: Visibility) => {
    try {
      const settings = await updateDocumentSharing(documentId, {
        visibility: newVisibility,
        shareCanEdit,
      })
      setVisibility(settings.visibility)
      setShareCanEdit(settings.shareCanEdit)
      if (settings.shareCode && newVisibility !== 'private') {
        setShareLink(getShortShareUrl(settings.shareCode))
      } else if (settings.shareToken) {
        setShareLink(
          `${getShareBaseUrl()}/d/${documentId}?token=${settings.shareToken}`,
        )
      } else {
        setShareLink(`${getShareBaseUrl()}/d/${documentId}`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update sharing')
    }
  }

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      visibility === 'private' ? `${getShareBaseUrl()}/d/${documentId}` : shareLink,
    )
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleToggleShareCanEdit = async (next: boolean) => {
    // Optimistic flip — toggle responds instantly even though the
    // server roundtrip takes a beat. On failure, revert + log.
    setShareCanEdit(next)
    setSavingCanEdit(true)
    try {
      const settings = await updateDocumentSharing(documentId, {
        visibility,
        shareCanEdit: next,
      })
      setShareCanEdit(settings.shareCanEdit)
    } catch (error) {
      setShareCanEdit(!next)
      toast.error(error instanceof Error ? error.message : 'Could not update link access')
    } finally {
      setSavingCanEdit(false)
    }
  }

  const handleInvite = async () => {
    if (!newEmail.trim()) return
    
    setInviting(true)
    setInviteError('')
    
    // Check if email is already a collaborator (local fast check)
    const existing = collaborators.find(c => c.email === newEmail.trim())
    if (existing) {
      setInviteError('This email is already a collaborator.')
      setInviting(false)
      return
    }
    
    // Add collaborator via server action (bypasses RLS)
    const result = await addCollaborator(documentId, newEmail.trim(), newRole)
    
    if (result.ok) {
      setCollaborators([...collaborators, result.collaborator as Collaborator])
      setNewEmail('')
    } else {
      setInviteError(result.error)
    }
    
    setInviting(false)
  }

  const handleRemoveCollaborator = async (collaboratorId: string) => {
    const result = await removeCollaboratorAction(documentId, collaboratorId)
    if (result.ok) {
      setCollaborators(collaborators.filter(c => c.id !== collaboratorId))
    }
  }

  const handleRoleChange = async (collaboratorId: string, role: 'viewer' | 'commenter' | 'editor') => {
    const result = await updateCollaboratorRoleAction(documentId, collaboratorId, role)
    if (result.ok) {
      setCollaborators(collaborators.map(c => 
        c.id === collaboratorId ? { ...c, role } : c
      ))
    }
  }

  const visibilityOptions = [
    { value: 'private', label: 'Private', icon: Lock, description: 'Only you and collaborators' },
    { value: 'unlisted', label: 'Anyone with link', icon: Link2, description: 'Anyone with the link can view' },
    { value: 'public', label: 'Public', icon: Globe, description: 'Anyone can find and view' },
  ]
  const linksBlocked =
    workspacePolicy?.publicLinks === 'blocked' ||
    workspacePolicy?.externalSharing === 'blocked' ||
    (workspacePolicy?.publicLinks === 'admins_only' &&
      !workspacePolicy.canApproveSharing)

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
          {workspacePolicy && (
            <div className="flex gap-3 rounded-xl bg-accent-soft px-4 py-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-sm font-medium">Workspace policy is active</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {workspacePolicy.externalSharing === 'blocked'
                    ? 'Sharing outside the company is blocked.'
                    : workspacePolicy.externalSharing === 'verified_domains'
                      ? 'People must use an email on a verified company domain.'
                      : workspacePolicy.externalSharing === 'admins_only'
                        ? workspacePolicy.canApproveSharing
                          ? 'You can approve named external collaborators as a workspace admin.'
                          : 'A workspace admin must approve named external collaborators.'
                      : 'External collaborators are allowed.'}{' '}
                  {linksBlocked
                    ? 'Public and anyone-with-link access are disabled.'
                    : 'Link sharing is available.'}
                </p>
              </div>
            </div>
          )}

          {/* Visibility */}
          {canManage && (
            <div className="space-y-3">
              <Label>General access</Label>
              <div className="space-y-2">
                {visibilityOptions.map((option) => (
                  <button
                    key={option.value}
                    onClick={() => handleVisibilityChange(option.value as Visibility)}
                    disabled={option.value !== 'private' && linksBlocked}
                    className={cn(
                      "w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors",
                      visibility === option.value 
                        ? "border-primary bg-primary/5" 
                        : "border-border hover:bg-muted/50",
                      option.value !== 'private' && linksBlocked && 'cursor-not-allowed opacity-50'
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

          {/* Share link — always available. For private docs it's the
              collaborators-only URL (invitees sign in; access is checked
              server-side), so owners can still copy-paste something. */}
          {(
            <div className="space-y-2">
              <div className="flex items-center gap-2 mb-1">
                <Link2 className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">
                  {visibility === 'private' ? 'Link for invited people' : 'Anyone with the link'}
                </Label>
              </div>
              {visibility === 'private' && (
                <p className="text-xs text-muted-foreground -mt-1">
                  Only people invited below can open it — they&apos;ll be asked to sign in.
                </p>
              )}
              <div className="flex gap-2">
                <Input
                  value={visibility === 'private' ? `${getShareBaseUrl()}/d/${documentId}` : shareLink}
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
              {canManage && (
                <button
                  onClick={() => handleToggleShareCanEdit(!shareCanEdit)}
                  disabled={
                    savingCanEdit ||
                    visibility === 'private' ||
                    workspacePolicy?.linkEditingAllowed === false
                  }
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
                        : workspacePolicy?.linkEditingAllowed === false
                          ? 'Your workspace requires link visitors to remain read-only.'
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


          {/* Divider between link sharing and email invitations */}
          {canManage && visibility !== 'private' && (
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">or</span>
              </div>
            </div>
          )}

          {/* Invite collaborators by email */}
          {canManage && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">Invite by email</Label>
              </div>
              <div>
                <Input
                  placeholder="Enter email address"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  type="email"
                />
                {(() => {
                  const existing = new Set(collaborators.map((c) => c.email?.toLowerCase()))
                  const q = newEmail.trim().toLowerCase()
                  const suggestions = knownPeople.filter(
                    (person) =>
                      !existing.has(person.email) &&
                      (q.length === 0 ||
                        person.email.includes(q) ||
                        (person.display_name ?? '').toLowerCase().includes(q)),
                  )
                  if (suggestions.length === 0) return null
                  return (
                    <div className="mt-2">
                      <p className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                        People you&apos;ve shared with
                      </p>
                      <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                        {suggestions.slice(0, 8).map((person) => (
                          <button
                            key={person.email}
                            type="button"
                            onClick={() => setNewEmail(person.email)}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs transition-colors hover:border-accent hover:bg-accent-soft"
                            title={person.email}
                          >
                            <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-secondary text-[9px] font-semibold text-secondary-foreground">
                              {(person.display_name ?? person.email)[0].toUpperCase()}
                            </span>
                            <span className="truncate">
                              {person.display_name ? `${person.display_name} · ${person.email}` : person.email}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })()}
              </div>
              <div className="flex gap-2">
                <Select value={newRole} onValueChange={(v) => setNewRole(v as 'viewer' | 'commenter' | 'editor')}>
                  <SelectTrigger className="w-28">
                    <SelectValue />
                  </SelectTrigger>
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
              {inviteError && (
                <p className="text-sm text-destructive">{inviteError}</p>
              )}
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
                    {canManage ? (
                      <>
                        <Select 
                          value={collab.role} 
                          onValueChange={(v) => handleRoleChange(collab.id, v as 'viewer' | 'commenter' | 'editor')}
                        >
                          <SelectTrigger className="w-24 h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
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

          {/* Social sharing buttons */}
          {visibility !== 'private' && shareLink && (
            <ShareSocial shareUrl={shareLink} documentTitle={documentTitle} />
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
