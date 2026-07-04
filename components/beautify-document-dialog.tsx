'use client'

import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Check, Loader2, RotateCcw, Wand2, X, ArrowLeft } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import {
  BEAUTIFY_PROVIDERS,
  DEFAULT_BEAUTIFY_PROVIDER,
  type BeautifyProviderId,
} from '@/lib/beautify-providers'

interface BeautifyDocumentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onTransform: (
    template: BeautifyTemplateId,
    instructions: string,
    provider: BeautifyProviderId,
    precomputedHtml: string,
  ) => Promise<void>
  isTransforming: boolean
  documentId: string
}

type Phase = 'configure' | 'generating' | 'preview'

/** Visual preview thumbnails for each template — ASCII art representations
 *  that give a feel for the layout structure, like Google Slides' template
 *  picker. Each is a tiny HTML snippet rendered at miniature scale. */
const TEMPLATE_THUMBNAILS: Record<BeautifyTemplateId, { accent: string; preview: string }> = {
  auto: {
    accent: '#6b7280',
    preview: `<div style="padding:8px"><div style="width:60%;height:6px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="width:90%;height:3px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:85%;height:3px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:75%;height:3px;background:#d1d5db;border-radius:1px;margin-bottom:8px"></div><div style="display:flex;gap:4px"><div style="flex:1;height:24px;background:#f3f4f6;border-radius:3px;border:1px solid #e5e7eb"></div><div style="flex:1;height:24px;background:#f3f4f6;border-radius:3px;border:1px solid #e5e7eb"></div></div></div>`,
  },
  'google-docs': {
    accent: '#1a73e8',
    preview: `<div style="padding:10px 14px;background:#fff"><div style="width:55%;height:6px;background:#202124;border-radius:1px;margin-bottom:8px"></div><div style="width:95%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:88%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:6px"></div><div style="width:35%;height:4px;background:#202124;border-radius:1px;margin-bottom:4px"></div><div style="width:92%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:86%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:5px"></div><div style="display:flex;gap:2px;margin-bottom:3px"><div style="width:3px;height:3px;background:#202124;border-radius:50%;margin-top:1px"></div><div style="width:60%;height:2px;background:#d1d5db;border-radius:1px;margin-top:2px"></div></div><div style="display:flex;gap:2px"><div style="width:3px;height:3px;background:#202124;border-radius:50%;margin-top:1px"></div><div style="width:55%;height:2px;background:#d1d5db;border-radius:1px;margin-top:2px"></div></div></div>`,
  },
  'product-spec': {
    accent: '#0d9488',
    preview: `<div style="padding:8px"><div style="background:#f0fdfa;border-left:3px solid #0d9488;padding:4px 6px;margin-bottom:6px;border-radius:0 2px 2px 0"><div style="width:50%;height:4px;background:#0d9488;border-radius:1px;margin-bottom:3px"></div><div style="width:80%;height:2px;background:#99f6e4;border-radius:1px"></div></div><div style="display:flex;gap:3px;margin-bottom:4px"><div style="flex:1;padding:4px;border:1px solid #e5e7eb;border-radius:3px"><div style="width:60%;height:3px;background:#374151;border-radius:1px;margin-bottom:2px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px"></div></div><div style="flex:1;padding:4px;border:1px solid #e5e7eb;border-radius:3px"><div style="width:60%;height:3px;background:#374151;border-radius:1px;margin-bottom:2px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div></div>`,
  },
  'meeting-notes': {
    accent: '#65a30d',
    preview: `<div style="padding:8px"><div style="width:50%;height:5px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="display:flex;gap:4px;margin-bottom:6px"><span style="background:#dcfce7;color:#166534;font-size:5px;padding:1px 4px;border-radius:8px">Decision</span><span style="background:#fef3c7;color:#92400e;font-size:5px;padding:1px 4px;border-radius:8px">Action</span></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:80%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="border-left:2px solid #65a30d;padding-left:6px;margin-top:6px"><div style="width:70%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:2px"></div><div style="width:55%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div>`,
  },
  'executive-memo': {
    accent: '#c96442',
    preview: `<div style="padding:10px 8px"><div style="width:70%;height:7px;background:#1a1915;border-radius:1px;margin-bottom:8px;font-family:serif"></div><div style="width:40%;height:3px;background:#c96442;border-radius:1px;margin-bottom:8px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:85%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:92%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:8px"></div><div style="background:#faf5f0;border-left:3px solid #c96442;padding:4px 6px;border-radius:0 2px 2px 0"><div style="width:60%;height:3px;background:#c96442;border-radius:1px;margin-bottom:2px"></div><div style="width:80%;height:2px;background:#e8c4b0;border-radius:1px"></div></div></div>`,
  },
  'research-report': {
    accent: '#4f46e5',
    preview: `<div style="display:flex;padding:6px;gap:6px"><div style="width:28%;padding:4px;border-right:1px solid #e5e7eb"><div style="width:80%;height:3px;background:#4f46e5;border-radius:1px;margin-bottom:4px"></div><div style="width:90%;height:2px;background:#c7d2fe;border-radius:1px;margin-bottom:2px"></div><div style="width:70%;height:2px;background:#c7d2fe;border-radius:1px;margin-bottom:2px"></div><div style="width:85%;height:2px;background:#c7d2fe;border-radius:1px"></div></div><div style="flex:1;padding:4px"><div style="width:60%;height:5px;background:#374151;border-radius:1px;margin-bottom:5px"></div><div style="width:95%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:2px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:2px"></div><div style="width:88%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div>`,
  },
  'status-report': {
    accent: '#0284c7',
    preview: `<div style="padding:8px"><div style="width:50%;height:5px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="display:flex;gap:3px;margin-bottom:6px"><div style="flex:1;text-align:center;padding:3px;background:#dcfce7;border-radius:3px"><div style="width:60%;height:3px;background:#166534;border-radius:1px;margin:0 auto"></div></div><div style="flex:1;text-align:center;padding:3px;background:#fef3c7;border-radius:3px"><div style="width:60%;height:3px;background:#92400e;border-radius:1px;margin:0 auto"></div></div><div style="flex:1;text-align:center;padding:3px;background:#fee2e2;border-radius:3px"><div style="width:60%;height:3px;background:#991b1b;border-radius:1px;margin:0 auto"></div></div></div><div style="height:4px;background:#e5e7eb;border-radius:2px;margin-bottom:3px"><div style="height:4px;width:65%;background:#0284c7;border-radius:2px"></div></div></div>`,
  },
  'incident-postmortem': {
    accent: '#dc2626',
    preview: `<div style="padding:8px"><div style="background:#fef2f2;border:1px solid #fecaca;border-radius:3px;padding:4px 6px;margin-bottom:6px"><div style="width:40%;height:3px;background:#dc2626;border-radius:1px;margin-bottom:2px"></div><div style="width:70%;height:2px;background:#fca5a5;border-radius:1px"></div></div><div style="border-left:2px solid #d1d5db;padding-left:6px"><div style="display:flex;align-items:center;gap:3px;margin-bottom:4px"><div style="width:4px;height:4px;background:#dc2626;border-radius:50%"></div><div style="width:50%;height:2px;background:#d1d5db;border-radius:1px"></div></div><div style="display:flex;align-items:center;gap:3px;margin-bottom:4px"><div style="width:4px;height:4px;background:#f59e0b;border-radius:50%"></div><div style="width:60%;height:2px;background:#d1d5db;border-radius:1px"></div></div><div style="display:flex;align-items:center;gap:3px"><div style="width:4px;height:4px;background:#22c55e;border-radius:50%"></div><div style="width:45%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div></div>`,
  },
  'options-comparison': {
    accent: '#7c3aed',
    preview: `<div style="padding:8px"><div style="width:50%;height:5px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="display:flex;gap:4px"><div style="flex:1;border:1px solid #e5e7eb;border-radius:4px;padding:5px"><div style="width:60%;height:3px;background:#7c3aed;border-radius:1px;margin-bottom:4px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:2px"></div><div style="width:80%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="display:flex;align-items:center;gap:2px"><div style="width:3px;height:3px;background:#22c55e;border-radius:50%"></div><div style="width:50%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div><div style="flex:1;border:1px solid #e5e7eb;border-radius:4px;padding:5px"><div style="width:60%;height:3px;background:#7c3aed;border-radius:1px;margin-bottom:4px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:2px"></div><div style="width:85%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="display:flex;align-items:center;gap:2px"><div style="width:3px;height:3px;background:#ef4444;border-radius:50%"></div><div style="width:50%;height:2px;background:#d1d5db;border-radius:1px"></div></div></div></div></div>`,
  },
  'technical-artifact': {
    accent: '#059669',
    preview: `<div style="padding:8px"><div style="width:55%;height:5px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;padding:5px;margin-bottom:4px;font-family:monospace"><div style="width:70%;height:2px;background:#94a3b8;border-radius:1px;margin-bottom:2px"></div><div style="width:85%;height:2px;background:#94a3b8;border-radius:1px;margin-bottom:2px"></div><div style="width:60%;height:2px;background:#059669;border-radius:1px"></div></div><div style="display:flex;gap:3px"><span style="background:#dcfce7;font-size:4px;padding:1px 3px;border-radius:6px">nit</span><span style="background:#fef3c7;font-size:4px;padding:1px 3px;border-radius:6px">question</span><span style="background:#fee2e2;font-size:4px;padding:1px 3px;border-radius:6px">blocker</span></div></div>`,
  },
  'design-board': {
    accent: '#ec4899',
    preview: `<div style="padding:8px"><div style="width:45%;height:5px;background:#374151;border-radius:2px;margin-bottom:6px"></div><div style="display:flex;gap:3px;margin-bottom:6px"><div style="width:16px;height:16px;background:#ec4899;border-radius:3px"></div><div style="width:16px;height:16px;background:#8b5cf6;border-radius:3px"></div><div style="width:16px;height:16px;background:#06b6d4;border-radius:3px"></div><div style="width:16px;height:16px;background:#374151;border-radius:3px"></div><div style="width:16px;height:16px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:3px"></div></div><div style="margin-bottom:4px"><div style="font-size:7px;color:#374151;font-weight:700;margin-bottom:1px">Aa</div><div style="font-size:5px;color:#6b7280">Aa Bb Cc</div></div></div>`,
  },
  'slide-deck': {
    accent: '#1e40af',
    preview: `<div style="padding:6px"><div style="background:#1e3a5f;border-radius:3px;padding:8px 6px;margin-bottom:4px"><div style="width:60%;height:5px;background:white;border-radius:1px;margin-bottom:4px"></div><div style="width:40%;height:2px;background:rgba(255,255,255,0.5);border-radius:1px"></div></div><div style="display:flex;gap:3px"><div style="flex:1;background:#f1f5f9;border-radius:2px;padding:4px"><div style="width:70%;height:3px;background:#374151;border-radius:1px;margin-bottom:2px"></div><div style="width:90%;height:2px;background:#cbd5e1;border-radius:1px"></div></div><div style="flex:1;background:#f1f5f9;border-radius:2px;padding:4px"><div style="width:70%;height:3px;background:#374151;border-radius:1px;margin-bottom:2px"></div><div style="width:90%;height:2px;background:#cbd5e1;border-radius:1px"></div></div></div></div>`,
  },
  'one-pager': {
    accent: '#b45309',
    preview: `<div style="padding:8px"><div style="background:linear-gradient(135deg,#faf5f0,#f5ebe0);border-radius:4px;padding:8px 6px;margin-bottom:6px;text-align:center"><div style="width:50%;height:6px;background:#1a1915;border-radius:1px;margin:0 auto 4px"></div><div style="width:70%;height:2px;background:#b45309;border-radius:1px;margin:0 auto"></div></div><div style="display:flex;gap:4px"><div style="flex:1;text-align:center"><div style="width:12px;height:12px;background:#fed7aa;border-radius:50%;margin:0 auto 3px"></div><div style="width:80%;height:2px;background:#d1d5db;border-radius:1px;margin:0 auto"></div></div><div style="flex:1;text-align:center"><div style="width:12px;height:12px;background:#fed7aa;border-radius:50%;margin:0 auto 3px"></div><div style="width:80%;height:2px;background:#d1d5db;border-radius:1px;margin:0 auto"></div></div><div style="flex:1;text-align:center"><div style="width:12px;height:12px;background:#fed7aa;border-radius:50%;margin:0 auto 3px"></div><div style="width:80%;height:2px;background:#d1d5db;border-radius:1px;margin:0 auto"></div></div></div></div>`,
  },
  'readable-document': {
    accent: '#374151',
    preview: `<div style="padding:10px 12px"><div style="width:55%;height:6px;background:#1a1915;border-radius:1px;margin-bottom:8px"></div><div style="width:95%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:90%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:88%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:6px"></div><div style="width:40%;height:4px;background:#374151;border-radius:1px;margin-bottom:4px"></div><div style="width:92%;height:2px;background:#d1d5db;border-radius:1px;margin-bottom:3px"></div><div style="width:87%;height:2px;background:#d1d5db;border-radius:1px"></div></div>`,
  },
}

