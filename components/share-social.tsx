'use client'

import { useState, useEffect } from 'react'
import { Check, Share2 } from 'lucide-react'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

/* ── Platform intent URLs ── */

function xShareUrl(url: string, text: string) {
  return `https://twitter.com/intent/tweet?url=${enc(url)}&text=${enc(text)}`
}

function threadsShareUrl(url: string, text: string) {
  // Threads intent takes the full message (URL included in body).
  return `https://www.threads.net/intent/post?text=${enc(`${text}\n${url}`)}`
}

function whatsappShareUrl(url: string, text: string) {
  return `https://wa.me/?text=${enc(`${text}\n${url}`)}`
}

function slackShareUrl(url: string) {
  // Slack doesn't have a direct share intent on the web, but the deep
  // link scheme works when the Slack app is installed. Fall back to
  // copy-link behavior in the handler.
  return `https://slack.com/share?url=${enc(url)}`
}

function emailShareUrl(url: string, title: string) {
  return `mailto:?subject=${enc(title)}&body=${enc(`Check this out:\n${url}`)}`
}

function linkedInShareUrl(url: string) {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`
}

function enc(s: string) {
  return encodeURIComponent(s)
}

/* ── SVG brand icons (inline, ~24×24) ── */

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

function ThreadsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12.186 24h-.007C5.965 24 2.634 20.206 2.634 14.879V9.133C2.634 3.831 5.965.013 12.179.013c6.232 0 9.178 3.818 9.178 9.12v.3h-3.29v-.3c0-3.743-1.837-5.89-5.888-5.89-4.043 0-6.26 2.147-6.26 5.89v5.746c0 3.762 2.217 5.891 6.26 5.891 2.55 0 4.39-.943 5.326-2.726a5.26 5.26 0 0 0 .378-.876c.378-1.135.252-2.358-.35-3.442-.532-.955-1.386-1.634-2.41-1.915-.14.877-.437 1.679-.895 2.376-.67 1.022-1.686 1.7-2.856 1.911-1.276.23-2.55-.078-3.52-.856-.96-.77-1.511-1.903-1.511-3.105 0-2.467 1.965-4.173 4.779-4.173 1.334 0 2.47.37 3.38 1.1.82.66 1.38 1.555 1.633 2.597 1.575.413 2.898 1.368 3.722 2.844.952 1.705 1.14 3.633.527 5.474C18.796 22.207 16.143 24 12.186 24zm.053-11.471c-1.477 0-1.96.87-1.96 1.425 0 .77.567 1.37 1.518 1.37.674 0 1.233-.295 1.59-.84.24-.366.38-.81.406-1.309a3.09 3.09 0 0 0-1.554-.646z" />
    </svg>
  )
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

function SlackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  )
}

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  )
}

function EmailIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}

function ShareIcon({ className }: { className?: string }) {
  return <Share2 className={className} />
}

/* ── Platform configs ── */

interface Platform {
  id: string
  label: string
  icon: typeof XIcon
  /** Brand color for hover state */
  color: string
  getUrl: (shareUrl: string, title: string) => string
}

const PLATFORMS: Platform[] = [
  {
    id: 'x',
    label: 'X',
    icon: XIcon,
    color: '#000000',
    getUrl: (url, title) => xShareUrl(url, title),
  },
  {
    id: 'threads',
    label: 'Threads',
    icon: ThreadsIcon,
    color: '#000000',
    getUrl: (url, title) => threadsShareUrl(url, title),
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: WhatsAppIcon,
    color: '#25D366',
    getUrl: (url, title) => whatsappShareUrl(url, title),
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    icon: LinkedInIcon,
    color: '#0A66C2',
    getUrl: (url) => linkedInShareUrl(url),
  },
  {
    id: 'slack',
    label: 'Slack',
    icon: SlackIcon,
    color: '#4A154B',
    getUrl: (url) => slackShareUrl(url),
  },
  {
    id: 'email',
    label: 'Email',
    icon: EmailIcon,
    color: '#6B7280',
    getUrl: (url, title) => emailShareUrl(url, title),
  },
]

/* ── Component ── */

interface ShareSocialProps {
  shareUrl: string
  documentTitle: string
}

export function ShareSocial({ shareUrl, documentTitle }: ShareSocialProps) {
  const [canNativeShare, setCanNativeShare] = useState(false)
  const [justCopied, setJustCopied] = useState(false)

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && !!navigator.share)
  }, [])

  const title = documentTitle || 'Untitled'
  const shareText = `${title} — on HTML Docs`

  const handlePlatformClick = (platform: Platform) => {
    const url = platform.getUrl(shareUrl, shareText)
    window.open(url, '_blank', 'noopener,noreferrer,width=600,height=500')
  }

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title,
        text: shareText,
        url: shareUrl,
      })
    } catch {
      // User cancelled or share API failed — copy as fallback
      await navigator.clipboard.writeText(shareUrl)
      setJustCopied(true)
      setTimeout(() => setJustCopied(false), 2000)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Share on
      </p>
      <TooltipProvider delayDuration={200}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {PLATFORMS.map((platform) => (
            <Tooltip key={platform.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => handlePlatformClick(platform)}
                  className="group/btn relative flex items-center justify-center size-10 rounded-xl border border-border bg-card transition-all hover:border-border/80 hover:shadow-sm active:scale-95"
                  aria-label={`Share on ${platform.label}`}
                >
                  <platform.icon className="size-4 text-muted-foreground transition-colors group-hover/btn:text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                {platform.label}
              </TooltipContent>
            </Tooltip>
          ))}

          {/* Native share / more button */}
          {canNativeShare && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleNativeShare}
                  className="group/btn relative flex items-center justify-center size-10 rounded-xl border border-border bg-card transition-all hover:border-border/80 hover:shadow-sm active:scale-95"
                  aria-label="More sharing options"
                >
                  {justCopied ? (
                    <Check className="size-4 text-green-600" />
                  ) : (
                    <ShareIcon className="size-4 text-muted-foreground transition-colors group-hover/btn:text-foreground" />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                More
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </TooltipProvider>
    </div>
  )
}
