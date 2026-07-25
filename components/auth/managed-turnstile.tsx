'use client'

import { Turnstile } from '@marsidev/react-turnstile'

interface ManagedTurnstileProps {
  action: 'login' | 'signup'
  onTokenChange: (token: string | null) => void
}

/**
 * Cloudflare's managed mode verifies normal visitors quietly and only asks
 * for interaction when its risk signals call for it.
 *
 * The widget remains optional until the site key is configured so local and
 * preview environments without Turnstile continue to work.
 */
export function ManagedTurnstile({
  action,
  onTokenChange,
}: ManagedTurnstileProps) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  if (!siteKey) return null

  return (
    <Turnstile
      siteKey={siteKey}
      onSuccess={(token) => onTokenChange(token)}
      onExpire={() => onTokenChange(null)}
      onError={() => onTokenChange(null)}
      options={{
        action,
        appearance: 'interaction-only',
        size: 'flexible',
        theme: 'auto',
      }}
      className="w-full"
    />
  )
}

export const isTurnstileEnabled =
  Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)
