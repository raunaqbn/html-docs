'use client'

import { useEffect, useState } from 'react'
import { Download, CheckCircle2 } from 'lucide-react'
import { DESKTOP_VERSION } from '@/lib/desktop-downloads'

type DetectedOs = 'mac' | 'windows' | 'linux'

/**
 * "Download the desktop app" landing section. Links go to the stable
 * /download/<platform> routes (see app/download/[platform]/route.ts) so the
 * page never has to know where the binaries are actually hosted. The
 * visitor's OS is detected client-side (after mount, to keep hydration
 * clean) and its card gets the accent ring.
 */
export function DesktopDownloadSection() {
  const [detectedOs, setDetectedOs] = useState<DetectedOs | null>(null)

  useEffect(() => {
    const ua = navigator.userAgent
    if (/Macintosh|Mac OS X/i.test(ua)) setDetectedOs('mac')
    else if (/Windows/i.test(ua)) setDetectedOs('windows')
    else if (/Linux/i.test(ua)) setDetectedOs('linux')
  }, [])

  return (
    <section id="download" className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-8 py-12">
        <p className="eyebrow mb-2">Desktop app</p>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-serif text-2xl md:text-3xl font-semibold tracking-tight">
            Take HTML Docs to your desktop.
          </h2>
          <span className="text-xs text-muted-foreground">v{DESKTOP_VERSION}</span>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <PlatformCard
            os="mac"
            detectedOs={detectedOs}
            title="macOS"
            requirement="Apple Silicon (M1 or later) · macOS 11+"
            notes={['Signed & notarized — opens with no warnings', 'Drag-to-Applications DMG installer']}
            actions={[{ href: '/download/mac', label: 'Download for macOS' }]}
          />
          <PlatformCard
            os="windows"
            detectedOs={detectedOs}
            title="Windows"
            requirement="Windows 10/11 · x64"
            notes={[
              'One-click NSIS installer',
              'Unsigned preview — if SmartScreen warns, choose “More info → Run anyway”',
            ]}
            actions={[{ href: '/download/windows', label: 'Download for Windows' }]}
          />
          <PlatformCard
            os="linux"
            detectedOs={detectedOs}
            title="Linux"
            requirement="AppImage · x86_64 and arm64"
            notes={['No install needed — make it executable and run', 'chmod +x HTML-Docs-*.AppImage']}
            actions={[
              { href: '/download/linux-x64', label: 'x86_64' },
              { href: '/download/linux-arm64', label: 'arm64' },
            ]}
          />
        </div>
      </div>
    </section>
  )
}

function PlatformCard({
  os,
  detectedOs,
  title,
  requirement,
  notes,
  actions,
}: {
  os: DetectedOs
  detectedOs: DetectedOs | null
  title: string
  requirement: string
  notes: string[]
  actions: Array<{ href: string; label: string }>
}) {
  const isDetected = detectedOs === os
  return (
    <div
      className={`flex flex-col rounded-lg border bg-card/70 p-5 ${
        isDetected ? 'ring-2 ring-citron-signal/40' : ''
      }`}
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {isDetected && (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">
            <CheckCircle2 className="size-3" />
            Your device
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{requirement}</p>
      <ul className="mt-3 flex-1 space-y-1.5">
        {notes.map((note) => (
          <li key={note} className="text-xs leading-relaxed text-muted-foreground">
            {note}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        {actions.map((action) => (
          <a
            key={action.href}
            href={action.href}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              isDetected
                ? 'bg-accent text-accent-foreground hover:bg-accent-deep'
                : 'border border-border bg-background hover:bg-muted/50'
            }`}
          >
            <Download className="size-4" />
            {action.label}
          </a>
        ))}
      </div>
    </div>
  )
}
