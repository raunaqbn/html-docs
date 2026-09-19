'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Loader2, ArrowUpRight } from 'lucide-react'
import { getMuseConnectionStatus, type MuseConnectionStatus } from '@/lib/actions/muse-connection'
import { MUSE_URL, MUSE_SETUP_PROMPT } from '@/lib/muse-connector'

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2 disabled:opacity-50'

export function MuseConnection({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<MuseConnectionStatus | null>(null)
  const [started, setStarted] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [checking, setChecking] = useState(false)
  const refresh = useCallback(async () => {
    setChecking(true)
    try { setStatus(await getMuseConnectionStatus()) }
    catch { setStatus({ state: 'error' }) }
    finally { setChecking(false) }
  }, [])

  useEffect(() => {
    let active = true
    let inFlight = false
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      if (inFlight) return
      inFlight = true
      let next: MuseConnectionStatus
      try { next = await getMuseConnectionStatus() }
      catch { next = { state: 'error' } }
      inFlight = false
      if (!active) return
      setStatus(next)
      // Keep setup feedback live; slow down for established connections.
      timer = setTimeout(check, next.state === 'waiting' || (started && next.state === 'not-connected') ? 5000 : 30000)
    }
    const focus = () => { clearTimeout(timer); void check() }
    void check()
    window.addEventListener('focus', focus)
    return () => { active = false; clearTimeout(timer); window.removeEventListener('focus', focus) }
  }, [started])

  const connected = status?.state === 'connected'
  const waiting = status?.state === 'waiting' || (started && (status?.state === 'not-connected' || status?.state === 'signed-out'))
  const label = !status ? 'Checking connection…' : connected ? 'Connected' : status.state === 'error' ? 'Couldn’t check connection' : waiting ? 'Finish connecting in Muse' : 'Ready to connect'

  if (compact) return <div className="flex flex-wrap items-center gap-3">
    <span role="status" className="text-sm text-muted-foreground">{label}</span>
    <Link href="/plugins#muse" className={button}>{connected ? 'Manage connection' : waiting ? 'Continue setup' : 'Set up Muse'}</Link>
  </div>

  return <div className="space-y-5">
    <div role="status" aria-live="polite" className="border-y py-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        {connected ? <Check className="size-4" aria-hidden="true" /> : !status || checking ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}{label}
      </p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        {connected ? `Your Muse key has been used successfully. Last confirmed ${new Date(status.lastUsedAt).toLocaleString()}.` : status?.state === 'error' ? 'Your connection may still be working. Try checking again.' : waiting ? 'Return to Muse and follow its sign-in steps. This page will update when your Muse key is used.' : 'Connect Muse to turn your ideas into beautiful documents you can edit together.'}
      </p>
    </div>
    {connected ? <div className="space-y-3">
      <p className="text-sm leading-6">You’re ready to create together. Open the welcome document Muse sent you, then choose <strong>Share</strong> to invite a friend to edit or comment.</p>
      <div className="flex flex-wrap gap-2"><Link className={button} href="/documents">Open my documents</Link><a className={button} href={MUSE_URL} target="_blank" rel="noreferrer">Open Muse <ArrowUpRight className="size-4" aria-hidden="true" /></a></div>
      <Link className="text-sm underline underline-offset-4" href="/settings/api-keys">Manage or disconnect Muse</Link>
    </div> : <>
      <ol className="list-decimal space-y-3 pl-5 text-sm leading-6 marker:text-muted-foreground">
        <li><Link href="/settings/api-keys" className="underline underline-offset-4">Get a connection key</Link> and name it <strong>Muse</strong>. It lets Muse access your HTML Docs account.</li>
        <li>Copy the message below and paste it into Muse. Add your key only in the secure connection form Muse opens.</li>
        <li>Muse will confirm when you’re connected and send you a beautifully designed welcome document.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={async () => {
          try { await navigator.clipboard.writeText(MUSE_SETUP_PROMPT); setCopied(true); setCopyError(false); setStarted(true) }
          catch { setCopyError(true) }
        }}>{copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}{copied ? 'Message copied' : 'Copy setup message'}</button>
        <a href={MUSE_URL} onClick={() => setStarted(true)} target="_blank" rel="noreferrer" className={button}>Continue in Muse <ArrowUpRight className="size-4" aria-hidden="true" /></a>
        <button type="button" className={button} disabled={checking} onClick={refresh}>{checking ? 'Checking…' : 'Check connection'}</button>
      </div>
      {copyError && <p role="alert" className="text-sm text-destructive">Couldn’t copy. Open “Setup message” below and select the text to copy it.</p>}
      {status?.state === 'signed-out' && <p className="text-sm"><Link className="underline underline-offset-4" href="/auth/login?next=%2Fplugins%23muse">Sign in to HTML Docs</Link> to see your connection status here.</p>}
      <details><summary className="cursor-pointer text-sm underline underline-offset-4">Setup message</summary><pre className="mt-3 whitespace-pre-wrap break-words rounded-md bg-muted p-4 font-sans text-sm leading-6">{MUSE_SETUP_PROMPT}</pre></details>
      <p className="text-sm leading-6 text-muted-foreground">Your documents stay private until you share them. Keep your key out of chat. You can disconnect Muse in your account settings.</p>
    </>}
  </div>
}
