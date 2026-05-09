'use client'

import { useState, useCallback } from 'react'
import { ArrowLeft, Download, Eye, EyeOff } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ShadowDomViewer } from '@/components/shadow-dom-viewer'
import { RegionEditor } from '@/components/region-editor'
import { getRenderedHtml } from '@/lib/actions/documents'
import type { DocumentWithRegions } from '@/lib/types'

interface DocumentViewerProps {
  document: DocumentWithRegions
}

export function DocumentViewer({ document: initialDocument }: DocumentViewerProps) {
  const [document, setDocument] = useState(initialDocument)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [showRegionOutlines, setShowRegionOutlines] = useState(true)

  // Convert regions array to record for easier access
  const regionsMap = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

  const handleRegionClick = useCallback((regionKey: string) => {
    setActiveRegion(regionKey)
  }, [])

  const handleRegionSave = useCallback((regionKey: string, newContent: string) => {
    setDocument((prev) => ({
      ...prev,
      regions: prev.regions.map((r) =>
        r.region_key === regionKey ? { ...r, content: newContent } : r
      ),
    }))
  }, [])

  const handleDownload = async () => {
    const html = await getRenderedHtml(document.id)
    if (!html) return

    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = window.document.createElement('a')
    a.href = url
    a.download = `${document.title}.html`
    window.document.body.appendChild(a)
    a.click()
    window.document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const activeRegionContent = activeRegion ? regionsMap[activeRegion] : null

  return (
    <div className="flex h-screen flex-col">
      {/* Header */}
      <header className="flex items-center justify-between border-b bg-background px-6 py-3">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button variant="ghost" size="icon-sm">
              <ArrowLeft className="size-4" />
              <span className="sr-only">Back to documents</span>
            </Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold">{document.title}</h1>
            <p className="text-xs text-muted-foreground">
              {document.regions.length} editable regions
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowRegionOutlines(!showRegionOutlines)}
          >
            {showRegionOutlines ? (
              <>
                <EyeOff className="size-4" />
                Hide Regions
              </>
            ) : (
              <>
                <Eye className="size-4" />
                Show Regions
              </>
            )}
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownload}>
            <Download className="size-4" />
            Export
          </Button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Document preview */}
        <div className="flex-1 overflow-auto p-6">
          <ShadowDomViewer
            html={document.shell_html}
            regions={regionsMap}
            onRegionClick={handleRegionClick}
            activeRegion={showRegionOutlines ? activeRegion : null}
          />
        </div>

        {/* Editor panel */}
        {activeRegion && activeRegionContent !== null && (
          <div className="w-96 border-l bg-muted/30 p-4">
            <RegionEditor
              documentId={document.id}
              regionKey={activeRegion}
              initialContent={activeRegionContent}
              onClose={() => setActiveRegion(null)}
              onSave={(content) => handleRegionSave(activeRegion, content)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
