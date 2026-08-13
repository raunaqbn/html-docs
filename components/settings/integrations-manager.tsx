'use client'

import { FormEvent, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, Loader2, Unplug } from 'lucide-react'
import { toast } from 'sonner'

export function IntegrationsManager({
  mcpUrl,
  granolaConnected,
  zoomConnection,
  granolaConfigured,
  zoomConfigured,
}: {
  mcpUrl: string
  granolaConnected: boolean
  zoomConnection: { email: string | null } | null
  granolaConfigured: boolean
  zoomConfigured: boolean
}) {
  const [granola, setGranola] = useState(granolaConnected)
  const [zoom, setZoom] = useState(zoomConnection)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  async function saveGranola(event: FormEvent) {
    event.preventDefault()
    setBusy('granola')
    const response = await fetch('/api/integrations/granola', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey }),
    })
    const body = await response.json().catch(() => ({}))
    setBusy(null)
    if (!response.ok) return toast.error(body.error || 'Could not connect Granola.')
    setApiKey('')
    setGranola(true)
    toast.success('Granola connected. New notes sync every five minutes.')
  }

  async function disconnect(provider: 'granola' | 'zoom') {
    setBusy(provider)
    const response = await fetch(`/api/integrations/${provider}`, { method: 'DELETE' })
    setBusy(null)
    if (!response.ok) return toast.error(`Could not disconnect ${provider}.`)
    if (provider === 'granola') setGranola(false)
    else setZoom(null)
    toast.success(`${provider === 'zoom' ? 'Zoom' : 'Granola'} disconnected.`)
  }

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-6" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Claude and OpenAI connector</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add this Streamable HTTP MCP URL as a custom connector. Authentication opens in your browser.
            </p>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700">Live</span>
        </div>
        <div className="mt-4 flex gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted px-3 py-2.5 text-sm">{mcpUrl}</code>
          <button
            className="rounded-lg border px-3 hover:bg-muted"
            onClick={async () => {
              await navigator.clipboard.writeText(mcpUrl)
              toast.success('Connector URL copied.')
            }}
            aria-label="Copy connector URL"
          >
            <Copy className="size-4" />
          </button>
        </div>
        <a href="/developers#mcp-server" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent">
          Setup instructions <ExternalLink className="size-3" />
        </a>
      </section>

      <section className="rounded-xl border bg-card p-6" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Granola</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Privately mirror completed Granola summaries and transcripts into one continuously updated document per meeting.
            </p>
          </div>
          {granola && <CheckCircle2 className="size-5 text-emerald-600" />}
        </div>
        {granola ? (
          <button
            onClick={() => disconnect('granola')}
            disabled={busy === 'granola'}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
          >
            {busy === 'granola' ? <Loader2 className="size-4 animate-spin" /> : <Unplug className="size-4" />}
            Disconnect
          </button>
        ) : (
          <form onSubmit={saveGranola} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="grn_…"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
              disabled={!granolaConfigured || busy === 'granola'}
              required
            />
            <button
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground disabled:opacity-50"
              disabled={!granolaConfigured || busy === 'granola'}
            >
              {busy === 'granola' ? 'Checking…' : 'Connect Granola'}
            </button>
          </form>
        )}
        {!granolaConfigured && <p className="mt-3 text-xs text-destructive">Credential encryption is not configured on this deployment.</p>}
      </section>

      <section className="rounded-xl border bg-card p-6" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Zoom AI Companion</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Import meeting summaries and transcripts as Zoom completes them. Removing the Zoom app deletes imported Zoom data.
            </p>
          </div>
          {zoom && <CheckCircle2 className="size-5 text-emerald-600" />}
        </div>
        {zoom ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground">Connected{zoom.email ? ` as ${zoom.email}` : ''}</span>
            <button
              onClick={() => disconnect('zoom')}
              disabled={busy === 'zoom'}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
            >
              {busy === 'zoom' ? <Loader2 className="size-4 animate-spin" /> : <Unplug className="size-4" />}
              Disconnect
            </button>
          </div>
        ) : (
          <a
            href={zoomConfigured ? '/api/integrations/zoom/connect' : undefined}
            aria-disabled={!zoomConfigured}
            className="mt-4 inline-flex rounded-lg bg-[#2d8cff] px-4 py-2 text-sm font-semibold text-white aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            Connect Zoom
          </a>
        )}
        {!zoomConfigured && <p className="mt-3 text-xs text-muted-foreground">Zoom OAuth app credentials have not been added to this deployment yet.</p>}
      </section>
    </div>
  )
}