/** Strip a leading/trailing markdown code fence the model sometimes emits
 *  (```html … ```), so the live preview never shows raw fence text. */
function stripStreamingFence(s: string): string {
  return s
    .replace(/^﻿?\s*```(?:html)?[ \t]*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
}

export function BeautifyDocumentDialog({
  open,
  onOpenChange,
  onTransform,
  isTransforming,
  documentId,
}: BeautifyDocumentDialogProps) {
  const [template, setTemplate] = useState<BeautifyTemplateId>('auto')
  const [provider, setProvider] = useState<BeautifyProviderId>(DEFAULT_BEAUTIFY_PROVIDER)
  const [instructions, setInstructions] = useState('')
  const [phase, setPhase] = useState<Phase>('configure')
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  // Partial HTML accumulated while the model streams — drives the live
  // "constructing" preview before the finalized document is ready.
  const [streamingHtml, setStreamingHtml] = useState('')
  const [previewError, setPreviewError] = useState<string | null>(null)
  const selectedTemplate = getBeautifyTemplate(template)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  // True once the live iframe's document shell (head + styles) has been
  // written, so further updates patch the body in place instead of reloading.
  const mountedRef = useRef(false)

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort()
      abortRef.current = null
      setTemplate('auto')
      setProvider(DEFAULT_BEAUTIFY_PROVIDER)
      setInstructions('')
      setPhase('configure')
      setPreviewHtml(null)
      setStreamingHtml('')
      setPreviewError(null)
      mountedRef.current = false
    }
  }, [open])

  // Abort any in-flight stream on unmount.
  useEffect(() => () => abortRef.current?.abort(), [])

  // Drive the live preview iframe imperatively: write the document shell once
  // (so styles apply), then patch only <body> as more streams in. This avoids
  // the full-iframe reload (white flash + flicker) that re-setting srcDoc on
  // every chunk caused.
  useEffect(() => {
    if (phase !== 'generating') return
    const iframe = iframeRef.current
    if (!iframe) return
    const html = stripStreamingFence(streamingHtml)
    if (!/<body[\s>]/i.test(html)) return // head not complete yet — skeleton is showing
    const doc = iframe.contentDocument
    if (!doc) return
    if (!mountedRef.current) {
      doc.open()
      doc.write(html)
      doc.close()
      mountedRef.current = true
    } else if (doc.body) {
      const m = html.match(/<body[^>]*>([\s\S]*?)(?:<\/body\s*>|$)/i)
      if (m) doc.body.innerHTML = m[1]
    }
  }, [streamingHtml, phase])

  const handleGeneratePreview = async () => {
    setPhase('generating')
    setPreviewError(null)
    setStreamingHtml('')
    mountedRef.current = false

    const controller = new AbortController()
    abortRef.current = controller
    let raw = ''
    let lastPaint = 0

    try {
      const res = await fetch('/api/beautify/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId, template, instructions, provider }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) {
        const msg = (await res.text().catch(() => '')).trim()
        setPreviewError(msg || 'Could not generate preview.')
        setPhase('configure')
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let finalHtml: string | null = null
      let streamError: string | null = null

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let sep: number
        while ((sep = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, sep)
          buffer = buffer.slice(sep + 2)
          const lines = block.split('\n')
          const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message'
          const dataStr = lines
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('\n')
          if (!dataStr) continue
          let data: { text?: string; html?: string; error?: string }
          try {
            data = JSON.parse(dataStr)
          } catch {
            continue
          }
          if (event === 'delta' && typeof data.text === 'string') {
            raw += data.text
            // Throttle iframe re-renders — srcDoc reloads the iframe, so
            // ~4 paints/sec keeps it "alive" without flickering on every token.
            const now = Date.now()
            if (now - lastPaint > 250) {
              lastPaint = now
              setStreamingHtml(raw)
            }
          } else if (event === 'done' && typeof data.html === 'string') {
            finalHtml = data.html
          } else if (event === 'error') {
            streamError = data.error || 'Beautify failed.'
          }
        }
      }

      if (streamError) {
        setPreviewError(streamError)
        setPhase('configure')
        return
      }
      if (!finalHtml) {
        setPreviewError('The preview ended unexpectedly. Please try again.')
        setPhase('configure')
        return
      }
      setPreviewHtml(finalHtml)
      setStreamingHtml('')
      setPhase('preview')
    } catch (error) {
      // Aborts (cancel / dialog close) are intentional — stay silent.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setPreviewError(error instanceof Error ? error.message : 'Could not generate preview.')
      setPhase('configure')
    } finally {
      abortRef.current = null
    }
  }

  const handleAccept = async () => {
    // Reuse the HTML we already previewed so Apply doesn't re-run the model.
    await onTransform(template, instructions, provider, previewHtml ?? '')
  }

  const handleCancel = () => {
    abortRef.current?.abort()
    onOpenChange(false)
  }

  const handleBack = () => {
    abortRef.current?.abort()
    setPhase('configure')
    setPreviewHtml(null)
    setStreamingHtml('')
    mountedRef.current = false
  }

  const busy = phase === 'generating' || isTransforming

  // Full-screen overlay for both the live "constructing" stream and the
  // finished preview. While generating we render the partial HTML as it
  // streams in; once done we swap to the finalized, image-restored HTML.
  const isLive = phase === 'generating'
  // The model emits the <head>/<style> first; once <body> appears we have a
  // styled document worth rendering. Until then we show a skeleton.
  const streamReady = isLive && /<body[\s>]/i.test(stripStreamingFence(streamingHtml))
  if ((phase === 'preview' && previewHtml) || phase === 'generating') {
    return (
      <div className="fixed inset-0 z-[9999] flex flex-col bg-background">
        <div
          className="flex items-center justify-between border-b px-6 py-3 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-muted-foreground" style={{ borderColor: 'var(--border)' }}>
                <Loader2 className="size-3.5 animate-spin text-accent" />
                Streaming
              </span>
            ) : (
              <button
                onClick={handleBack}
                disabled={isTransforming}
                className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition-colors hover:bg-muted/60 disabled:opacity-50"
                style={{ borderColor: 'var(--border)' }}
              >
                <ArrowLeft className="size-3.5" />
                Back
              </button>
            )}
            <div>
              <h2 className="text-sm font-semibold">
                {isLive ? 'Constructing your document…' : 'Preview: Beautified Document'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {selectedTemplate.label}
                {instructions ? ' · Custom instructions applied' : ''}
                {isLive ? ' · building live' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleCancel} disabled={isTransforming}>
              Cancel
            </Button>
            <Button onClick={handleAccept} disabled={isLive || isTransforming}>
              {isTransforming ? (
                <><Loader2 className="size-4 animate-spin" /> Applying…</>
              ) : isLive ? (
                <><Loader2 className="size-4 animate-spin" /> Constructing…</>
              ) : (
                <><Check className="size-4" /> Apply to Document</>
              )}
            </Button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden bg-white">
          {isLive && !streamReady ? (
            // Skeleton placeholder while the model writes the document head /
            // styles — avoids showing raw "```html" and unstyled text.
            <div className="h-full overflow-hidden px-10 py-10">
              <div className="mx-auto max-w-2xl animate-pulse space-y-4">
                <div className="h-3 w-28 rounded bg-accent/30" />
                <div className="h-9 w-3/4 rounded bg-muted" />
                <div className="h-9 w-1/2 rounded bg-muted" />
                <div className="mt-6 h-4 w-full rounded bg-muted/70" />
                <div className="h-4 w-11/12 rounded bg-muted/70" />
                <div className="h-4 w-10/12 rounded bg-muted/70" />
                <div className="mt-6 grid grid-cols-2 gap-4">
                  <div className="h-28 rounded-xl bg-muted/60" />
                  <div className="h-28 rounded-xl bg-muted/60" />
                </div>
                <div className="mt-6 h-4 w-full rounded bg-muted/70" />
                <div className="h-4 w-9/12 rounded bg-muted/70" />
              </div>
              <p className="mt-8 text-center text-xs text-muted-foreground">Designing layout &amp; styles…</p>
            </div>
          ) : (
            <iframe
              ref={iframeRef}
              title={isLive ? 'Beautify Live Preview' : 'Beautify Preview'}
              className="w-full h-full border-0"
              // Live: written imperatively (write once, patch <body>) to avoid
              // reload flicker. Preview: the finalized full document.
              srcDoc={isLive ? undefined : (previewHtml ?? undefined)}
              sandbox="allow-same-origin allow-scripts"
            />
          )}
        </div>
      </div>
    )
  }

  // Configure phase: visual template picker + instructions
  return (
    <Dialog open={open} onOpenChange={(next: boolean) => { if (!busy) onOpenChange(next) }}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="shrink-0">
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Wand2 className="size-5" />
          </div>
          <DialogTitle>Beautify with AI</DialogTitle>
          <DialogDescription>
            Choose a template style, then preview before applying.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-5 pr-1">
          {/* Model / inference API */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground block">
              Model
            </label>
            <Select
              value={provider}
              onValueChange={(value: string) => setProvider(value as BeautifyProviderId)}
              disabled={busy}
            >
              <SelectTrigger className="w-full sm:max-w-xs">
                <SelectValue placeholder="Choose a model" />
              </SelectTrigger>
              <SelectContent>
                {BEAUTIFY_PROVIDERS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="flex flex-col items-start">
                      <span className="font-medium">{p.label}</span>
                      <span className="text-xs text-muted-foreground">{p.description}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Template grid — visual preview cards */}
          <div>
            <label className="text-sm font-medium text-foreground mb-3 block">
              Template
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {BEAUTIFY_TEMPLATES.map((t) => {
                const thumb = TEMPLATE_THUMBNAILS[t.id]
                const isSelected = template === t.id
                return (
                  <button
                    key={t.id}
                    onClick={() => setTemplate(t.id)}
                    disabled={busy}
                    className={`group relative rounded-xl border-2 transition-all text-left overflow-hidden ${
                      isSelected
                        ? 'border-accent ring-2 ring-citron-signal/20 shadow-md'
                        : 'border-border hover:border-foreground/20 hover:shadow-sm'
                    }`}
                  >
                    {/* Visual thumbnail */}
                    <div
                      className="h-24 bg-white overflow-hidden"
                      dangerouslySetInnerHTML={{ __html: thumb.preview }}
                    />
                    {/* Accent bar */}
                    <div
                      className="h-0.5"
                      style={{ background: isSelected ? thumb.accent : 'var(--border)' }}
                    />
                    {/* Label */}
                    <div className="px-2.5 py-2">
                      <p className={`text-xs font-medium truncate ${
                        isSelected ? 'text-accent' : 'text-foreground'
                      }`}>
                        {t.label}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                        {t.description}
                      </p>
                    </div>
                    {/* Selected check */}
                    {isSelected && (
                      <div className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-accent-foreground">
                        <Check className="size-3" />
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Extra instructions */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              Extra instructions
            </label>
            <Textarea
              value={instructions}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setInstructions(event.target.value)}
              disabled={busy}
              rows={2}
              placeholder="Optional: make it feel like a board memo, use a quieter palette…"
            />
          </div>

          {previewError && (
            <p className="text-sm text-destructive">{previewError}</p>
          )}

          {/* Rollback info */}
          <div className="flex gap-3 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
            <RotateCcw className="mt-0.5 size-4 shrink-0 text-accent" />
            <p>
              You&apos;ll preview the result before applying. The current document
              is saved to Version History first, so you can always roll back.
            </p>
          </div>
        </div>

        <DialogFooter className="shrink-0 pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={handleGeneratePreview} disabled={busy}>
            {phase === 'generating' ? (
              <><Loader2 className="size-4 animate-spin" /> Generating preview…</>
            ) : (
              <><Wand2 className="size-4" /> Generate Preview</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
