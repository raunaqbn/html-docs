'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function CopyTextButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (status === 'idle') return
    const timer = setTimeout(() => setStatus('idle'), 3000)
    return () => clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-semibold text-background hover:bg-foreground/85"
    >
      {status === 'copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span aria-live="polite">
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Select text to copy' : label}
      </span>
      <span className="sr-only"> {name}</span>
    </button>
  )
}
