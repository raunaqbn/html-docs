'use client'

import { useState } from 'react'
import { Laptop } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  approveDeviceLogin,
  denyDeviceLogin,
  type DeviceLoginRequestView,
} from '@/lib/actions/device-login'

/**
 * Approve / Deny controls for a pending desktop device login. The page
 * (a server component) resolves the request + session; this handles the
 * click → server action → outcome message loop.
 */
export function DeviceApprovalCard({
  code,
  deviceName,
  initialStatus,
  accountLabel,
}: {
  code: string
  deviceName: string
  initialStatus: DeviceLoginRequestView['status']
  accountLabel: string
}) {
  const [status, setStatus] = useState<DeviceLoginRequestView['status']>(initialStatus)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const decide = async (decision: 'approve' | 'deny') => {
    setBusy(true)
    setError(null)
    const result =
      decision === 'approve'
        ? await approveDeviceLogin(code)
        : await denyDeviceLogin(code)
    setBusy(false)
    if (result.ok) {
      setStatus(decision === 'approve' ? 'approved' : 'denied')
    } else {
      setError(result.error)
    }
  }

  if (status === 'approved') {
    return (
      <p className="text-sm">
        <span className="font-medium text-green-700">Device approved.</span>{' '}
        You can close this tab — the desktop app will finish signing in on its
        own. Everything it syncs is now attributed to your account.
      </p>
    )
  }
  if (status === 'denied') {
    return <p className="text-sm text-muted-foreground">Login denied. You can close this tab.</p>
  }
  if (status === 'expired' || status === 'claimed') {
    return (
      <p className="text-sm text-muted-foreground">
        This login request {status === 'expired' ? 'has expired' : 'was already used'}.
        Start the sign-in again from the desktop app.
      </p>
    )
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 rounded-md border bg-muted/40 p-3">
        <Laptop className="size-5 text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">{deviceName}</p>
          <p className="text-xs text-muted-foreground">wants to sign in as {accountLabel}</p>
        </div>
      </div>
      <p className="mb-5 text-xs text-muted-foreground">
        Approving lets this device read and edit your documents, attributed to
        your account. Only approve a sign-in you started yourself. You can
        revoke it any time from Settings → Devices.
      </p>
      {error && <p className="mb-3 text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={() => void decide('approve')} disabled={busy} className="flex-1">
          Approve
        </Button>
        <Button
          onClick={() => void decide('deny')}
          disabled={busy}
          variant="outline"
          className="flex-1"
        >
          Deny
        </Button>
      </div>
    </div>
  )
}
