'use client'

import { useState, useRef, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FileText,
  Presentation,
  Upload,
  Link2,
  ClipboardPaste,
  Loader2,
  Wand2,
  ArrowRight,
  Check,
} from 'lucide-react'
import {
  getSignedPdfUploadUrl,
  convertToSlides,
} from '@/lib/actions/documents'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { useAuth } from '@/lib/auth-context'

type InputMethod = 'paste' | 'upload' | 'link'
type OutputFormat = 'slides' | 'document'

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

export function SlidesPage() {
  const { user } = useAuth()
  const router = useRouter()

  const [method, setMethod] = useState<InputMethod>('paste')
  const [output, setOutput] = useState<OutputFormat>('slides')

  const [content, setContent] = useState('')
  const [url, setUrl] = useState('')
  const [upload, setUpload] = useState<{
    storagePath: string
    fileName: string
    kind: 'pdf' | 'pptx'
  } | null>(null)

  const [uploading, setUploading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const requireAuth = useCallback(() => {
    if (!user) {
      router.push('/auth/login?redirect=/slides')
      return false
    }
    return true
  }, [user, router])

  const handleFile = useCallback(
    async (file: File) => {
      setError('')
      const isPptx = /\.pptx$/i.test(file.name) || file.type === PPTX_MIME
      const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
      if (!isPptx && !isPdf) {
        setError('Upload a .pdf or .pptx file.')
        return
      }
      if (!requireAuth()) return
      setUploading(true)
      try {
        const signed = await getSignedPdfUploadUrl(file.name)
        if (!signed.ok) throw new Error(signed.error)
        const put = await fetch(signed.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': isPptx ? PPTX_MIME : 'application/pdf' },
          body: file,
        })
        if (!put.ok) throw new Error('Upload failed. Please try again.')
        setUpload({
          storagePath: signed.path,
          fileName: file.name,
          kind: isPptx ? 'pptx' : 'pdf',
        })
      } catch (e) {
        setError((e as Error).message || 'Could not upload that file.')
      } finally {
        setUploading(false)
      }
    },
    [requireAuth],
  )

  const canGenerate =
    !generating &&
    !uploading &&
    ((method === 'paste' && content.trim().length > 0) ||
      (method === 'link' && url.trim().length > 0) ||
      (method === 'upload' && upload !== null))

  const handleGenerate = useCallback(async () => {
    if (!requireAuth()) return
    setError('')
    setGenerating(true)
    try {
      const kind =
        method === 'paste'
          ? 'paste'
          : method === 'link'
            ? 'google-slides'
            : upload!.kind
      const res = await convertToSlides({
        kind,
        outputFormat: output,
        content: method === 'paste' ? content : undefined,
        url: method === 'link' ? url.trim() : undefined,
        storagePath: method === 'upload' ? upload!.storagePath : undefined,
      })
      if (!res.ok) throw new Error(res.error)
      router.push(`/documents/${res.documentId}`)
    } catch (e) {
      setError((e as Error).message || 'Conversion failed.')
      setGenerating(false)
    }
  }, [requireAuth, method, output, content, url, upload, router])

  return (
    <main className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <FileText className="size-5 shrink-0 text-accent" />
              <span className="truncate font-semibold">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link href="/create" className={NAV_LINK}>
              Create
            </Link>
            <Link href="/convert" className={NAV_LINK}>
              Convert
            </Link>
            <Link href="/slides" className={NAV_LINK_ACTIVE} aria-current="page">
              Slides
            </Link>
            {user ? (
              <>
                <Link href="/documents" className={NAV_LINK}>
                  Library
                </Link>
                <UserMenu />
              </>
            ) : (
              <Link href="/auth/login" className={NAV_LINK}>
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 sm:px-8 py-10">
          <div className="mb-8 flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-accent/10 p-2">
              <Presentation className="size-5 text-accent" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Make slides</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Turn a presentation into a prettier slide deck — or a clean
                document. Bring a Google Slides link, a PDF, a PowerPoint file,
                or just paste your content.
              </p>
            </div>
          </div>

          {/* Input method tabs */}
          <div
            className="mb-5 inline-flex rounded-lg border p-1"
            style={{ borderColor: 'var(--border)' }}
          >
            <Tab active={method === 'paste'} onClick={() => setMethod('paste')} icon={<ClipboardPaste className="size-4" />} label="Paste" />
            <Tab active={method === 'upload'} onClick={() => setMethod('upload')} icon={<Upload className="size-4" />} label="Upload" />
            <Tab active={method === 'link'} onClick={() => setMethod('link')} icon={<Link2 className="size-4" />} label="Google Slides" />
          </div>

          {/* Input surface */}
          <div className="mb-6">
            {method === 'paste' && (
              <textarea
                className="w-full min-h-[260px] rounded-md border bg-background px-4 py-3 text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-accent/30 placeholder:text-muted-foreground/50"
                style={{ borderColor: 'var(--border)' }}
                placeholder="Paste an outline or the content of your talk — one idea per line, sections as headings. We'll lay it out as slides."
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
            )}

            {method === 'link' && (
              <div>
                <input
                  type="url"
                  className="w-full rounded-md border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 placeholder:text-muted-foreground/50"
                  style={{ borderColor: 'var(--border)' }}
                  placeholder="https://docs.google.com/presentation/d/…"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  The presentation must be link-shareable (anyone with the link
                  can view).
                </p>
              </div>
            )}

            {method === 'upload' && (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.pptx,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleFile(f)
                    e.target.value = ''
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center transition-colors hover:bg-accent/5 disabled:opacity-60"
                  style={{ borderColor: 'var(--border)' }}
                >
                  {uploading ? (
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                  ) : upload ? (
                    <Check className="size-6 text-green-600" />
                  ) : (
                    <Upload className="size-6 text-muted-foreground" />
                  )}
                  <span className="text-sm font-medium">
                    {uploading
                      ? 'Uploading…'
                      : upload
                        ? upload.fileName
                        : 'Click to upload a .pdf or .pptx'}
                  </span>
                  {!upload && !uploading && (
                    <span className="text-xs text-muted-foreground">
                      PowerPoint and PDF slide exports supported
                    </span>
                  )}
                </button>
                <p className="mt-2 text-xs text-muted-foreground">
                  PowerPoint/PDF are read as text (titles + bullet points);
                  images and exact layout are reconstructed by AI.
                </p>
              </div>
            )}
          </div>

          {/* Output format */}
          <div className="mb-6">
            <h3 className="text-sm font-medium mb-3">Output</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <OutputCard
                active={output === 'slides'}
                onClick={() => setOutput('slides')}
                icon={<Presentation className="size-4" />}
                label="Slides (HTML)"
                desc="A prettified deck with keyboard navigation"
              />
              <OutputCard
                active={output === 'document'}
                onClick={() => setOutput('document')}
                icon={<FileText className="size-4" />}
                label="Document"
                desc="A clean, readable long-form document"
              />
            </div>
          </div>

          {error && (
            <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>
          )}

          <button
            className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            disabled={!canGenerate}
            onClick={handleGenerate}
          >
            {generating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {output === 'slides' ? 'Building slides…' : 'Building document…'}
              </>
            ) : (
              <>
                <Wand2 className="size-4" />
                {output === 'slides' ? 'Make slides' : 'Make document'}
                <ArrowRight className="size-4" />
              </>
            )}
          </button>
          {generating && (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              This can take up to a minute for large decks. We&apos;ll open the
              result when it&apos;s ready.
            </p>
          )}
        </div>
      </div>
    </main>
  )
}

function Tab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        active ? 'bg-accent text-white' : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

function OutputCard({
  active,
  onClick,
  icon,
  label,
  desc,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  desc: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
        active ? 'border-accent/40 bg-accent/5' : 'hover:bg-accent/5'
      }`}
      style={active ? undefined : { borderColor: 'var(--border)' }}
    >
      <div className={`mt-0.5 ${active ? 'text-accent' : 'text-muted-foreground'}`}>
        {icon}
      </div>
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </button>
  )
}
