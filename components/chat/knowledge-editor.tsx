'use client'

/**
 * Knowledge editor for the Docsmith chat panel.
 *
 * Two tabs:
 *   • Document — per-doc persistent instructions
 *   • Account — global writing rules across all docs
 *
 * Floats as a popover from the chat header. Minimal: textarea + save.
 */

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Loader2,
  Save,
  Globe,
  FileText,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  getDocumentKnowledge,
  saveDocumentKnowledge,
  getAccountKnowledge,
  saveAccountKnowledge,
} from '@/lib/actions/knowledge'

type Tab = 'document' | 'account'

interface KnowledgeEditorProps {
  documentId: string
  onClose: () => void
}

export function KnowledgeEditor({ documentId, onClose }: KnowledgeEditorProps) {
  const [tab, setTab] = useState<Tab>('document')
  const [docKnowledge, setDocKnowledge] = useState('')
  const [accountKnowledge, setAccountKnowledge] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [docDirty, setDocDirty] = useState(false)
  const [accountDirty, setAccountDirty] = useState(false)

  // Load both on mount
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [doc, account] = await Promise.all([
        getDocumentKnowledge(documentId),
        getAccountKnowledge(),
      ])
      if (cancelled) return
      setDocKnowledge(doc)
      setAccountKnowledge(account)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [documentId])

  const handleSave = useCallback(async () => {
    setSaving(true)
    try {
      if (tab === 'document' && docDirty) {
        const result = await saveDocumentKnowledge(documentId, docKnowledge)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        setDocDirty(false)
        toast.success('Document instructions saved.')
      } else if (tab === 'account' && accountDirty) {
        const result = await saveAccountKnowledge(accountKnowledge)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        setAccountDirty(false)
        toast.success('Global rules saved.')
      }
    } finally {
      setSaving(false)
    }
  }, [tab, docKnowledge, accountKnowledge, docDirty, accountDirty, documentId])

  const isDirty = tab === 'document' ? docDirty : accountDirty

  return (
    <div className="flex flex-col border-b border-border bg-card">
      {/* Tab bar */}
      <div className="flex items-center gap-0.5 px-3 pt-2">
        <button
          onClick={() => setTab('document')}
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer',
            tab === 'document'
              ? 'bg-accent-soft text-accent font-medium'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted',
          )}
        >
          <FileText className="size-3" />
          This doc
        </button>
        <button
          onClick={() => setTab('account')}
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer',
            tab === 'account'
              ? 'bg-accent-soft text-accent font-medium'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted',
          )}
        >
          <Globe className="size-3" />
          All docs
        </button>
        <div className="flex-1" />
        <button
          onClick={onClose}
          className="text-xs text-muted-foreground hover:text-foreground px-1.5 py-1 cursor-pointer"
        >
          Done
        </button>
      </div>

      {/* Editor */}
      <div className="px-3 pb-3 pt-2">
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        ) : tab === 'document' ? (
          <>
            <p className="text-[11px] text-muted-foreground mb-1.5">
              Instructions Docsmith follows when working on this document.
            </p>
            <textarea
              value={docKnowledge}
              onChange={(e) => {
                setDocKnowledge(e.target.value)
                setDocDirty(true)
              }}
              placeholder="e.g. Always write in AP style. Use formal tone. This doc is a technical spec for engineers."
              rows={3}
              className="w-full text-xs border border-border rounded-md px-2.5 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-citron-signal/20 focus:border-accent bg-background"
            />
          </>
        ) : (
          <>
            <p className="text-[11px] text-muted-foreground mb-1.5">
              Global writing rules Docsmith follows on every document.
            </p>
            <textarea
              value={accountKnowledge}
              onChange={(e) => {
                setAccountKnowledge(e.target.value)
                setAccountDirty(true)
              }}
              placeholder="e.g. Prefer active voice. Keep sentences under 25 words. Use Oxford commas."
              rows={3}
              className="w-full text-xs border border-border rounded-md px-2.5 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-citron-signal/20 focus:border-accent bg-background"
            />
          </>
        )}
        {isDirty && (
          <div className="flex justify-end mt-2">
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="h-7 px-3 gap-1.5 bg-accent text-accent-foreground hover:bg-accent-deep text-xs"
            >
              {saving ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Save className="size-3" />
              )}
              Save
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
