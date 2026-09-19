'use client'

import { type FormEvent, type ReactNode, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Sparkles,
  Video,
  Wheat,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import Link from 'next/link'
import { MuseConnection } from '@/components/plugins/muse-connection'

const buttonClass =
  'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd84d] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45'

function IntegrationRow({
  icon: Icon,
  iconClassName,
  title,
  description,
  action,
  children,
}: {
  icon: LucideIcon
  iconClassName?: string
  title: string
  description: string
  action: ReactNode
  children?: ReactNode
}) {
  return (
    <div>
      <div className="flex min-h-20 flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
          <Icon className={`size-[18px] ${iconClassName || ''}`} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-5">{title}</h3>
          <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{description}</p>
        </div>
        <div className="ml-12 flex w-full items-center sm:ml-0 sm:w-auto sm:justify-end">
          {action}
        </div>
      </div>
      {children}
    </div>
  )
}

function ConnectedStatus({ label = 'Connected' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      <span className="flex size-4 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950" aria-hidden="true">
        <Check className="size-3" />
      </span>
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}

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
  const [granolaSetupOpen, setGranolaSetupOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  function openAiClient(client: 'Claude' | 'ChatGPT') {
    navigator.clipboard
      .writeText(mcpUrl)
      .then(() => toast.success(`HTML Docs link copied. Paste it into ${client}.`))
      .catch(() => toast.info('Open manual setup to copy the HTML Docs link.'))
  }

  function openGranola() {
    setGranolaSetupOpen(true)
    window.location.href = 'granola://'
  }

  async function saveGranola(event: FormEvent) {
    event.preventDefault()
    setBusy('granola')

    try {
      const response = await fetch('/api/integrations/granola', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey.trim() }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        toast.error(body.error || 'Could not connect Granola.')
        return
      }

      setApiKey('')
      setGranola(true)
      setGranolaSetupOpen(false)
      toast.success('Granola connected. New notes sync every five minutes.')
    } catch {
      toast.error('Could not reach HTML Docs. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function disconnect(provider: 'granola' | 'zoom') {
    setBusy(provider)

    try {
      const response = await fetch(`/api/integrations/${provider}`, { method: 'DELETE' })
      if (!response.ok) {
        toast.error(`Could not disconnect ${provider === 'zoom' ? 'Zoom' : 'Granola'}.`)
        return
      }

      if (provider === 'granola') setGranola(false)
      else setZoom(null)
      toast.success(`${provider === 'zoom' ? 'Zoom' : 'Granola'} disconnected.`)
    } catch {
      toast.error('Could not reach HTML Docs. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="ai-clients-heading">
        <div className="mb-3">
          <h2 id="ai-clients-heading" className="text-sm font-semibold">AI clients</h2>
          <p className="mt-1 text-sm text-muted-foreground">Open your client and connect HTML Docs.</p>
        </div>

        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          <IntegrationRow
            icon={Sparkles}
            title="Claude"
            description="Create and edit documents from Claude."
            action={
              <a
                href="https://claude.ai/settings/connectors?modal=add-custom-connector"
                target="_blank"
                rel="noreferrer"
                onClick={() => openAiClient('Claude')}
                className={buttonClass}
              >
                Connect
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            }
          />
          <IntegrationRow
            icon={MessageSquareText}
            title="ChatGPT"
            description="Create and edit documents from ChatGPT."
            action={
              <a
                href="https://chatgpt.com/#settings/Connectors/Advanced"
                target="_blank"
                rel="noreferrer"
                onClick={() => openAiClient('ChatGPT')}
                className={buttonClass}
              >
                Connect
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            }
          />

          <IntegrationRow
            icon={MessageSquareText}
            title="Muse"
            description="Save private documents and collaborate from Meta’s Muse."
            action={<MuseConnection compact />}
          />

          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ffd84d] sm:px-5 [&::-webkit-details-marker]:hidden">
              Manual setup
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="border-t bg-muted/30 px-4 py-4 sm:px-5">
              <p className="mb-2 text-xs text-muted-foreground">Use this connector link if your app did not open.</p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto rounded-md border bg-background px-3 py-2 text-xs leading-5">{mcpUrl}</code>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(mcpUrl)
                      toast.success('Connector link copied.')
                    } catch {
                      toast.error('Could not copy the link. Select and copy it manually.')
                    }
                  }}
                  aria-label="Copy connector link"
                >
                  <Copy className="size-4" aria-hidden="true" />
                </button>
              </div>
              <a href="/developers#mcp-server" className="mt-2 inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
                View setup help
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
          </details>
        </div>
      </section>

      <section aria-labelledby="meeting-notes-heading">
        <div className="mb-3">
          <h2 id="meeting-notes-heading" className="text-sm font-semibold">Meeting notes</h2>
          <p className="mt-1 text-sm text-muted-foreground">Turn completed meetings into private documents.</p>
        </div>

        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          <IntegrationRow
            icon={Wheat}
            iconClassName="text-[#748b12]"
            title="Granola"
            description="Sync summaries and transcripts every five minutes."
            action={
              granola ? (
                <div className="flex shrink-0 items-center gap-3">
                  <ConnectedStatus />
                  <button
                    type="button"
                    onClick={() => disconnect('granola')}
                    disabled={busy === 'granola'}
                    className={buttonClass}
                  >
                    {busy === 'granola' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openGranola}
                  disabled={!granolaConfigured}
                  className={buttonClass}
                  title={granolaConfigured ? 'Open Granola' : 'Granola is not configured on this deployment'}
                >
                  Connect
                </button>
              )
            }
          >
            {granolaSetupOpen && !granola ? (
              <form onSubmit={saveGranola} className="border-t bg-muted/30 px-4 py-4 sm:px-[4.25rem]">
                <p id="granola-key-help" className="max-w-xl text-xs leading-5 text-muted-foreground">
                  In Granola, go to Settings → Connectors → API keys. Create a key, then paste it here.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <label htmlFor="granola-api-key" className="sr-only">Granola API key</label>
                  <input
                    id="granola-api-key"
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="grn_…"
                    autoComplete="off"
                    aria-describedby="granola-key-help"
                    className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd84d] focus-visible:ring-offset-2"
                    disabled={busy === 'granola'}
                    autoFocus
                    required
                  />
                  <button
                    className={`${buttonClass} border-primary bg-primary text-primary-foreground hover:bg-primary/90`}
                    disabled={busy === 'granola'}
                  >
                    {busy === 'granola' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    Finish connecting
                  </button>
                </div>
                <a
                  href="https://docs.granola.ai/introduction"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
                >
                  Granola did not open?
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </form>
            ) : null}
          </IntegrationRow>

          <IntegrationRow
            icon={Video}
            iconClassName="text-[#2d8cff]"
            title="Zoom AI Companion"
            description={zoomConfigured ? 'Import summaries and transcripts when meetings finish.' : 'Not available on this deployment.'}
            action={
              zoom ? (
                <div className="flex shrink-0 items-center gap-3">
                  <ConnectedStatus label={zoom.email || 'Connected'} />
                  <button
                    type="button"
                    onClick={() => disconnect('zoom')}
                    disabled={busy === 'zoom'}
                    className={buttonClass}
                  >
                    {busy === 'zoom' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    Disconnect
                  </button>
                </div>
              ) : zoomConfigured ? (
                <a href="/api/integrations/zoom/connect" className={buttonClass}>Connect</a>
              ) : (
                <span className="shrink-0 text-xs font-medium text-muted-foreground">Unavailable</span>
              )
            }
          />
        </div>
      </section>
    </div>
  )
}
